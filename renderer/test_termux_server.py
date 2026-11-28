import importlib.util
import pathlib
import tempfile
import threading
import unittest
import urllib.request
import urllib.error
import json
p=pathlib.Path(__file__).with_name("termux_server.py")
spec=importlib.util.spec_from_file_location("renderer",p)
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
class Test(unittest.TestCase):
    def test_validation(self):
        self.assertRaises(ValueError,r.validate,"audio",{"video_script":"", "voice_name":"en-US-GuyNeural"})
        self.assertRaises(ValueError,r.validate,"videos",{"video_script":"hello","voice_name":"en-US-GuyNeural","video_source":"aigei"})
        self.assertEqual(r.validate("audio",{"video_script":"hello","voice_name":"en-US-GuyNeural"})["video_script"],"hello")
    def test_local_clip(self):
        old=r.ROOT
        try:
            with tempfile.TemporaryDirectory() as tmp:
                r.ROOT=pathlib.Path(tmp)
                body={"video_script":"hello","voice_name":"en-US-GuyNeural","video_source":"local","video_aspect":"9:16"}
                self.assertRaises(ValueError,r.validate,"videos",body)
                (r.ROOT/"local-clip.mp4").write_bytes(b"test")
                self.assertEqual(r.validate("videos",body)["video_source"],"local")
        finally:r.ROOT=old
    def test_artifact_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=pathlib.Path(tmp)
            with self.assertRaises(RuntimeError): r.validate_artifact(folder,"captions.srt")
            (folder/"captions.srt").write_text("invalid",encoding="utf-8")
            with self.assertRaises(RuntimeError): r.validate_artifact(folder,"captions.srt")
            (folder/"captions.srt").write_text("1\n00:00:00,000 --> 00:00:01,000\nHello\n",encoding="utf-8")
            r.validate_artifact(folder,"captions.srt")
    def test_private_http(self):
        r.KEY="test-secret-only-not-production"
        s=r.ThreadingHTTPServer(("127.0.0.1",0),r.Handler)
        thread=threading.Thread(target=s.serve_forever,daemon=True);thread.start()
        try:
            url="http://127.0.0.1:"+str(s.server_port)+"/api/v1/tasks"
            with self.assertRaises(urllib.error.HTTPError) as cm:urllib.request.urlopen(url,timeout=3)
            self.assertEqual(cm.exception.code,401)
            with urllib.request.urlopen(urllib.request.Request(url,headers={"x-api-key":r.KEY}),timeout=3) as f:self.assertEqual(json.load(f)["status"],200)
        finally:s.shutdown();s.server_close();thread.join()
    def test_job_recovery_and_delivered_cleanup(self):
        old=r.ROOT;oldjobs=r.JOBS.copy();oldactive=r.ACTIVE
        try:
            with tempfile.TemporaryDirectory() as tmp:
                r.ROOT=pathlib.Path(tmp)
                a="00000000-0000-4000-8000-000000000001"
                b="00000000-0000-4000-8000-000000000002"
                r.save_job({"task_id":a,"state":4,"progress":60})
                r.save_job({"task_id":b,"state":1,"progress":100,"delivered":True})
                r.recover_jobs()
                self.assertEqual(r.JOBS[a]["state"],-1)
                self.assertEqual(r.JOBS[b]["state"],1)
                self.assertFalse(r.ACTIVE)
                r.JOBS[a]["delivered"]=False
                for i in range(18):
                    jid="00000000-0000-4000-8000-"+str(10+i).zfill(12)
                    r.JOBS[jid]={"task_id":jid,"state":1,"delivered":False}
                r.prune_delivered()
                self.assertIn(a,r.JOBS)
                self.assertNotIn(b,r.JOBS)
                self.assertEqual(len(r.JOBS),19)
        finally:
            r.ROOT=old;r.JOBS.clear();r.JOBS.update(oldjobs);r.ACTIVE=oldactive
if __name__=="__main__":unittest.main()
