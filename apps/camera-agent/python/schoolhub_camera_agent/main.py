from __future__ import annotations

import base64
import platform
import queue
import sys
import threading
import time
from pathlib import Path
from typing import Any
from urllib.parse import quote

from . import __version__
from .api_client import ApiClient
from .config import app_dir, load_config
from .discover import scan_local_network
from .hls_server import HlsHttpServer, HlsStreamManager
from .stream import iter_mjpeg_frames


class CameraAgent:
    def __init__(self, cfg: dict[str, Any]) -> None:
        self.cfg = cfg
        wg_ip = str(cfg.get("wgIp") or cfg.get("streamPublicHost") or "").strip()
        self.api = ApiClient(
            cfg["apiUrl"],
            agent_token=str(cfg.get("agentToken") or ""),
            wg_ip=wg_ip,
        )
        self.cameras: list[dict[str, Any]] = []
        self._lock = threading.Lock()
        self._discover_lock = threading.Lock()
        self._streaming_ids: set[str] = set()
        self._upload_queue: queue.Queue[tuple[str, bytes]] = queue.Queue(
            maxsize=cfg.get("uploadQueueSize", 12),
        )
        hls_dir = Path(cfg.get("hlsDir") or app_dir() / "hls-data")
        self._hls_manager = HlsStreamManager(cfg, hls_dir)
        port = int(cfg.get("streamPort", 9191))
        self._hls_server = HlsHttpServer(hls_dir, port, cfg)

    @property
    def public_url(self) -> str:
        return self._hls_server.public_url

    def _refresh_health(self) -> None:
        with self._lock:
            cam_count = len(self.cameras)
        self._hls_server.set_health(
            hostname=platform.node(),
            version=__version__,
            cameras=cam_count,
            publicUrl=self.public_url,
        )

    def heartbeat(self) -> None:
        self._refresh_health()
        self.api.request(
            "/camera-agent/heartbeat",
            method="POST",
            body={
                "hostname": platform.node(),
                "version": __version__,
                "publicUrl": self.public_url,
            },
        )

    def discover_and_sync(self) -> None:
        # Boshlang'ich, davriy va qo'lda skanerlar bir-biriga to'qnashmasin.
        if not self._discover_lock.acquire(blocking=False):
            return
        try:
            self._discover_and_sync_locked()
        finally:
            self._discover_lock.release()

    def _discover_and_sync_locked(self) -> None:
        print("Tarmoqda kameralar qidirilmoqda (ONVIF + SSDP + multi-vendor skaner)...")
        self._hls_server.set_discover_status(running=True, lastError=None)
        try:
            discovered = scan_local_network(self.cfg)
            print(f"Topildi: {len(discovered)} ta")
            if discovered:
                self.api.request(
                    "/camera-agent/cameras/sync",
                    method="POST",
                    body={"cameras": discovered},
                )
            self._hls_server.set_discover_status(
                running=False,
                lastCount=len(discovered),
                lastAt=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                lastError=None,
            )
        except Exception as exc:
            print(f"Discovery xato: {exc}")
            self._hls_server.set_discover_status(running=False, lastError=str(exc))
            raise

    def request_discover(self) -> None:
        """HTTP /api/discover — fon rejimida SSDP/ONVIF/IP skan."""
        status = getattr(self._hls_server, "_discover_box", {}).get("status") or {}
        if status.get("running"):
            return

        def _run() -> None:
            try:
                self.discover_and_sync()
            except Exception:
                pass

        threading.Thread(target=_run, daemon=True, name="manual-discover").start()

    def fetch_stream_cameras(self) -> list[dict[str, Any]]:
        data = self.api.request("/camera-agent/cameras/config")
        if isinstance(data, dict):
            return data.get("cameras") or []
        return []

    def upload_snapshot(self, external_id: str, jpeg: bytes) -> None:
        max_bytes = self.cfg.get("snapshotMaxBytes", 400_000)
        if len(jpeg) > max_bytes:
            return
        self.api.request(
            f"/camera-agent/cameras/{quote(external_id, safe='')}/snapshot",
            method="POST",
            body={"imageBase64": base64.b64encode(jpeg).decode("ascii")},
        )

    def set_camera_status(self, external_id: str, status: str) -> None:
        try:
            self.api.request(
                f"/camera-agent/cameras/{quote(external_id, safe='')}/status",
                method="PATCH",
                body={"status": status},
            )
        except Exception:
            pass

    def _upload_worker(self) -> None:
        while True:
            try:
                external_id, jpeg = self._upload_queue.get(timeout=1)
            except queue.Empty:
                continue
            try:
                self.upload_snapshot(external_id, jpeg)
            except Exception:
                pass
            finally:
                self._upload_queue.task_done()

    def _thumbnail_loop(self, camera: dict[str, Any]) -> None:
        external_id = camera["externalId"]
        interval = max(5, self.cfg.get("thumbnailIntervalSec", 15))
        while True:
            # Har safar joriy havolani olamiz: server URL'ni o'zgartirsa (masalan tuzatish), eski URL qolib ketmasin.
            with self._lock:
                current = next((c for c in self.cameras if c.get("externalId") == external_id), None)
            if not current or not current.get("rtspUrl"):
                with self._lock:
                    self._streaming_ids.discard(external_id)
                return
            # Thumbnail uchun sub oqim yetarli: asosiy 1080p oqimni dekodlash PC protsessorini qiynaydi.
            sources = [current["rtspUrl"]]
            if current.get("rtspSubUrl") and self.cfg.get("hlsUseSubstream", True):
                sources.insert(0, current["rtspSubUrl"])
            for source in sources:
                got_frame = False
                try:
                    for jpeg in iter_mjpeg_frames(
                        source,
                        {**self.cfg, "streamWidth": 640, "streamQuality": 8, "streamFps": 1},
                        fps=1,
                    ):
                        try:
                            self._upload_queue.put_nowait((external_id, jpeg))
                        except queue.Full:
                            pass
                        got_frame = True
                        break
                except Exception:
                    pass
                if got_frame:
                    break
            time.sleep(interval)

    def _ensure_thumbnail_threads(self) -> None:
        if not self.cfg.get("enableThumbnails", True):
            return
        with self._lock:
            cameras = list(self.cameras)
        for camera in cameras:
            external_id = camera["externalId"]
            if external_id in self._streaming_ids:
                continue
            self._streaming_ids.add(external_id)
            threading.Thread(
                target=self._thumbnail_loop,
                args=(camera,),
                daemon=True,
            ).start()

    def refresh_config(self) -> None:
        try:
            cameras = self.fetch_stream_cameras()
            with self._lock:
                self.cameras = cameras
            self._hls_manager.sync_cameras(cameras)
            self._ensure_thumbnail_threads()
            active = len(cameras)
            # Har 15 soniyada emas, faqat o'zgarganda yozamiz (jurnal to'lib ketmasin).
            if active != getattr(self, "_last_active_count", None):
                self._last_active_count = active
                print(f"RTSP → HLS: {active} ta kamera ({self.public_url})")
            # HLS ishlayotgan kameralarni API da ONLINE qilib turamiz.
            for camera in cameras:
                external_id = camera.get("externalId")
                if external_id and self._hls_manager.is_running(external_id):
                    self.set_camera_status(external_id, "ONLINE")
        except Exception as err:
            print(f"Config: {err}")

    def run(self) -> None:
        token = str(self.cfg.get("agentToken") or "").strip()
        wg_ip = str(self.cfg.get("wgIp") or self.cfg.get("streamPublicHost") or "").strip()
        if not token or "PASTE" in token:
            print("config.json da agentToken yo‘q — Admin → Kameralar → Agent → Token orqali oling")
            sys.exit(1)

        print(f"SchoolHub kamera agenti v{__version__}")
        print(f"API: {self.cfg['apiUrl']}")
        if wg_ip:
            print(f"WireGuard IP: {wg_ip}")
        self._hls_server.start()
        self._hls_server.set_discover_trigger(self.request_discover)
        self._refresh_health()
        print(f"RTSP/HLS server: {self.public_url}")
        print(f"Health: {self.public_url}/health")
        print(f"SSDP discover: {self.public_url}/api/discover")

        workers = max(1, min(2, self.cfg.get("uploadWorkers", 1)))
        for _ in range(workers):
            threading.Thread(target=self._upload_worker, daemon=True).start()

        # Boot race: WAN/DNS/VPN hali yo‘q bo‘lishi mumkin — crash o‘rniga kutamiz.
        self._wait_for_api()

        # Heartbeat darhol boshlanadi: boshlang'ich skanerlash (254 IP + ONVIF/SSDP) daqiqalab
        # davom etishi mumkin va shu vaqt ichida agent admin da offline bo'lib qolmasin.
        threading.Thread(
            target=self._periodic,
            args=(self.cfg.get("heartbeatIntervalMs", 30000) / 1000, self.heartbeat, "Heartbeat"),
            daemon=True,
        ).start()
        threading.Thread(target=self._initial_sync, daemon=True, name="initial-sync").start()
        threading.Thread(
            target=self._periodic,
            args=(self.cfg.get("discoveryIntervalMs", 120000) / 1000, self.discover_and_sync, "Discovery"),
            daemon=True,
        ).start()
        threading.Thread(
            target=self._periodic,
            args=(self.cfg.get("configPollIntervalMs", 15000) / 1000, self.refresh_config, "Config"),
            daemon=True,
        ).start()

        while True:
            time.sleep(3600)

    def _initial_sync(self) -> None:
        try:
            self.discover_and_sync()
        except Exception as err:
            print(f"Discovery: {err}")
        self.refresh_config()
        self._refresh_health()

    def _wait_for_api(self) -> None:
        """heartbeat muvaffaqiyatli bo‘lguncha qayta urinadi (tarmoq ochilishini kutadi)."""
        delay = 2.0
        attempt = 0
        while True:
            attempt += 1
            try:
                self.heartbeat()
                if attempt > 1:
                    print(f"API ulandi (urinish #{attempt})")
                return
            except Exception as err:
                print(f"API kutilyapti ({attempt}): {err}")
                time.sleep(delay)
                delay = min(delay * 1.5, 30.0)

    @staticmethod
    def _periodic(interval_sec: float, fn, label: str) -> None:
        while True:
            time.sleep(interval_sec)
            try:
                fn()
            except Exception as err:
                print(f"{label}: {err}")


def main() -> None:
    cfg = load_config()
    CameraAgent(cfg).run()


if __name__ == "__main__":
    main()
