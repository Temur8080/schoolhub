from __future__ import annotations

import ipaddress
import json
import os
import re
import socket
import subprocess
import threading
import time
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


# HLS: 1 soniyalik segment va 4 ta ro'yxat (~4 s bufer) tarmoqdagi kichik kechikishdayoq
# pleyerni qotirardi. 2 s × 6 = 12 s oyna segment o'chib ketishidan oldin yetarli zaxira beradi.
HLS_SEGMENT_SEC = 2
HLS_LIST_SIZE = 6

# Papka -> menejer: HTTP server so'rov kelganda menejerni "uyg'otishi" uchun (talab bo'yicha oqim).
_MANAGERS: dict[str, "HlsStreamManager"] = {}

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


def _client_allowed(cfg: dict[str, Any], ip: str) -> bool:
    """`allowedClients` (IP yoki CIDR ro'yxati) berilsa, faqat shulardan (va 127.0.0.1 dan) so'rov qabul qilinadi.
    Berilmasa — cheklov yo'q (eski xulq). Tavsiya: faqat VPS/hub va admin kompyuter WG IP lari."""
    allowed = cfg.get("allowedClients")
    if not allowed:
        return True
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    if addr.is_loopback:
        return True
    for entry in allowed:
        try:
            if addr in ipaddress.ip_network(str(entry).strip(), strict=False):
                return True
        except ValueError:
            continue
    return False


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

    def _gate(self) -> bool:
        if _client_allowed(self.cfg, self.client_address[0]):
            return True
        self.send_error(403)
        return False

    def do_OPTIONS(self) -> None:
        if not self._gate():
            return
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
        if not self._gate():
            return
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
        if not self._gate():
            return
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
        manager = _MANAGERS.get(str(self.root))
        if manager is not None:
            # Kimdir ko'ryapti: talab bo'yicha oqim kerak bo'lsa ishga tushadi, ishlayotgani to'xtamaydi.
            manager.on_request(rel.split("/", 1)[0])
        file_path = (self.root / rel).resolve()
        if not file_path.is_relative_to(self.root.resolve()):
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
    """Har kamera uchun bitta ffmpeg jarayoni. Ikki sifat yaratadi:
    - high: asosiy oqim (yuqori sifat), low: sub oqim (past sifat);
    va index.m3u8 master playlist. Pleyer (hls.js / ExoPlayer / AVPlayer) tarmoq tezligiga
    qarab sifatni o'zi almashtiradi — internet sekin bo'lsa video xiraroq, lekin uzilmasdan ketadi."""

    HLS_FLAGS = "delete_segments+append_list+omit_endlist+program_date_time+independent_segments+temp_file"

    def __init__(self, cfg: dict[str, Any], base_dir: Path) -> None:
        self.cfg = cfg
        self.base_dir = base_dir
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self._processes: dict[str, subprocess.Popen[Any]] = {}
        self._urls: dict[str, str] = {}
        self._sources: dict[str, dict[str, Any]] = {}
        self._variants: dict[str, list[dict[str, Any]]] = {}
        self._codecs: dict[str, str] = {}
        self._audio_codecs: dict[str, str] = {}  # URL -> ovoz kodeki ("" = ovoz yo'q)
        self._probe_failed: dict[str, float] = {}
        # Talab bo'yicha (faqat ko'rilayotganda) ishlaydigan kameralar: qayta siqish kerak bo'lganlar.
        self._lazy: dict[str, str] = {}  # external_id -> manba kaliti
        self._last_access: dict[str, float] = {}
        self._last_start: dict[str, float] = {}
        self._tx: set[str] = set()  # hozir qayta siqayotgan kameralar
        self._sid_to_eid: dict[str, str] = {}
        self._starting: set[str] = set()
        self._lock = threading.Lock()
        _MANAGERS[str(base_dir.resolve())] = self

    def sync_cameras(self, cameras: list[dict[str, Any]]) -> None:
        wanted: dict[str, tuple[str, str | None]] = {}
        for cam in cameras:
            external_id = cam.get("externalId")
            main = cam.get("rtspUrl")
            if not external_id or not main:
                continue
            wanted[external_id] = (str(main), str(cam.get("rtspSubUrl") or "") or None)
        to_start: list[str] = []
        with self._lock:
            for external_id in list(self._processes):
                if external_id not in wanted:
                    self._stop_unlocked(external_id)
            for external_id in list(self._sources):
                if external_id not in wanted:
                    self._sources.pop(external_id, None)
                    self._lazy.pop(external_id, None)
                    self._last_access.pop(external_id, None)
            for external_id, (main, sub) in wanted.items():
                key = f"{main}|{sub or ''}"
                self._sources[external_id] = {"main": main, "sub": sub, "key": key}
                self._sid_to_eid[_safe_external_id(external_id)] = external_id
                if external_id in self._processes:
                    proc = self._processes[external_id]
                    if proc.poll() is not None:
                        self._processes.pop(external_id, None)
                        if self._lazy.get(external_id) == key:
                            continue  # talab bo'yicha: keyingi so'rovda qayta ishga tushadi
                    elif self._urls.get(external_id) != key:
                        # Server manbani o'zgartirdi — eski oqimni to'xtatib, yangisini boshlaymiz.
                        self._stop_unlocked(external_id)
                        self._lazy.pop(external_id, None)
                    else:
                        continue
                elif self._lazy.get(external_id) == key:
                    continue  # talab bo'yicha: hozir hech kim ko'rmayapti
                to_start.append(external_id)
        # Manbalarni tekshirish (ffprobe) sekin bo'lishi mumkin — qulf tashqarisida.
        planned = [(eid, self._plan(self._sources[eid])) for eid in to_start if eid in self._sources]
        with self._lock:
            for external_id, variants in planned:
                if external_id not in self._processes:
                    self._start_unlocked(external_id, variants)
            self._reap_idle_unlocked()
        self._refresh_masters()

    def on_request(self, safe_id: str) -> None:
        """HTTP serverga shu kamera uchun so'rov keldi: talab bo'yicha oqimni uyg'otadi."""
        with self._lock:
            external_id = self._sid_to_eid.get(safe_id)
            if not external_id:
                return
            self._last_access[external_id] = time.monotonic()
            src = self._sources.get(external_id)
            proc = self._processes.get(external_id)
            if proc is not None and proc.poll() is None:
                return
            if not src or external_id not in self._lazy or external_id in self._starting:
                return
            # Ulanmaydigan kamera pleyerning har qayta urinishida ffmpeg'ni qayta ishga tushirmasin.
            backoff = float(self.cfg.get("hlsRestartBackoffSec", 20))
            if time.monotonic() - self._last_start.get(external_id, -1e9) < backoff:
                return
            self._starting.add(external_id)
        try:
            variants = self._plan(src)  # qulfsiz: ffprobe sekin bo'lishi mumkin
            with self._lock:
                proc = self._processes.get(external_id)
                if proc is None or proc.poll() is not None:
                    self._processes.pop(external_id, None)
                    admitted = self._admit(external_id, variants)
                    if admitted:
                        self._start_unlocked(external_id, admitted, force=True)
        finally:
            with self._lock:
                self._starting.discard(external_id)

    def _admit(self, external_id: str, variants: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Bir vaqtda qayta siqish sonini cheklaydi: kuchsiz PC grid sahifada barcha kameralarni
        birdan siqa olmaydi. Limitdan oshsa nusxa (copy) bo'ladigan sifat beriladi, bo'lmasa navbat kutadi."""
        if all(v["codec"] == "h264" for v in variants):
            return variants
        cap = int(self.cfg.get("hlsMaxTranscodes", max(1, os.cpu_count() or 2)))
        active = sum(
            1 for eid in self._tx if eid != external_id and eid in self._processes and self._processes[eid].poll() is None
        )
        if active < cap:
            return variants
        copyable = [v for v in variants if v["codec"] == "h264"]
        if copyable:
            print(f"[{external_id}] qayta siqish limiti ({cap}) to'ldi: faqat nusxa (copy) sifati beriladi")
            return copyable
        print(f"[{external_id}] qayta siqish limiti ({cap}) to'ldi: navbat kutilmoqda")
        return []

    def _reap_idle_unlocked(self) -> None:
        """Talab bo'yicha ishlayotgan, lekin hech kim ko'rmayotgan oqimlarni to'xtatadi (protsessorni bo'shatadi)."""
        idle_sec = float(self.cfg.get("hlsIdleStopSec", 30))
        now = time.monotonic()
        for external_id in list(self._lazy):
            if external_id not in self._processes:
                continue
            if now - self._last_access.get(external_id, 0.0) > idle_sec:
                self._stop_unlocked(external_id)
                self._clear_files(external_id)
                self._last_start.pop(external_id, None)  # bu xato emas: keyingi ko'rishda darhol ishga tushsin
                print(f"[{external_id}] HLS to'xtatildi: {int(idle_sec)} s hech kim ko'rmadi")

    def _clear_files(self, external_id: str) -> None:
        out_dir = self.base_dir / _safe_external_id(external_id)
        if not out_dir.is_dir():
            return
        for old in out_dir.iterdir():
            if old.suffix in (".ts", ".m3u8", ".tmp"):
                old.unlink(missing_ok=True)

    def is_running(self, external_id: str) -> bool:
        with self._lock:
            proc = self._processes.get(external_id)
            return bool(proc and proc.poll() is None)

    def _plan(self, src: dict[str, Any]) -> list[dict[str, Any]]:
        variants = self._plan_video(src)
        audio_url = self._audio_source(src, variants)
        for v in variants:
            v["audio_url"] = audio_url
        return variants

    def _audio_source(self, src: dict[str, Any], variants: list[dict[str, Any]]) -> str | None:
        """Ovoz manbasi. Ko'p kamerada mikrofon faqat asosiy oqimda yoqilgan, sub oqimda yo'q;
        barcha sifatlar bir xil ovozli bo'lishi uchun (sifat almashganda ovoz uzilmasin) bitta manba olinadi:
        avval asosiy oqim, bo'lmasa sub oqim."""
        if not self.cfg.get("hlsAudio", True):
            return None
        urls = [src["main"], src.get("sub")] + [v["url"] for v in variants]
        for url in urls:
            if url and self._audio_codecs.get(url):
                return url
        return None

    def _plan_video(self, src: dict[str, Any]) -> list[dict[str, Any]]:
        """Qaysi sifatlar yaratilishini tanlaydi. Oqim ochilmasa, uni tashlab yuboramiz."""
        main, sub = src["main"], src["sub"]
        probe = bool(self.cfg.get("hlsCopyH264", True))
        use_sub = bool(sub) and sub != main and bool(self.cfg.get("hlsUseSubstream", True))

        def check(url: str) -> tuple[str | None, bool]:
            codec = self._probe_codec(url) if probe else None
            return codec, (not probe) or codec is not None

        main_codec, main_ok = check(main)
        sub_codec, sub_ok = check(sub) if use_sub and sub else (None, False)
        high_width = int(self.cfg.get("streamWidth", 1280))
        low_width = int(self.cfg.get("hlsWidth", 640))
        # H.265 asosiy oqimni doimiy H.264 ga siqish kuchsiz PC ni to'ldirib tashlaydi (2 yadro, 9 kamera = yuklama 39).
        # Shuning uchun yuqori sifat faqat nusxa ko'chiriladigan (H.264) bo'lsa beriladi; aks holda faqat past sifat.
        high_ok = main_codec == "h264" or bool(self.cfg.get("hlsHighTranscode", False))
        if use_sub and self.cfg.get("hlsAdaptive", True) and main_ok and sub_ok and high_ok:
            return [
                {"name": "high", "url": main, "codec": main_codec, "high": True, "width": high_width},
                {"name": "low", "url": sub, "codec": sub_codec, "high": False, "width": low_width},
            ]
        if use_sub and sub_ok:
            return [{"name": "low", "url": sub, "codec": sub_codec, "high": False, "width": low_width}]
        # Sub oqim yo'q yoki ochilmaydi: faqat asosiy oqim. H.264 bo'lmasa, PC yengil bo'lishi uchun kichik o'lchamda siqamiz.
        width = high_width if (main_codec == "h264" or self.cfg.get("hlsHighTranscode", False)) else low_width
        return [{"name": "high", "url": main, "codec": main_codec, "high": True, "width": width}]

    def _video_args(self, v: dict[str, Any], seg_sec: int) -> list[str]:
        if v["codec"] == "h264":
            # Kamera H.264 bersa — qayta siqmaymiz (protsessor deyarli band bo'lmaydi).
            # Segment faqat kamera keyframe (GOP) chegarasida bo'linadi.
            return ["-c:v", "copy"]
        # H.265 va boshqalar brauzerda ochilmaydi — H.264 ga qayta siqiladi.
        # Keyframe har segment chegarasida: variantlar bir xil vaqt shkalasida bo'ladi.
        width = int(v["width"])
        return [
            "-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-threads", "1",
            # Kuchsiz PC: kadr tezligini kamaytiramiz (jonli kuzatuv uchun 10 kadr/s yetarli).
            "-r", str(self.cfg.get("hlsTranscodeFps", 10)),
            "-g", str(self.cfg.get("hlsGop", 20)),
            "-sc_threshold", "0",
            "-force_key_frames", f"expr:gte(t,n_forced*{seg_sec})",
            "-vf", f"scale={width}:-1",
        ]

    def _resolution(self, v: dict[str, Any]) -> str:
        if v["codec"] == "h264":
            return str(self.cfg.get("hlsHighRes" if v["high"] else "hlsLowRes", "1920x1080" if v["high"] else "640x360"))
        width = int(v["width"])
        height = int(round(width * 9 / 16 / 2)) * 2
        return f"{width}x{height}"

    def _write_master(self, out_dir: Path, variants: list[dict[str, Any]]) -> None:
        lines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-INDEPENDENT-SEGMENTS"]
        # Past sifat birinchi: pleyer tez boshlaydi, keyin tarmoq yetsa yuqoriga chiqadi.
        for v in sorted(variants, key=lambda item: item["high"]):
            # Haqiqiy o'lchangan bitrate (segmentlardan) — bo'lmasa taxmin. Noto'g'ri BANDWIDTH
            # sifat almashishini buzadi: pleyer "yuqori sifat sig'adi" deb xato qaror qiladi.
            bandwidth = int(
                v.get("bandwidth")
                or (self.cfg.get("hlsHighBandwidth", 4_000_000) if v["high"] else self.cfg.get("hlsLowBandwidth", 800_000))
            )
            label = "Yuqori" if v["high"] else "Past"
            resolution = v.get("resolution") or self._resolution(v)
            lines.append(f'#EXT-X-STREAM-INF:BANDWIDTH={bandwidth},RESOLUTION={resolution},NAME="{label}"')
            lines.append(f"{v['name']}.m3u8")
        tmp = out_dir / "index.m3u8.tmp"
        tmp.write_text("\n".join(lines) + "\n", encoding="utf-8")
        os.replace(tmp, out_dir / "index.m3u8")

    def _measure(self, out_dir: Path, v: dict[str, Any]) -> bool:
        """Variantning haqiqiy bitrate'i va o'lchamini segmentlardan aniqlaydi. O'zgargan bo'lsa True."""
        try:
            lines = (out_dir / f"{v['name']}.m3u8").read_text(encoding="utf-8").splitlines()
        except OSError:
            return False
        total_bytes = 0
        total_dur = 0.0
        last_seg: Path | None = None
        pending = 0.0
        for line in lines:
            if line.startswith("#EXTINF:"):
                try:
                    pending = float(line[8:].split(",")[0])
                except ValueError:
                    pending = 0.0
            elif line and not line.startswith("#") and pending:
                seg = out_dir / line.strip()
                try:
                    total_bytes += seg.stat().st_size
                except OSError:
                    pending = 0.0
                    continue
                total_dur += pending
                last_seg = seg
                pending = 0.0
        if total_dur < 4 or total_bytes <= 0:
            return False
        # Pik bitrate o'rtachadan yuqori bo'ladi (keyframe) — 20% zaxira.
        bandwidth = int(total_bytes * 8 / total_dur * 1.2)
        changed = False
        old = v.get("bandwidth")
        if not old or abs(bandwidth - old) / old > 0.2:
            v["bandwidth"] = bandwidth
            changed = True
        if not v.get("resolution") and last_seg is not None:
            res = self._probe_resolution(last_seg)
            if res:
                v["resolution"] = res
                changed = True
        return changed

    def _probe_resolution(self, segment: Path) -> str | None:
        ffmpeg = self.cfg.get("ffmpegPath") or "ffmpeg"
        ffprobe = self.cfg.get("ffprobePath") or re.sub(r"ffmpeg(\.exe)?$", r"ffprobe\1", ffmpeg)
        try:
            out = subprocess.run(
                [ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                 "-of", "csv=s=x:p=0", str(segment)],
                capture_output=True, text=True, timeout=8,
            )
        except Exception:
            return None
        text = (out.stdout or "").strip().splitlines()
        if out.returncode != 0 or not text or not re.fullmatch(r"\d+x\d+", text[0].strip()):
            return None
        return text[0].strip()

    def _refresh_masters(self) -> None:
        """Master playlistni haqiqiy bitrate/o'lcham bilan yangilaydi (yangi ochilgan pleyerlar uchun)."""
        with self._lock:
            items = [(eid, list(vs)) for eid, vs in self._variants.items() if eid in self._processes]
        for external_id, variants in items:
            out_dir = self.base_dir / _safe_external_id(external_id)
            changed = False
            for v in variants:
                changed = self._measure(out_dir, v) or changed
            if changed:
                try:
                    self._write_master(out_dir, variants)
                except OSError:
                    pass

    def _start_unlocked(self, external_id: str, variants: list[dict[str, Any]], force: bool = False) -> None:
        src = self._sources.get(external_id)
        if not src:
            return
        # Qayta siqish kerak bo'lsa (H.265 va h.k.), kuchsiz PC doimiy siqishga chidamaydi:
        # oqim faqat kimdir ko'rayotganda ishga tushadi. Nusxa ko'chiriladigan (H.264) oqimlar doim ishlaydi.
        needs_transcode = any(v["codec"] != "h264" for v in variants)
        if needs_transcode and not force and self.cfg.get("hlsOnDemandTranscode", True):
            first = external_id not in self._lazy
            self._lazy[external_id] = src["key"]
            if first:
                described = ", ".join(f"{v['name']}={v['codec'] or 'noma`lum'}" for v in variants)
                print(f"[{external_id}] HLS talab bo'yicha (qayta siqish kerak: {described})")
            return
        if not needs_transcode and not force:
            self._lazy.pop(external_id, None)
        out_dir = self.base_dir / _safe_external_id(external_id)
        out_dir.mkdir(parents=True, exist_ok=True)
        # Eski segment va playlistlarni tozalaymiz (oldingi rejim qoldiqlari aralashmasin).
        self._clear_files(external_id)
        ffmpeg = self.cfg.get("ffmpegPath") or "ffmpeg"
        seg_sec = max(1, int(self.cfg.get("hlsSegmentSec", HLS_SEGMENT_SEC)))
        list_size = max(3, int(self.cfg.get("hlsListSize", HLS_LIST_SIZE)))
        args = [ffmpeg, "-hide_banner", "-loglevel", "error", "-fflags", "+genpts+discardcorrupt"]
        inputs = [v["url"] for v in variants]
        audio_url = variants[0].get("audio_url") if variants else None
        if audio_url and audio_url not in inputs:
            inputs.append(audio_url)  # faqat ovoz uchun ochiladi (video paketlari tashlanadi)
        for url in inputs:
            args += ["-rtsp_transport", "tcp", "-i", url]
        for v in variants:
            args += ["-map", f"{inputs.index(v['url'])}:v:0"]
            if audio_url:
                # G.711 (kamera) brauzerda ochilmaydi: yengil AAC ga o'giramiz (8-16 kHz mono, juda arzon).
                args += ["-map", f"{inputs.index(audio_url)}:a:0", "-c:a", "aac", "-b:a", "32k",
                         "-ar", "16000", "-ac", "1", "-af", "aresample=async=1:first_pts=0"]
            else:
                args += ["-an"]
            args += [
                *self._video_args(v, seg_sec),
                "-f", "hls",
                "-hls_time", str(seg_sec),
                "-hls_list_size", str(list_size),
                "-hls_flags", self.HLS_FLAGS,
                "-hls_segment_filename", str(out_dir / f"{v['name']}_%03d.ts"),
                str(out_dir / f"{v['name']}.m3u8"),
            ]
        try:
            self._write_master(out_dir, variants)
            proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception as err:
            print(f"[{external_id}] HLS boshlanmadi: {err}")
            return
        self._processes[external_id] = proc
        self._urls[external_id] = src["key"]
        self._variants[external_id] = variants
        self._last_start[external_id] = time.monotonic()
        if needs_transcode:
            self._tx.add(external_id)
        else:
            self._tx.discard(external_id)
        described = ", ".join(
            f"{v['name']}={'copy' if v['codec'] == 'h264' else 'qayta siqish (' + str(v['codec'] or 'noma`lum') + ')'}"
            for v in variants
        )
        print(f"[{external_id}] RTSP → HLS ishga tushdi: {described}")

    def _probe_codec(self, rtsp_url: str) -> str | None:
        """Kamera video kodekini aniqlaydi (masalan "h264", "hevc"). Natija URL bo'yicha keshlanadi."""
        if rtsp_url in self._codecs:
            return self._codecs[rtsp_url]
        failed_at = self._probe_failed.get(rtsp_url)
        if failed_at is not None and time.monotonic() - failed_at < 60:
            return None  # yaqinda ochilmadi: har so'rovda 12 s kutmaymiz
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
                    "-show_entries",
                    "stream=codec_name,codec_type",
                    "-of",
                    "csv=p=0",
                    rtsp_url,
                ],
                capture_output=True,
                text=True,
                timeout=12,
            )
        except Exception:
            self._probe_failed[rtsp_url] = time.monotonic()
            return None
        codec = ""
        audio = ""
        for line in (out.stdout or "").splitlines():
            name, _, kind = line.strip().partition(",")
            if kind.startswith("video") and not codec:
                codec = name
            elif kind.startswith("audio") and not audio:
                audio = name
        if out.returncode != 0 or not codec:
            self._probe_failed[rtsp_url] = time.monotonic()
            return None
        self._codecs[rtsp_url] = codec
        self._audio_codecs[rtsp_url] = audio
        return codec

    def _stop_unlocked(self, external_id: str) -> None:
        proc = self._processes.pop(external_id, None)
        self._urls.pop(external_id, None)
        self._variants.pop(external_id, None)
        self._tx.discard(external_id)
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
