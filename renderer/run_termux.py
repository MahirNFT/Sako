#!/usr/bin/env python3
"""Foreground supervisor for the private Android renderer and outbound agent."""
import fcntl
import pathlib
import subprocess
import sys
import time
import signal
import urllib.error
from render_agent import local, req, CLOUD, KEY

ROOT=pathlib.Path.home()/".sako-renderer-native"
HERE=pathlib.Path(__file__).resolve().parent
children={}
stopping=False

def stop(*_):
    global stopping
    stopping=True

def start(name, filename):
    p=children.get(name)
    if p is not None and p.poll() is None:
        return
    children[name]=subprocess.Popen([sys.executable,str(HERE/filename)],cwd=HERE.parent)
    print("Started",name,flush=True)

def local_status():
    try:
        d=local("tasks")
        return bool(d.get("capabilities",{}).get("native"))
    except Exception:
        return False

def relay_status():
    try:
        data=req(CLOUD+"/api/v1/tasks",KEY)
        if data.get("online") is True:
            return "ONLINE (recent Android heartbeat confirmed)"
        if data.get("queueAvailable") is True:
            return "OFFLINE (cloud queue available; no recent Android heartbeat)"
        return "UNKNOWN (relay returned no heartbeat status)"
    except urllib.error.HTTPError as e:
        return "HTTP "+str(e.code)+(" (waiting for Android heartbeat)" if e.code==503 else "")
    except Exception as e:
        return type(e).__name__

def main():
    with (ROOT/"supervisor.lock").open("a") as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            print("SAKO supervisor already running.");return
        signal.signal(signal.SIGTERM,stop)
        signal.signal(signal.SIGINT,stop)
        print("SAKO supervisor running. Keep Termux open.",flush=True)
        last_report=0
        try:
            while not stopping:
                ready=local_status()
                if not ready:
                    start("renderer","termux_server.py")
                    time.sleep(3)
                    ready=local_status()
                if ready and not stopping:
                    start("agent","render_agent.py")
                if time.monotonic()-last_report>=30 or last_report==0:
                    print("Local renderer:", "ONLINE" if ready else "OFFLINE",flush=True)
                    print("Cloud relay:",relay_status() if ready else "waiting for local renderer",flush=True)
                    last_report=time.monotonic()
                time.sleep(5)
        finally:
            for p in reversed(list(children.values())):
                if p.poll() is None:p.terminate()
            for p in reversed(list(children.values())):
                try:p.wait(timeout=5)
                except subprocess.TimeoutExpired:p.kill();p.wait()
            print("Supervisor stopped.",flush=True)

if __name__=="__main__":main()
