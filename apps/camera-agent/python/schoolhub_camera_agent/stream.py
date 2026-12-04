from __future__ import annotations

import subprocess
from collections.abc import Iterator
from typing import Any


def iter_mjpeg_frames(rtsp_url: str, cfg: dict[str, Any], fps: int | None = None) -> Iterator[bytes]:
    ffmpeg = cfg.get("ffmpegPath") or "ffmpeg"
    width = cfg.get("streamWidth", cfg.get("snapshotWidth", 960))
    quality = cfg.get("streamQuality", cfg.get("snapshotQuality", 7))
    rate = fps or cfg.get("streamFps", 10)
    args = [
        ffmpeg,
        "-hide_banner",
        "-loglevel",
        "error",
        "-rtsp_transport",
        "tcp",
        "-i",
        rtsp_url,
        "-an",
        "-f",
        "mjpeg",
        "-q:v",
        str(quality),
        "-r",
        str(rate),
        "-vf",
        f"scale={width}:-1",
        "pipe:1",
    ]
    proc = subprocess.Popen(
        args,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    if not proc.stdout:
        raise RuntimeError("ffmpeg stdout ochilmadi")

    buffer = b""
    try:
        while True:
            chunk = proc.stdout.read(8192)
            if not chunk:
                break
            buffer += chunk
            while True:
                start = buffer.find(b"\xff\xd8")
                if start < 0:
                    buffer = b""
                    break
                end = buffer.find(b"\xff\xd9", start + 2)
                if end < 0:
                    buffer = buffer[start:]
                    break
                end += 2
                yield buffer[start:end]
                buffer = buffer[end:]
    finally:
        proc.kill()
        proc.wait(timeout=3)
