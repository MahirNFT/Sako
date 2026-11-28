#!/usr/bin/env python3
"""Experimental single-device renderer. Bind to loopback; never expose a raw port."""
import argparse
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import hashlib
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.parse import urlencode, urlsplit

ROOT = Path.home() / ".sako-renderer-native"
VOICES = {"en-US-JennyNeural", "en-US-GuyNeural", "am-ET-MekdesNeural", "am-ET-AmehaNeural"}
MIMES = {"narration.mp3": "audio/mpeg", "captions.srt": "application/x-subrip", "video.mp4": "video/mp4"}
JOBS = {}
LOCK = threading.Lock()
ACTIVE = False
KEY = ""
PEXELS = ""
MAX_FILE = 40 * 1024 * 1024
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None
OPENER = build_opener(NoRedirect())

def secret():
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = ROOT / "renderer.key"
    if not path.exists():
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
            f.write(secrets.token_urlsafe(32))
    key = path.read_text().strip()
    if len(key) < 32:
        raise RuntimeError("Invalid private renderer key")
    return key

def execute(args, cwd, timeout=240):
    subprocess.run(args, cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, check=True, timeout=timeout)

def state_dir():
    folder=ROOT/"job-state"
    folder.mkdir(mode=0o700,exist_ok=True)
    if folder.is_symlink():raise RuntimeError("Invalid job-state directory")
    return folder

def save_job(job):
    folder=state_dir()
    path=folder/(job["task_id"]+".json")
    tmp=folder/(job["task_id"]+".tmp")
    with os.fdopen(os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_TRUNC|os.O_NOFOLLOW,0o600),"w") as out:
        json.dump(job,out,ensure_ascii=False)
        out.flush();os.fsync(out.fileno())
    tmp.replace(path)

def recover_jobs():
    global ACTIVE
    with LOCK:
        JOBS.clear();ACTIVE=False
        for p in state_dir().glob("*.json"):
            if p.is_symlink() or p.stat().st_size>32768:continue
            try:
                j=json.loads(p.read_text())
                jid=j.get("task_id")
                if not isinstance(jid,str) or not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",jid) or p.stem!=jid or j.get("state") not in (-1,1,4):continue
                if j["state"]==4:
                    j.update(state=-1,error="Renderer interrupted; submit a new job explicitly.")
                    save_job(j)
                JOBS[jid]=j
            except (OSError,ValueError,TypeError,AttributeError):continue

def update(jid, **values):
    with LOCK:
        job={**JOBS[jid],**values}
        save_job(job)
        JOBS[jid]=job

def prune_delivered():
    # Only remove files whose successful cloud delivery was acknowledged.
    for jid,j in sorted(JOBS.items(),key=lambda row:row[1].get("created",0)):
        if len(JOBS)<20:break
        if not j.get("delivered") or j["state"]!=1:continue
        folder=ROOT/jid
        if folder.is_symlink():continue
        if folder.exists():shutil.rmtree(folder)
        (state_dir()/(jid+".json")).unlink(missing_ok=True)
        del JOBS[jid]

def validate(mode, body):
    if not isinstance(body, dict):
        raise ValueError("Invalid job")
    script = body.get("video_script")
    if not isinstance(script, str) or not script.strip() or len(script) > 1200:
        raise ValueError("Use a script of 1 to 1200 characters on Android.")
    voice = body.get("voice_name")
    if voice not in VOICES:
        raise ValueError("Unsupported voice")
    if mode == "videos":
        source=body.get("video_source")
        if source=="local":
            clip=ROOT/"local-clip.mp4"
            if not clip.is_file() or clip.is_symlink() or not 0<clip.stat().st_size<=MAX_FILE:
                raise ValueError("Install a local MP4 clip of up to 40 MiB on the renderer.")
        elif source=="pexels" and PEXELS:
            terms=body.get("video_terms")
            if not isinstance(terms,list) or not terms or not isinstance(terms[0],str) or not 1<=len(terms[0])<=80:
                raise ValueError("Enter a stock footage keyword.")
        else:
            raise ValueError("Choose local footage or configure Pexels.")
        if body.get("video_aspect") not in {"9:16","16:9","1:1"}:
            raise ValueError("Unsupported format")
    return body

