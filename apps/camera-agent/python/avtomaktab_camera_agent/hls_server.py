from __future__ import annotations

import ipaddress
import json
import re
import socket
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse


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


# Parol tekshiruvini faqat shu manzillardan qabul qilamiz (VPS hub WireGuard IP + lokal).
DEFAULT_VERIFY_CALLERS = ("10.67.0.1", "127.0.0.1")


def verify_rtsp_credentials(rtsp_url: str, cfg: dict[str, Any]) -> str:
    """Kameraga RTSP orqali ulanib login/parolni tekshiradi.

    Natija: "ok" | "auth_failed" | "locked" | "stream_not_found" | "unreachable".
    URL va ffprobe xabari (ichida parol bor) hech qayerga yozilmaydi.
    """
    ffmpeg = cfg.get("ffmpegPath") or "ffmpeg"
    ffprobe = cfg.get("ffprobePath") or re.sub(r"ffmpeg(\.exe)?$", r"ffprobe\1", ffmpeg)
    try:
        out = subprocess.run(
            [
                ffprobe,
                "-v",
                "error",
                "-rtsp_transport",
                "tcp",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=codec_name",
                "-of",
                "csv=p=0",
                rtsp_url,
            ],
            capture_output=True,
            text=True,
            timeout=int(cfg.get("verifyTimeoutSec", 12)),
        )
    except subprocess.TimeoutExpired:
        return "unreachable"
    except Exception:
        return "unreachable"
    err = out.stderr or ""
    if out.returncode == 0 and (out.stdout or "").strip():
        return "ok"
    if "401" in err:
        return "auth_failed"
    if "403" in err:
        return "locked"
    if "404" in err or "400" in err:
        # Kamera login/parolni qabul qildi, lekin bu manzilda oqim yo'q (tur yoki kanal noto'g'ri).
        return "stream_not_found"
    return "unreachable"


def _is_allowed_verify_target(rtsp_url: str) -> bool:
    try:
        parsed = urlparse(rtsp_url)
        if parsed.scheme != "rtsp" or not parsed.hostname:
            return False
        return ipaddress.ip_address(parsed.hostname).is_private
    except ValueError:
        return False


class _HlsHandler(BaseHTTPRequestHandler):
    root: Path
    health_box: dict[str, Any]
    discover_box: dict[str, Any]
    cfg: dict[str, Any]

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

    def _verify_credentials(self) -> None:
        allowed = self.cfg.get("verifyAllowedCallers") or DEFAULT_VERIFY_CALLERS
        if self.client_address[0] not in allowed:
            self._json(403, {"ok": False, "error": "forbidden"})
            return
        try:
            length = min(int(self.headers.get("Content-Length") or 0), 8192)
            body = json.loads(self.rfile.read(length) or b"{}")
            rtsp_url = str(body.get("rtspUrl") or "")
        except (ValueError, TypeError):
            self._json(400, {"ok": False, "error": "bad_request"})
            return
        if not _is_allowed_verify_target(rtsp_url):
            self._json(400, {"ok": False, "error": "bad_target"})
            return
        result = verify_rtsp_credentials(rtsp_url, self.cfg)
        self._json(200, {"ok": result == "ok", "result": result})

    def do_POST(self) -> None:
        path = unquote(self.path.split("?", 1)[0])
        if path == "/api/verify-credentials":
            self._verify_credentials()
            return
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
        self._urls: dict[str, str] = {}
        self._codecs: dict[str, str] = {}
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
                    elif self._urls.get(external_id) != rtsp:
                        # Server havolani o'zgartirdi — eski oqimni to'xtatib, yangisini boshlaymiz.
                        self._stop_unlocked(external_id)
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
        codec = self._probe_codec(rtsp_url) if self.cfg.get("hlsCopyH264", True) else None
        if codec == "h264":
            # Kamera H.264 bersa — qayta siqmaymiz: to'liq sifat, protsessor deyarli band bo'lmaydi.
            video_args = ["-c:v", "copy"]
        else:
            # H.265 va boshqalar brauzerda ochilmaydi — H.264 ga qayta siqiladi (kuchsiz PC da og'ir).
            video_args = [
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
            ]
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
            *video_args,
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
            self._urls[external_id] = rtsp_url
            mode = "copy" if codec == "h264" else f"qayta siqish ({codec or 'kodek noma`lum'})"
            print(f"[{external_id}] RTSP → HLS ishga tushdi: {mode}")
        except Exception as err:
            print(f"[{external_id}] HLS boshlanmadi: {err}")

    def _probe_codec(self, rtsp_url: str) -> str | None:
        """Kamera video kodekini aniqlaydi (masalan "h264", "hevc"). Natija URL bo'yicha keshlanadi."""
        if rtsp_url in self._codecs:
            return self._codecs[rtsp_url]
        ffmpeg = self.cfg.get("ffmpegPath") or "ffmpeg"
        ffprobe = self.cfg.get("ffprobePath") or re.sub(r"ffmpeg(\.exe)?$", r"ffprobe\1", ffmpeg)
        try:
            out = subprocess.run(
                [
                    ffprobe,
                    "-v",
                    "error",
                    "-rtsp_transport",
                    "tcp",
                    "-select_streams",
                    "v:0",
                    "-show_entries",
                    "stream=codec_name",
                    "-of",
                    "csv=p=0",
                    rtsp_url,
                ],
                capture_output=True,
                text=True,
                timeout=12,
            )
        except Exception:
            return None
        codec = (out.stdout or "").strip().splitlines()[0].strip() if out.stdout.strip() else ""
        if out.returncode != 0 or not codec:
            return None
        self._codecs[rtsp_url] = codec
        return codec

    def _stop_unlocked(self, external_id: str) -> None:
        proc = self._processes.pop(external_id, None)
        self._urls.pop(external_id, None)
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
                "cfg": self.cfg,
            },
        )
        self._httpd = ThreadingHTTPServer(("0.0.0.0", self.port), handler)
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        if self._httpd:
            self._httpd.shutdown()
            self._httpd = None
