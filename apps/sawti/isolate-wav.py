# SAWTI_LOCAL_ENGINE
"""Run the pinned HRB Audio isolator on a local PCM16 WAV without uploading it."""
import argparse
import hashlib
from pathlib import Path
import wave

import numpy as np


# halavhrb-core/hrb-audio isolate.py at 02cd27e00fbc6343db76a0feae85bb5444fa1746.
ENGINE_SHA256 = "625ee8b306d526d3ddd8f6d4528a049f51f6ffd671e30817030b4629f233afbf"


def load_engine():
    if "isolate" in globals():  # private, self-contained local build
        return globals()["isolate"]
    engine = Path(__file__).with_name("isolate.py")
    if not engine.is_file():
        raise ValueError("ضع النسخة المعتمدة من isolate.py بجانب أداة التشغيل.")
    source = engine.read_bytes().replace(b"\r\n", b"\n")
    if hashlib.sha256(source).hexdigest() != ENGINE_SHA256:
        raise ValueError("إصدار isolate.py لا يطابق النسخة المعتمدة.")
    # Run only the verified bytes. Never import a cached or different isolate.py.
    namespace = {"__name__": "hrb_audio_isolate"}
    exec(compile(source, str(engine), "exec"), namespace)
    return namespace["isolate"]


def process(source, target):
    isolate = load_engine()
    with wave.open(str(source), "rb") as reader:
        channels, width, rate, length, compression, _ = reader.getparams()
        if (channels not in (1, 2) or width != 2 or compression != "NONE"
                or not 8000 <= rate <= 96000 or not length):
            raise ValueError("المطلوب WAV PCM 16 بت بقناة أو قناتين من 8 إلى 96 كيلوهرتز.")
        if length * channels * width > 0xFFFFFFFF - 36:
            raise ValueError("حجم الملف يتجاوز سعة WAV.")
        # Keep memory bounded and discard the window taper at either edge.
        block, margin = 131072, 2048
        with target.open("xb") as out:
            try:
                with wave.open(out, "wb") as writer:
                    writer.setparams(reader.getparams())
                    for start in range(0, length, block):
                        stop = min(length, start + block)
                        left, right = max(0, start - margin), min(length, stop + margin)
                        reader.setpos(left)
                        raw = reader.readframes(right - left)
                        if len(raw) != (right - left) * channels * width:
                            raise ValueError("الملف منقوص. تحقق من التسجيل الأصلي.")
                        data = np.frombuffer(raw, dtype="<i2").reshape(-1, channels)
                        edges = (margin - start + left, stop + margin - right)
                        data = np.pad(data, (edges, (0, 0)), mode="edge")
                        result = np.empty((stop - start, channels), dtype="<i2")
                        for i in range(channels):
                            track = data[:, i].astype(np.float32) / 32768.0
                            clean = isolate(track, sr=rate)[margin:-margin]
                            result[:, i] = np.rint(clean * 32768).clip(-32768, 32767)
                        writer.writeframesraw(result.tobytes())
            except BaseException:
                out.close()
                target.unlink(missing_ok=True)
                raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="عزل ضوضاء التسجيل على هذا الجهاز")
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    args = parser.parse_args()
    try:
        process(args.source, args.target)
    except FileExistsError:
        parser.error("الملف المطلوب موجود. اختر اسمًا جديدًا لحفظ النتيجة.")
    except (ValueError, OSError, EOFError, wave.Error) as error:
        parser.error(str(error) or "تعذرت قراءة ملف الصوت.")
