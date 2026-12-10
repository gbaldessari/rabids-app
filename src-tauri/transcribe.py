"""Transcribe a local audio file on the GPU.

Usage: transcribe <audio-or-video> [--lang es]

PyAV stays at 17.0.1. Version 19 removed metadata_errors and faster-whisper
cannot open the file.
"""

import os
import sys
import warnings


def _cuda_path() -> None:
    # CTranslate2 loads cublas64_12.dll via LoadLibrary, which only sees PATH.
    bins = []
    for name in ("nvidia.cublas", "nvidia.cudnn", "nvidia.cuda_nvrtc"):
        try:
            mod = __import__(name, fromlist=["__path__"])
        except ImportError:
            continue
        for root in mod.__path__:
            bin_dir = os.path.join(root, "bin")
            if os.path.isdir(bin_dir):
                bins.append(bin_dir)
    if bins:
        os.environ["PATH"] = os.pathsep.join(bins) + os.pathsep + os.environ.get("PATH", "")


_cuda_path()

warnings.filterwarnings("ignore", message=".*unauthenticated requests.*")
warnings.filterwarnings("ignore", message=".*symlinks.*")

from faster_whisper import WhisperModel


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    lang = None
    if "--lang" in args:
        i = args.index("--lang")
        lang = args[i + 1]
        del args[i : i + 2]
    if len(args) != 1:
        print("uso: transcribe <audio-o-video> [--lang es]", file=sys.stderr)
        sys.exit(2)

    model = WhisperModel("large-v3", device="cuda", compute_type="float16")
    segments, info = model.transcribe(args[0], language=lang, vad_filter=True)
    print(f"# {info.language} ({info.language_probability:.0%}) {info.duration:.1f}s")
    for segment in segments:
        print(f"[{segment.start:.2f} -> {segment.end:.2f}] {segment.text.strip()}")


if __name__ == "__main__":
    main()
