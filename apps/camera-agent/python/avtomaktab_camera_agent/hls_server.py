from __future__ import annotations

import json
import re
import socket
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote


def get_lan_ip() -> str:
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


def _safe_external_id(external_id: str) -> str:
    return re.sub(r"[^a-zA-Z0-9._-]", "_", external_id)


class _HlsHandler(BaseHTTPRequestHandler):
    root: Path
    health_box: dict[str, Any]
    discover_box: dict[str, Any]

    def log_message(self, format: str, *args: Any) -> None:
        return

    def _json(self, code: int, obj: dict[str, Any]) -> None:
        payload = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(payload)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self) -> None:
        path = unquote(self.path.split("?", 1)[0])
        if path in ("/api/discover", "/discover", "/api/ssdp"):
            box = self.discover_box
            trigger = box.get("trigger")
            if not callable(trigger):
                self._json(503, {"ok": False, "error": "discover_unavailable"})
                return
            status = box.get("status") or {}
            if status.get("running"):
                self._json(202, {"ok": True, "started": False, **status})
                return
            try:
                trigger()
            except Exception as exc:
                self._json(500, {"ok": False, "error": str(exc)})
                return
            self._json(202, {"ok": True, "started": True, **(box.get("status") or {})})
            return
        self.send_error(404)

    def do_GET(self) -> None:
        path = unquote(self.path.split("?", 1)[0])
        if path in ("/health", "/api/health", "/status"):
            self._json(200, self.health_box.get("data") or {"ok": True})
            return
        if path in ("/api/discover", "/discover", "/api/ssdp"):
            status = self.discover_box.get("status") or {"running": False}
            self._json(200, {"ok": True, **status})
            return
        if not path.startswith("/hls/"):
            self.send_error(404)
            return
        rel = path[len("/hls/") :]
        file_path = (self.root / rel).resolve()
        if not str(file_path).startswith(str(self.root.resolve())):
            self.send_error(403)
            return
        if not file_path.is_file():
            self.send_error(404)
            return
        content_type = "application/vnd.apple.mpegurl" if file_path.suffix == ".m3u8" else "video/mp2t"
        data = file_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(data)


class HlsStreamManager:
    def __init__(self, cfg: dict[str, Any], base_dir: Path) -> None:
        self.cfg = cfg
        self.base_dir = base_dir
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self._processes: dict[str, subprocess.Popen[Any]] = {}
        self._lock = threading.Lock()

    def sync_cameras(self, cameras: list[dict[str, Any]]) -> None:
        active = {cam["externalId"] for cam in cameras if cam.get("rtspUrl")}
        with self._lock:
            for external_id in list(self._processes):
                if external_id not in active:
                    self._stop_unlocked(external_id)
            for camera in cameras:
                rtsp = camera.get("rtspUrl")
                external_id = camera.get("externalId")
                if not rtsp or not external_id:
                    continue
                if external_id in self._processes:
                    proc = self._processes[external_id]
                    if proc.poll() is not None:
                        self._processes.pop(external_id, None)
                    else:
                        continue
                self._start_unlocked(external_id, rtsp)

    def is_running(self, external_id: str) -> bool:
        with self._lock:
            proc = self._processes.get(external_id)
            return bool(proc and proc.poll() is None)

    def _start_unlocked(self, external_id: str, rtsp_url: str) -> None:
        safe_id = _safe_external_id(external_id)
        out_dir = self.base_dir / safe_id
        out_dir.mkdir(parents=True, exist_ok=True)
        playlist = out_dir / "index.m3u8"
        segment_pattern = str(out_dir / "seg_%03d.ts")
        ffmpeg = self.cfg.get("ffmpegPath") or "ffmpeg"
        gop = self.cfg.get("hlsGop", 25)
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
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-tune",
            "zerolatency",
            "-g",
            str(gop),
            "-vf",
            f"scale={self.cfg.get('streamWidth', 1280)}:-1",
            "-f",
            "hls",
            "-hls_time",
            str(self.cfg.get("hlsSegmentSec", 1)),
            "-hls_list_size",
            str(self.cfg.get("hlsListSize", 4)),
            "-hls_flags",
            "delete_segments+append_list+omit_endlist+program_date_time",
            "-hls_segment_filename",
            segment_pattern,
            str(playlist),
        ]
        try:
            proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            self._processes[external_id] = proc
            print(f"[{external_id}] RTSP → HLS ishga tushdi")
        except Exception as err:
            print(f"[{external_id}] HLS boshlanmadi: {err}")

    def _stop_unlocked(self, external_id: str) -> None:
        proc = self._processes.pop(external_id, None)
        if proc and proc.poll() is None:
            proc.kill()
            proc.wait(timeout=3)

    def stop_all(self) -> None:
        with self._lock:
            for external_id in list(self._processes):
                self._stop_unlocked(external_id)


def resolve_stream_public_url(cfg: dict[str, Any], port: int) -> str:
    override = cfg.get("streamPublicUrl")
    if override:
        return str(override).rstrip("/")
    host = cfg.get("streamPublicHost")
    if not host:
        api = str(cfg.get("apiUrl", ""))
        if "localhost" in api or "127.0.0.1" in api:
            host = "127.0.0.1"
        else:
            host = get_lan_ip()
    return f"http://{host}:{port}"


class HlsHttpServer:
    def __init__(self, root: Path, port: int, cfg: dict[str, Any]) -> None:
        self.root = root
        self.port = port
        self.cfg = cfg
        self._health_box: dict[str, Any] = {"data": {"ok": True}}
        self._discover_box: dict[str, Any] = {
            "trigger": None,
            "status": {"running": False, "lastCount": 0, "lastError": None},
        }
        self._httpd: ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None

    @property
    def public_url(self) -> str:
        return resolve_stream_public_url(self.cfg, self.port)

    def set_health(self, **kwargs: Any) -> None:
        self._health_box["data"] = {"ok": True, **kwargs}

    def set_discover_trigger(self, trigger: Any) -> None:
        self._discover_box["trigger"] = trigger

    def set_discover_status(self, **kwargs: Any) -> None:
        status = dict(self._discover_box.get("status") or {})
        status.update(kwargs)
        self._discover_box["status"] = status

    def start(self) -> None:
        handler = type(
            "Handler",
            (_HlsHandler,),
            {
                "root": self.root.resolve(),
                "health_box": self._health_box,
                "discover_box": self._discover_box,
            },
        )
        self._httpd = ThreadingHTTPServer(("0.0.0.0", self.port), handler)
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        if self._httpd:
            self._httpd.shutdown()
            self._httpd = None
