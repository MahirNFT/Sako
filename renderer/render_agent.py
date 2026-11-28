#!/usr/bin/env python3
"""Private, outbound-only SAKO agent. Run alongside the local Termux renderer."""
import fcntl
import os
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
    temp=JOURNAL.with_suffix(".tmp")
    with os.fdopen(os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_TRUNC|os.O_NOFOLLOW,0o600),"w") as out:
        json.dump(data,out);out.flush();os.fsync(out.fileno())
    temp.replace(JOURNAL)
def load_journal():
    if not JOURNAL.exists():return {}
    data=json.loads(JOURNAL.read_text())
    if not isinstance(data,dict):raise RuntimeError("Invalid agent journal")
    return data
def acknowledge(lid):
    if isinstance(lid,str) and re.fullmatch(r"[a-f0-9-]{36}",lid):
        local("tasks/"+lid+"/delivered",{})
def reconcile():
    # A lost finish response must not discard the only local acknowledgment record.
    saved=load_journal()
    if not saved:return
    jid=saved.get("id")
    if not isinstance(jid,str) or not re.fullmatch(r"[a-f0-9-]{36}",jid):raise RuntimeError("Invalid journal job ID")
    try:d=req(CLOUD+"/api/v1/tasks/"+jid,KEY)
    except urllib.error.HTTPError as e:
        if e.code==404:
            print("Cloud job no longer retained; preserving local output.",flush=True)
            JOURNAL.unlink(missing_ok=True);return
        raise
    if d.get("state")==1:
        acknowledge(saved.get("localId"))
        JOURNAL.unlink(missing_ok=True)
    elif d.get("state")==-1:
        JOURNAL.unlink(missing_ok=True)
    else:raise RuntimeError("Cloud job not terminal")
def run_job(job):
    jid=job["id"];assert re.fullmatch(r"[a-f0-9-]{36}",jid)
    path="jobs/"+jid+"/"
    saved=load_journal()
    if saved and saved.get("id")!=jid:
        reconcile()
        saved=load_journal()
        if saved:raise RuntimeError("Prior job reconciliation pending")
    if not saved:
        caps=local("tasks").get("capabilities",{})
        if caps.get("durableJobs") is not True:
            raise RuntimeError("Update local renderer to durable version before claiming jobs")
        saved={"id":jid,"localId":None,"stable":True}
        store(saved)
    lid=saved.get("localId")
    if not lid:
        if saved.get("stable") is not True:
            cloud(path+"fail",{});JOURNAL.unlink(missing_ok=True);return
        # Same UUID and payload are idempotent on the durable local renderer.
        try:
            lid=local(job["mode"],{**job["body"],"request_id":jid})["task_id"]
        except urllib.error.HTTPError as e:
            if e.code in (400,409):
                cloud(path+"fail",{});JOURNAL.unlink(missing_ok=True);return
            raise
        if lid!=jid:raise RuntimeError("Local renderer did not preserve stable request ID")
        store({"id":jid,"localId":lid,"stable":True})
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
    acknowledge(lid)
    JOURNAL.unlink(missing_ok=True);print("SAKO job delivered:",jid,flush=True)
def main():
    with (ROOT/"agent.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        print("SAKO outbound agent starting. No tunnel needed.",flush=True)
        while True:
            try:
                d=local("tasks");caps=d.get("capabilities",{})
                if caps.get("durableJobs") is not True:
                    raise RuntimeError("Local renderer upgrade required")
                result=cloud("claim",{"local":caps.get("local") is True})
                if result.get("job"):run_job(result["job"])
                elif JOURNAL.exists():reconcile()
                time.sleep(15)
            except Exception as e:
                print("Agent retry:",type(e).__name__,getattr(e,"code",""),flush=True);time.sleep(20)
if __name__=="__main__":main()
