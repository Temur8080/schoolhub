from __future__ import annotations

import subprocess
from typing import Any


def capture_jpeg(rtsp_url: str, cfg: dict[str, Any]) -> bytes:
    ffmpeg = cfg.get("ffmpegPath") or "ffmpeg"
    width = cfg.get("snapshotWidth", 1280)
    quality = cfg.get("snapshotQuality", 8)
    args = [
        ffmpeg,
        "-rtsp_transport",
        "tcp",
        "-i",
        rtsp_url,
        "-frames:v",
        "1",
        "-vf",
        f"scale={width}:-1",
        "-q:v",
        str(quality),
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "pipe:1",
    ]
    try:
        proc = subprocess.run(
            args,
            capture_output=True,
            timeout=15,
            check=False,
        )
    except subprocess.TimeoutExpired as err:
        raise RuntimeError("ffmpeg timeout") from err
    except FileNotFoundError as err:
        raise RuntimeError(f"ffmpeg topilmadi: {ffmpeg}") from err

    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg exit {proc.returncode}")
    if not proc.stdout:
        raise RuntimeError("ffmpeg bo'sh kadr qaytardi")
    return proc.stdout
