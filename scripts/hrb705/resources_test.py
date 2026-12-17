"""Offline tests. No systemd manager mutation and no camera access."""
import importlib.util
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("resources", Path(__file__).with_name("resources.py"))
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)
PLAN = (["local-video.service"], list(r.WORKERS), {0, 2}, {1, 3}, 50)
GROUPS = {0: {0, 2}, 1: {1, 3}, 2: {0, 2}, 3: {1, 3}}


class Tests(unittest.TestCase):
    def test_rendered_slices_and_dropins_parse(self):
        files = r.render(*PLAN)
        r.validate(files)
        self.assertEqual(3, sum(k.endswith(".slice") for k in files))
        self.assertEqual(1, files[r.BG].count("CPUQuota=50%"))
        for unit in (*r.WORKERS, *r.EXTRAS):
            text = files[unit + r.DROP]
            for rule in ("Nice=19", "IOSchedulingClass=idle", "Slice=" + r.BG,
                         "CPUAffinity=1 3", "AllowedCPUs=1 3"):
                self.assertIn(rule, text)
        media = files["local-video.service" + r.DROP]
        self.assertIn("Slice=" + r.MEDIA, media)
        self.assertIn("CPUAffinity=0 2", media)
        self.assertNotIn("Nice=19", media)

    def test_systemd_rejects_bad_directive(self):
        files = r.render(*PLAN)
        files[r.MEDIA] += "WrongAffinity=0\n"
        with self.assertRaisesRegex(ValueError, "SYSTEMD_VERIFY_FAILED"):
            r.validate(files)

    def test_auto_keep_smt_siblings_together(self):
        self.assertEqual(({0, 2}, {1, 3}), r.partition(set(GROUPS), GROUPS, {}))

    def test_range_parsing(self):
        self.assertEqual({0, 1, 4, 8}, r.cpus("0-1,4 8\n"))
        for mask in ("", "-5", "0..2", "4-2", "1\n[Service]", "all"):
            with self.assertRaises(ValueError):
                r.cpus(mask)

    def test_invalid_topologies_refused(self):
        for a, b in (("0", "2"), ("0", "0"), ("0", "9"), ("0", "")):
            with self.assertRaises(ValueError):
                r.partition(set(GROUPS), GROUPS, {"HRB_MEDIA_CPUS": a, "HRB_BG_CPUS": b})
        with self.assertRaises(ValueError):
            r.partition({0, 2}, GROUPS, {})

    def test_no_implicit_live_service_or_unsafe_unit(self):
        with patch.object(r.os, "sched_getaffinity", return_value=set(GROUPS)), \
             patch.object(r, "siblings", side_effect=lambda i, _: GROUPS[i]):
            for bad in ("", "../x.service", "--x.service", "foo.timer", r.WORKERS[0],
                        "a.service a.service", "a.service\n[Unit]"):
                with self.assertRaises(ValueError):
                    r.config({"HRB_MEDIA_UNITS": bad})

    def test_no_cgroup_confirmation_on_file_install_alone(self):
        with patch.object(r, "systemctl", side_effect=["active", "/system.slice/x.service"]):
            with self.assertRaisesRegex(ValueError, "CONTROL_GROUP_MISMATCH"):
                r.verify("--apply", *PLAN)

    def test_apply_can_only_start_background_slice(self):
        with patch.object(r, "systemctl") as ctl, patch.object(r, "check_pool"), \
             patch.object(r, "check_service") as srv:
            r.verify("--apply", *PLAN)
            ctl.assert_called_once_with("start", r.BG)
            self.assertEqual("local-video.service", srv.call_args.args[0])

    def test_effective_quota_is_required(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(r, "group", return_value=Path(tmp)):
            root = Path(tmp)
            (root / "cpuset.cpus.effective").write_text("1,3\n")
            (root / "cpu.max").write_text("10000 20000\n")
            self.assertEqual("/hrb.slice/hrb-autonomy.slice/" + r.BG, r.check_pool(r.BG, {1, 3}, 50))
            for value in ("max 20000\n", "20000 20000\n"):
                (root / "cpu.max").write_text(value)
                with self.assertRaisesRegex(ValueError, "CPU_QUOTA_MISMATCH"):
                    r.check_pool(r.BG, {1, 3}, 50)

    def test_staging_and_conflict_safe_rollback(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(r, "UNITS", Path(tmp)), \
             patch.object(r, "check_dir"), patch.object(r, "systemctl") as ctl:
            root = Path(tmp)
            journal = root / "journal.json"
            files = r.render(*PLAN)
            with patch.object(r, "check_files", return_value={
                        name: r.hashlib.sha256(text.encode()).hexdigest() for name, text in files.items()}):
                r.stage(files, journal)
            bg = root / r.BG
            bg.write_text("owner change\n")
            with self.assertRaisesRegex(ValueError, "ROLLBACK_CONFLICT"):
                r.rollback(journal)
            self.assertTrue((root / r.MEDIA).exists())
            bg.write_text(files[r.BG])
            r.rollback(journal)
            self.assertFalse(any((root / f).exists() for f in files))
            ctl.assert_not_called()

    def test_worker_process_has_idle_priority_and_nice_19(self):
        result = subprocess.check_output(["nice", "-n", "19", "ionice", "-c", "3",
                                          "/usr/bin/python3", "-I", "-c",
                                          "import os,subprocess; print(os.getpriority(0,0),"
                                          "subprocess.check_output(['ionice','-p',str(os.getpid())],"
                                          "text=True).strip())"], text=True)
        self.assertEqual("19 idle", result.strip())


if __name__ == "__main__":
    unittest.main(verbosity=2)
