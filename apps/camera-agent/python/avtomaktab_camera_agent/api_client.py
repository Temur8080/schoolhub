from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any


class ApiClient:
    def __init__(self, api_url: str, agent_token: str = "", wg_ip: str = "") -> None:
        self.api_url = api_url.rstrip("/")
        self.agent_token = (agent_token or "").strip()
        self.wg_ip = (wg_ip or "").strip()

    def request(self, path: str, method: str = "GET", body: dict[str, Any] | None = None) -> Any:
        url = f"{self.api_url}{path}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"}
        if self.agent_token:
            headers["X-Camera-Agent-Token"] = self.agent_token
        if self.wg_ip:
            headers["X-Camera-Agent-Wg-Ip"] = self.wg_ip
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers=headers,
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                if resp.status == 204:
                    return None
                raw = resp.read()
                if not raw:
                    return None
                content_type = resp.headers.get("Content-Type", "")
                if "json" in content_type:
                    return json.loads(raw.decode("utf-8"))
                return raw.decode("utf-8")
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"{err.code} {path}: {detail}") from err