def fetch_clip(query, ratio, destination):
    orientation = {"9:16":"portrait","16:9":"landscape","1:1":"square"}[ratio]
    url = "https://api.pexels.com/videos/search?" + urlencode({"query":query,"orientation":orientation,"per_page":5,"size":"medium"})
    with OPENER.open(Request(url,headers={"Authorization":PEXELS}),timeout=20) as r:
        data = json.loads(r.read(2_000_000))
    candidates = []
    for v in data.get("videos", []):
        for f in v.get("video_files", []):
            link = f.get("link","")
            u = urlsplit(link)
            if u.scheme == "https" and u.hostname in {"videos.pexels.com","www.pexels.com","player.vimeo.com","images.pexels.com"} and not u.username and not u.password and u.port in (None,443) and f.get("file_type") == "video/mp4":
                w,h = f.get("width") or 0,f.get("height") or 0
                if 0 < w <= 1920 and 0 < h <= 1920:
                    candidates.append((abs(w*h-720*1280), link))
    if not candidates:
        raise RuntimeError("No supported stock clip found")
    with OPENER.open(Request(min(candidates)[1]),timeout=25) as r, destination.open("wb") as out:
        total=0
        while True:
            chunk=r.read(65536)
            if not chunk: break
            total+=len(chunk)
            if total>MAX_FILE: raise RuntimeError("Stock clip too large")
            out.write(chunk)

def validate_artifact(folder, name, stream_types=()):
    p=folder/name
    if p.is_symlink() or not p.is_file() or not 0<p.stat().st_size<=100*1024*1024:
        raise RuntimeError("Missing, empty or oversized output")
    if name.endswith(".srt"):
        if p.stat().st_size>2*1024*1024 or not re.search(r"\d{2}:\d{2}:\d{2},\d{3}\s+-->\s+\d{2}:\d{2}:\d{2},\d{3}",p.read_text(encoding="utf-8")):
            raise RuntimeError("Invalid subtitles")
        return
    data=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration:stream=codec_type","-of","json",name],cwd=folder,timeout=20,text=True))
    duration=float(data["format"]["duration"])
    if not 0<duration<86400 or not set(stream_types).issubset({s.get("codec_type") for s in data.get("streams",[])}):
        raise RuntimeError("Invalid media streams")

