#!/usr/bin/env python3
"""Private, outbound-only SAKO agent. Run alongside the local Termux renderer."""
import fcntl
import hashlib
import json
import pathlib
import time
import urllib.request
import urllib.error
import re
ROOT=pathlib.Path.home()/".sako-renderer-native"
CLOUD="https://sako-render-agent.eddieaman475.workers.dev"
LOCAL="http://127.0.0.1:8080/api/v1/"
CHUNK=128*1024
LIMIT=12*1024*1024
JOURNAL=ROOT/"agent-job.json"
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
OPENER=urllib.request.build_opener(NoRedirect())
KEY=(ROOT/"renderer.key").read_text().strip()
AGENT=hashlib.sha256(("sako-agent-v1:"+KEY).encode()).hexdigest()
def req(url,key,body=None,method=None,headers=None):
    h={"x-api-key":key,"User-Agent":"SAKO-Render-Agent/1.0",**(headers or {})}
    if isinstance(body,dict):body=json.dumps(body).encode();h["Content-Type"]="application/json"
    try:
        with OPENER.open(urllib.request.Request(url,data=body,headers=h,method=method),timeout=30) as r:
            return json.load(r)["data"]
    except urllib.error.HTTPError as e:
        print("Connection stage:", "local renderer" if url.startswith(LOCAL) else "cloud relay", "HTTP", e.code, "content type:", e.headers.get("Content-Type","unknown"), flush=True)
        raise
def cloud(path,body=None,method=None,headers=None):return req(CLOUD+"/agent/"+path,AGENT,body,method,headers)
def local(path,body=None):return req(LOCAL+path,KEY,body)
def store(data):
    temp=JOURNAL.with_suffix(".tmp");temp.write_text(json.dumps(data));temp.chmod(0o600);temp.replace(JOURNAL)
def run_job(job):
    jid=job["id"];assert re.fullmatch(r"[a-f0-9-]{36}",jid)
    path="jobs/"+jid+"/"
    saved=json.loads(JOURNAL.read_text()) if JOURNAL.exists() else {}
    if saved.get("id")!=jid:
        store({"id":jid,"localId":None})
        try:lid=local(job["mode"],{**job["body"],"request_id":jid})["task_id"]
        except Exception:
            # Submission outcome may be uncertain; never blindly duplicate it.
            cloud(path+"fail",{});JOURNAL.unlink(missing_ok=True);return
        store({"id":jid,"localId":lid})
    else:
        lid=saved.get("localId")
        if not lid:cloud(path+"fail",{});JOURNAL.unlink(missing_ok=True);return
    if not isinstance(lid,str) or not re.fullmatch(r"[a-f0-9-]{36}",lid):raise RuntimeError("Invalid local job")
    while True:
        try:d=local("tasks/"+lid)
        except urllib.error.HTTPError as e:
            if e.code==404:cloud(path+"fail",{});JOURNAL.unlink(missing_ok=True);return
            raise
        cloud(path+"progress",{"progress":d["progress"]})
        if d["state"]==1:break
        if d["state"]==-1:cloud(path+"fail",{});JOURNAL.unlink(missing_ok=True);return
        time.sleep(4)
    names={"videos":["video.mp4","narration.mp3","captions.srt"],"audio":["narration.mp3"],"subtitle":["captions.srt"]}[job["mode"]]
    files=[ROOT/lid/n for n in names]
    if any(not p.is_file() or p.is_symlink() or p.stat().st_size==0 for p in files) or sum(p.stat().st_size for p in files)>LIMIT:
        print("Output missing or exceeds 12 MiB; job failed.",flush=True);cloud(path+"fail",{});JOURNAL.unlink(missing_ok=True);return
    for p in files:
        total=p.stat().st_size
        with p.open("rb") as f:
            i=0
            while True:
                data=f.read(CHUNK)
                if not data:break
                cloud(path+"files/"+p.name+"/"+str(i),data,"PUT",{"Content-Type":"application/octet-stream","x-file-size":str(total)})
                i+=1
    cloud(path+"finish",{})
    try:local("tasks/"+lid+"/delivered",{})
    except Exception:print("Local delivery acknowledgment pending.",flush=True)
    JOURNAL.unlink(missing_ok=True);print("SAKO job delivered:",jid,flush=True)
def main():
    with (ROOT/"agent.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        print("SAKO outbound agent starting. No tunnel needed.",flush=True)
        while True:
            try:
                d=local("tasks");caps=d.get("capabilities",{})
                result=cloud("claim",{"local":caps.get("local") is True})
                if result.get("job"):run_job(result["job"])
                elif JOURNAL.exists():JOURNAL.unlink()
                time.sleep(15)
            except Exception as e:
                print("Agent retry:",type(e).__name__,getattr(e,"code",""),flush=True);time.sleep(20)
if __name__=="__main__":main()
