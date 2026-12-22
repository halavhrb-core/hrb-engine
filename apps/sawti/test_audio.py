"""Run with HRB_AUDIO_ISOLATE pointing to hrb-audio's pinned isolate.py."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import wave

import numpy as np

ROOT = Path(__file__).resolve().parent


def run(*args, ok=True):
    result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True)
    if (result.returncode == 0) != ok:
        raise AssertionError(result.stderr or "expected command failure")


class SawtiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        run("node", "build.mjs")
        run("node", "build.mjs", "--local")

    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=ROOT)
        self.addCleanup(temp.cleanup)
        work = Path(temp.name)
        self.launcher = work / "isolate-wav.py"
        self.engine = work / "isolate.py"
        self.source = work / "input.wav"
        self.target = work / "clean.wav"
        shutil.copyfile(ROOT / "dist" / "isolate-wav.py", self.launcher)
        shutil.copyfile(os.environ["HRB_AUDIO_ISOLATE"], self.engine)
        samples = np.zeros((139599, 2), dtype="<i2")
        samples[:, 0] = np.random.default_rng(20).integers(-6000, 6001, len(samples))
        with wave.open(str(self.source), "wb") as w:
            w.setparams((2, 2, 44100, len(samples), "NONE", "not compressed"))
            w.writeframes(samples.tobytes())

    def test_public_launcher_matches_private_build(self):
        self.assertNotIn("def isolate(", self.launcher.read_text())
        run(sys.executable, self.launcher, self.source, self.target)
        with wave.open(str(self.target), "rb") as reader:
            self.assertEqual(reader.getparams()[:4], (2, 2, 44100, 139599))
            frames = np.frombuffer(reader.readframes(139599), "<i2").reshape(-1, 2)
            self.assertFalse(frames[:, 1].any())
            self.assertGreater(np.std(frames[:, 0]), 0)
            self.assertLess(np.std(frames[:, 0]), 3000)
        other = self.target.with_name("local.wav")
        self.engine.unlink()
        run(sys.executable, ROOT / "dist-local" / self.launcher.name, self.source, other)
        self.assertEqual(self.target.read_bytes(), other.read_bytes())

    def test_wrong_engine_rejected(self):
        self.engine.write_text("raise RuntimeError('should never run')")
        run(sys.executable, self.launcher, self.source, self.target, ok=False)
        self.assertFalse(self.target.exists())

    def test_no_overwrite(self):
        before = self.source.read_bytes()
        run(sys.executable, self.launcher, self.source, self.source, ok=False)
        self.assertEqual(self.source.read_bytes(), before)

    def test_truncated_input_not_saved(self):
        self.source.write_bytes(self.source.read_bytes()[:-22])
        run(sys.executable, self.launcher, self.source, self.target, ok=False)
        self.assertFalse(self.target.exists())


if __name__ == "__main__":
    unittest.main()