def render(jid, mode, body):
    global ACTIVE
    folder=ROOT/jid
    try:
        folder.mkdir(mode=0o700)
        script=body["video_script"]
        (folder/"script.txt").write_text(script,encoding="utf-8")
        rate=body.get("voice_rate",1)
        volume=body.get("voice_volume",1)
        rate=max(.8,min(1.3,float(rate))) if isinstance(rate,(int,float)) else 1
        volume=max(0,min(1,float(volume))) if isinstance(volume,(int,float)) else 1
        execute([sys.executable,"-m","edge_tts","--file","script.txt","--voice",body["voice_name"],
                 "--rate=%+d%%"%round((rate-1)*100),"--volume=%+d%%"%round((volume-1)*100),
                 "--write-media","narration.mp3","--write-subtitles","captions.srt"],folder,100)
        if not (folder/"narration.mp3").stat().st_size: raise RuntimeError("Empty narration")
        update(jid,progress=35)
        result={"audio_file":"/tasks/"+jid+"/narration.mp3","subtitle_path":"/tasks/"+jid+"/captions.srt"}
        if mode=="videos":
            duration=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=nw=1:nk=1","narration.mp3"],cwd=folder,timeout=20,text=True))
            if not 0<duration<=60: raise RuntimeError("Narration exceeds 60 seconds")
            if body["video_source"]=="local":
                # Fixed owner-provisioned file only; no request-controlled file paths.
                clip=ROOT/"local-clip.mp4"
                if clip.is_symlink() or not clip.is_file():raise RuntimeError("Missing local clip")
                with clip.open("rb") as src,(folder/"stock.mp4").open("wb") as dst:
                    data=src.read(MAX_FILE+1)
                    if not 0<len(data)<=MAX_FILE:raise RuntimeError("Local clip exceeds size limit")
                    dst.write(data)
            else:
                fetch_clip(body["video_terms"][0],body["video_aspect"],folder/"stock.mp4")
            update(jid,progress=60)
            w,h={"9:16":(720,1280),"16:9":(1280,720),"1:1":(720,720)}[body["video_aspect"]]
            if body.get("video_fit_mode")=="contain":
                vf=f"scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2"
            else:
                vf=f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}"
            vf+=",setsar=1,fps=24"
            # Captions are exported separately; burn-in, transitions and multiple clips are not implemented.
            execute(["ffmpeg","-hide_banner","-loglevel","error","-y","-stream_loop","-1","-protocol_whitelist","file","-f","mov","-i","stock.mp4","-i","narration.mp3",
                     "-map","0:v:0","-map","1:a:0","-vf",vf,"-filter_threads","1","-t",str(duration),"-c:v","libx264",
                     "-preset","ultrafast","-threads","2","-pix_fmt","yuv420p","-c:a","aac","-b:a","96k","-movflags","+faststart","video.mp4"],folder)
            result["videos"]=["/tasks/"+jid+"/video.mp4"]
            (folder/"stock.mp4").unlink(missing_ok=True)
        if mode=="audio": result.pop("subtitle_path",None)
        if mode=="subtitle": result.pop("audio_file",None)
        for name in MIMES:
            p=folder/name
            if p.exists() and p.stat().st_size>100*1024*1024: raise RuntimeError("Output exceeds size limit")
        if mode in ("audio","videos"): validate_artifact(folder,"narration.mp3",("audio",))
        if mode in ("subtitle","videos"): validate_artifact(folder,"captions.srt")
        if mode=="videos": validate_artifact(folder,"video.mp4",("video","audio"))
        update(jid,state=1,progress=100,**result)
    except Exception as e:
        update(jid,state=-1,error="Rendering failed; check phone terminal.")
        print("Job failed:",jid,type(e).__name__,flush=True)
    finally:
        with LOCK: ACTIVE=False

