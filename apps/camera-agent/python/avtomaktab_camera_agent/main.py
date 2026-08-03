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
        self.api = ApiClient(cfg["apiUrl"], cfg["agentToken"])
        self.cameras: list[dict[str, Any]] = []
        self._lock = threading.Lock()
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

    def heartbeat(self) -> None:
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
        print("Tarmoqda kameralar qidirilmoqda (ONVIF + SSDP + multi-vendor skaner)...")
        discovered = scan_local_network(self.cfg)
        print(f"Topildi: {len(discovered)} ta")
        if not discovered:
            return
        self.api.request(
            "/camera-agent/cameras/sync",
            method="POST",
            body={"cameras": discovered},
        )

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
            try:
                for jpeg in iter_mjpeg_frames(
                    camera["rtspUrl"],
                    {**self.cfg, "streamWidth": 640, "streamQuality": 8, "streamFps": 1},
                    fps=1,
                ):
                    try:
                        self._upload_queue.put_nowait((external_id, jpeg))
                    except queue.Full:
                        pass
                    break
            except Exception:
                pass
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
            if active:
                print(f"RTSP → HLS: {active} ta kamera ({self.public_url})")
        except Exception as err:
            print(f"Config: {err}")

    def run(self) -> None:
        token = self.cfg.get("agentToken", "")
        if not token or "PASTE" in token:
            print("config.json da agentToken ni web admin → Kameralar → PC agent dan oling")
            sys.exit(1)

        print(f"Avtomaktab kamera agenti v{__version__}")
        print(f"API: {self.cfg['apiUrl']}")
        self._hls_server.start()
        print(f"RTSP/HLS server: {self.public_url}")

        workers = max(1, min(2, self.cfg.get("uploadWorkers", 1)))
        for _ in range(workers):
            threading.Thread(target=self._upload_worker, daemon=True).start()

        self.heartbeat()
        self.discover_and_sync()
        self.refresh_config()

        threading.Thread(
            target=self._periodic,
            args=(self.cfg.get("heartbeatIntervalMs", 30000) / 1000, self.heartbeat, "Heartbeat"),
            daemon=True,
        ).start()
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
