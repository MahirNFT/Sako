import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import URLError

class AgentRecovery(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        home=pathlib.Path(self.temp.name)
        root=home/".sako-renderer-native"
        root.mkdir();(root/"renderer.key").write_text("test-key-not-production")
        p=pathlib.Path(__file__).with_name("render_agent.py")
        spec=importlib.util.spec_from_file_location("agent",p)
        self.a=importlib.util.module_from_spec(spec)
        with patch("pathlib.Path.home",return_value=home):spec.loader.exec_module(self.a)
        self.jid="00000000-0000-4000-8000-000000000001"
        self.job={"id":self.jid,"mode":"audio","body":{"video_script":"hello"}}
    def test_uncertain_submission_preserves_id(self):
        a=self.a
        with patch.object(a,"local",side_effect=[{"capabilities":{"durableJobs":True}},URLError("lost response")]):
            with self.assertRaises(URLError):a.run_job(self.job)
        self.assertEqual(a.load_journal(),{"id":self.jid,"localId":None,"stable":True})
        with patch.object(a,"local",side_effect=[{"task_id":self.jid},{"state":-1,"progress":5}]) as local,patch.object(a,"cloud") as cloud:
            a.run_job(self.job)
            self.assertEqual(local.call_args_list[0].args[1]["request_id"],self.jid)
            cloud.assert_called_with("jobs/"+self.jid+"/fail",{})
        self.assertFalse(a.JOURNAL.exists())
    def test_finish_reconciliation_preserves_ack_on_failure(self):
        a=self.a;a.store({"id":self.jid,"localId":self.jid,"stable":True})
        with patch.object(a,"req",return_value={"state":1}),patch.object(a,"local",side_effect=URLError("offline")):
            with self.assertRaises(URLError):a.reconcile()
        self.assertTrue(a.JOURNAL.exists())
        with patch.object(a,"req",return_value={"state":1}),patch.object(a,"local") as local:
            a.reconcile();local.assert_called_once_with("tasks/"+self.jid+"/delivered",{})
        self.assertFalse(a.JOURNAL.exists())
    def test_legacy_uncertain_submission_not_replayed(self):
        a=self.a;a.store({"id":self.jid,"localId":None})
        with patch.object(a,"local") as local,patch.object(a,"cloud") as cloud:
            a.run_job(self.job);local.assert_not_called()
            cloud.assert_called_once_with("jobs/"+self.jid+"/fail",{})
if __name__=="__main__":unittest.main()