class Handler(BaseHTTPRequestHandler):
    timeout=15
    def log_message(self,*args): pass
    def send_json(self,data,status=200):
        raw=json.dumps({"status":status,"data":data}).encode()
        self.send_response(status);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(raw)));self.end_headers();self.wfile.write(raw)
    def auth(self):
        supplied=self.headers.get("x-api-key","")
        if len(supplied)>256 or not hmac.compare_digest(supplied.encode(),KEY.encode()):
            self.send_json({"error":"Unauthorized"},401);return False
        return True
    def do_GET(self):
        if not self.auth():return
        if self.path=="/api/v1/tasks":
            with LOCK: data={"tasks":[dict(j) for j in JOBS.values()],"capabilities":{"native":True,"durableJobs":True,"local":(ROOT/"local-clip.mp4").is_file(),"pexels":bool(PEXELS),"pixabay":False,"quality":"720p"}}
            return self.send_json(data)
        match=re.fullmatch(r"/api/v1/tasks/([a-f0-9-]{36})",self.path)
        if match:
            with LOCK: data=dict(JOBS.get(match[1],{}))
            return self.send_json(data or {"error":"Not found"},200 if data else 404)
        match=re.fullmatch(r"/api/v1/download/([a-f0-9-]{36})/([a-z.0-9]+)",self.path)
        if match:
            jid,name=match.groups()
            with LOCK: job=dict(JOBS.get(jid,{}))
            expected="/tasks/"+jid+"/"+name
            allowed=[job.get("audio_file"),job.get("subtitle_path"),*job.get("videos",[])]
            p=ROOT/jid/name
            if name in MIMES and job.get("state")==1 and expected in allowed and p.is_file():
                self.send_response(200);self.send_header("Content-Type",MIMES[name]);self.send_header("Content-Length",str(p.stat().st_size));self.send_header("Cache-Control","no-store");self.end_headers()
                with p.open("rb") as f:shutil.copyfileobj(f,self.wfile)
                return
        self.send_json({"error":"Not found"},404)
    def do_POST(self):
        global ACTIVE
        if not self.auth():return
        ack=re.fullmatch(r"/api/v1/tasks/([a-f0-9-]{36})/delivered",self.path)
        if ack:
            jid=ack[1]
            with LOCK:
                j=JOBS.get(jid)
                if not j or j["state"]!=1:return self.send_json({"error":"Completed job not found"},404)
                job={**j,"delivered":True};save_job(job);JOBS[jid]=job
            return self.send_json({"ok":True})
        modes={"/api/v1/audio":"audio","/api/v1/subtitle":"subtitle","/api/v1/videos":"videos"}
        mode=modes.get(self.path)
        if not mode:return self.send_json({"error":"Not found"},404)
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<=20000:raise ValueError()
            raw=json.loads(self.rfile.read(n))
            if not isinstance(raw,dict):raise ValueError()
            body=raw
            requested=body.pop("request_id",None)
            if requested is not None and (not isinstance(requested,str) or not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",requested)):raise ValueError()
            fingerprint=hashlib.sha256(json.dumps([mode,body],sort_keys=True,ensure_ascii=False).encode()).hexdigest()
        except (ValueError,TypeError,OSError) as e:
            message=str(e) if isinstance(e,ValueError) and str(e).startswith(("Install a local","Choose local","Use a script","Enter a stock")) else "Invalid or unsupported job. Check script, voice and footage settings."
            return self.send_json({"error":message},400)
        with LOCK:
            if requested and requested in JOBS:
                if JOBS[requested].get("fingerprint")!=fingerprint:return self.send_json({"error":"Request ID conflict"},409)
                return self.send_json({"task_id":requested})
            try:validate(mode,body)
            except (ValueError,TypeError,OSError) as e:
                return self.send_json({"error":str(e)[:200] if isinstance(e,ValueError) else "Invalid job"},400)
            prune_delivered()
            if ACTIVE or len(JOBS)>=20 or shutil.disk_usage(ROOT).free<1024**3:
                return self.send_json({"error":"Phone is busy or local storage limit reached"},429)
            jid=requested or str(uuid.uuid4())
            if (ROOT/jid).exists():return self.send_json({"error":"Job directory already exists"},409)
            job={"task_id":jid,"state":4,"progress":5,"created":time.time(),"fingerprint":fingerprint}
            try:save_job(job)
            except OSError:return self.send_json({"error":"Unable to persist job"},503)
            JOBS[jid]=job;ACTIVE=True
        threading.Thread(target=render,args=(jid,mode,body),daemon=True).start()
        self.send_json({"task_id":jid})

def main():
    global KEY,PEXELS
    parser=argparse.ArgumentParser()
    parser.add_argument("--check",action="store_true",help="Check the local environment without starting a server")
    args=parser.parse_args()
    KEY=secret()
    p=ROOT/"pexels.key"
    PEXELS=p.read_text().strip() if p.is_file() else ""
    for program in ("ffmpeg","ffprobe"):
        if not shutil.which(program):raise SystemExit(program+" missing")
    import edge_tts
    if args.check:
        print("SAKO native renderer environment ready. Private key saved locally.");return
    recover_jobs()
    print("SAKO renderer listening on 127.0.0.1:8080 (private)",flush=True)
    print("Video stock configured:",bool(PEXELS),flush=True)
    ThreadingHTTPServer(("127.0.0.1",8080),Handler).serve_forever()
if __name__=="__main__":main()
