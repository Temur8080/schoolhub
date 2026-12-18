from __future__ import annotations

import ipaddress
import re
import socket
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any
from urllib.parse import unquote, urlparse

_H = "http" + "://"

PROBE_XML_NVT = f"""<?xml version="1.0" encoding="UTF-8"?>
<e:Envelope xmlns:e="{_H}www.w3.org/2003/05/soap-envelope"
  xmlns:w="{_H}schemas.xmlsoap.org/ws/2004/08/addressing"
  xmlns:d="{_H}schemas.xmlsoap.org/ws/2005/04/discovery"
  xmlns:dn="{_H}www.onvif.org/ver10/network/wsdl">
  <e:Header>
    <w:MessageID>uuid:schoolhub-{{msg_id}}</w:MessageID>
    <w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To>
    <w:Action e:mustUnderstand="true">{_H}schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action>
  </e:Header>
  <e:Body>
    <d:Probe>
      <d:Types>dn:NetworkVideoTransmitter</d:Types>
    </d:Probe>
  </e:Body>
</e:Envelope>"""

PROBE_XML_DEVICE = f"""<?xml version="1.0" encoding="UTF-8"?>
<e:Envelope xmlns:e="{_H}www.w3.org/2003/05/soap-envelope"
  xmlns:w="{_H}schemas.xmlsoap.org/ws/2004/08/addressing"
  xmlns:d="{_H}schemas.xmlsoap.org/ws/2005/04/discovery"
  xmlns:tds="{_H}www.onvif.org/ver10/device/wsdl">
  <e:Header>
    <w:MessageID>uuid:schoolhub-{{msg_id}}</w:MessageID>
    <w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To>
    <w:Action e:mustUnderstand="true">{_H}schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action>
  </e:Header>
  <e:Body>
    <d:Probe>
      <d:Types>tds:Device</d:Types>
    </d:Probe>
  </e:Body>
</e:Envelope>"""

PROBE_XML_ANY = f"""<?xml version="1.0" encoding="UTF-8"?>
<e:Envelope xmlns:e="{_H}www.w3.org/2003/05/soap-envelope"
  xmlns:w="{_H}schemas.xmlsoap.org/ws/2004/08/addressing"
  xmlns:d="{_H}schemas.xmlsoap.org/ws/2005/04/discovery">
  <e:Header>
    <w:MessageID>uuid:schoolhub-{{msg_id}}</w:MessageID>
    <w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To>
    <w:Action e:mustUnderstand="true">{_H}schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action>
  </e:Header>
  <e:Body>
    <d:Probe/>
  </e:Body>
</e:Envelope>"""

WS_DISCOVERY_ADDR = "239.255.255.250"
WS_DISCOVERY_PORT = 3702
SSDP_PORT = 1900

SSDP_MSEARCH = (
    "M-SEARCH * HTTP/1.1\r\n"
    f"HOST: {WS_DISCOVERY_ADDR}:{SSDP_PORT}\r\n"
    'MAN: "ssdp:discover"\r\n'
    "MX: 3\r\n"
    "ST: {st}\r\n"
    "\r\n"
)

SSDP_TARGETS = (
    "ssdp:all",
    "upnp:rootdevice",
    "urn:schemas-upnp-org:device:Basic:1",
    "urn:schemas-upnp-org:device:MediaServer:1",
    "urn:schemas-upnp-org:device:InternetGatewayDevice:1",
    "urn:dial-multiscreen-org:service:dial:1",
)

CAMERA_PORTS = (554, 8554, 80, 8080, 8000, 88, 37777, 8899, 443, 9000, 10554, 34567)


def _detect_vendor(text: str) -> str:
    t = text.lower()
    checks = (
        ("hikvision", "HIKVISION"),
        ("hiksemi", "HIKVISION"),
        ("ds-", "HIKVISION"),
        ("dahua", "DAHUA"),
        ("amcrest", "DAHUA"),
        ("dh-", "DAHUA"),
        ("ipc-", "DAHUA"),
        ("uniview", "GENERIC"),
        ("axis", "GENERIC"),
        ("bosch", "GENERIC"),
        ("hanwha", "GENERIC"),
        ("samsung", "GENERIC"),
        ("vivotek", "GENERIC"),
        ("reolink", "GENERIC"),
        ("tp-link", "GENERIC"),
        ("tplink", "GENERIC"),
        ("tapo", "GENERIC"),
        ("xiaomi", "GENERIC"),
        ("imou", "GENERIC"),
        ("foscam", "GENERIC"),
        ("annke", "GENERIC"),
        ("lorex", "GENERIC"),
        ("swann", "GENERIC"),
        ("onvif", "ONVIF"),
    )
    for needle, vendor in checks:
        if needle in t:
            return vendor
    return "ONVIF"


def _camera_record(
    *,
    ip: str,
    vendor: str,
    name: str | None = None,
    mac: str | None = None,
    port: int = 554,
    external_id: str | None = None,
) -> dict[str, Any]:
    clean_mac = mac.replace("-", ":").lower() if mac else None
    return {
        "externalId": external_id or (clean_mac if clean_mac else f"ip-{ip}"),
        "name": name or f"{vendor} {ip}",
        "ipAddress": ip,
        "port": port,
        "macAddress": clean_mac,
        "vendor": vendor,
        "manufacturer": vendor,
        # Qurilma topilgan = tarmoqda javob bergan → ONLINE (parol alohida).
        "status": "ONLINE",
    }


def _extract_ip(text: str, fallback: str = "") -> str:
    for match in re.finditer(r"(\d{1,3}(?:\.\d{1,3}){3})", text):
        ip = match.group(1)
        if not ip.startswith("0.") and ip != "255.255.255.255":
            return ip
    return fallback


def _parse_probe_match(xml: str, fallback_ip: str) -> dict[str, Any]:
    xaddrs = re.search(r"XAddrs[^>]*>([^<]+)", xml, re.I)
    ip = fallback_ip
    if xaddrs:
        first = xaddrs.group(1).strip().split()[0]
        parsed = urlparse(first if "://" in first else f"{_H}{first}")
        if parsed.hostname:
            ip = parsed.hostname
        else:
            ip = _extract_ip(first, fallback_ip)
    else:
        ip = _extract_ip(xml, fallback_ip)

    scopes_match = re.search(r"<d:Scopes[^>]*>([^<]+)", xml, re.I) or re.search(
        r"Scopes[^>]*>([^<]+)", xml, re.I
    )
    scopes = scopes_match.group(1) if scopes_match else ""
    mac_match = re.search(r"([0-9a-f]{2}[:\-]){5}[0-9a-f]{2}", scopes + " " + xml, re.I)
    vendor = _detect_vendor(scopes + " " + xml)
    label = next(
        (unquote(s.split("/")[-1].replace("%20", " ")) for s in scopes.split() if "name/" in s.lower()),
        None,
    )
    return _camera_record(
        ip=ip,
        vendor=vendor,
        name=label,
        mac=mac_match.group(0) if mac_match else None,
    )


def onvif_discover(timeout_ms: int = 5000) -> list[dict[str, Any]]:
    found: dict[str, dict[str, Any]] = {}
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        sock.bind(("", 0))
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 4)
        try:
            mreq = struct.pack(
                "4s4s",
                socket.inet_aton(WS_DISCOVERY_ADDR),
                socket.inet_aton("0.0.0.0"),
            )
            sock.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, mreq)
        except OSError:
            pass
        sock.settimeout(0.35)
        probes = (PROBE_XML_NVT, PROBE_XML_DEVICE, PROBE_XML_ANY)
        for template in probes:
            payload = template.format(msg_id=uuid.uuid4()).encode("utf-8")
            for _ in range(2):
                try:
                    sock.sendto(payload, (WS_DISCOVERY_ADDR, WS_DISCOVERY_PORT))
                except OSError:
                    break
                time.sleep(0.08)

        deadline = time.time() + timeout_ms / 1000
        while time.time() < deadline:
            try:
                data, addr = sock.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                break
            text = data.decode("utf-8", errors="replace")
            if "ProbeMatch" not in text and "XAddrs" not in text:
                continue
            try:
                cam = _parse_probe_match(text, addr[0])
                key = cam["externalId"] or cam["ipAddress"]
                found[key] = cam
            except Exception:
                continue
    finally:
        sock.close()
    return list(found.values())


def ssdp_discover(timeout_ms: int = 5000) -> list[dict[str, Any]]:
    found: dict[str, dict[str, Any]] = {}
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        sock.bind(("", 0))
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 4)
        sock.settimeout(0.4)
        for st in SSDP_TARGETS:
            msg = SSDP_MSEARCH.format(st=st).encode("utf-8")
            for _ in range(2):
                try:
                    sock.sendto(msg, (WS_DISCOVERY_ADDR, SSDP_PORT))
                except OSError:
                    continue
                time.sleep(0.04)

        deadline = time.time() + timeout_ms / 1000
        while time.time() < deadline:
            try:
                data, addr = sock.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                break
            text = data.decode("utf-8", errors="replace")
            lower = text.lower()
            if "location:" not in lower and "usn:" not in lower:
                continue
            loc = re.search(r"(?im)^location:\s*(\S+)", text)
            usn = re.search(r"(?im)^usn:\s*(.+)$", text)
            server = re.search(r"(?im)^server:\s*(.+)$", text)
            hint = " ".join(part.group(1) for part in (loc, usn, server) if part)
            camera_hints = (
                "camera", "nvr", "dvr", "ipc", "onvif", "hikvision", "dahua",
                "axis", "uniview", "media", "video", "surveillance", "ipcam",
                "rtsp", "nvt", "network video", "tapo", "reolink", "imou",
                "bosch", "vivotek", "hanwha", "samsung",
            )
            looks_like_camera = any(x in (hint + " " + lower) for x in camera_hints)
            if not looks_like_camera and "urn:schemas-upnp-org:device" not in lower:
                if not (
                    check_port(addr[0], 554, 250)
                    or check_port(addr[0], 8554, 250)
                    or check_port(addr[0], 80, 250)
                ):
                    continue
            ip = addr[0]
            if loc:
                host = urlparse(loc.group(1)).hostname
                if host and re.match(r"^\d{1,3}(?:\.\d{1,3}){3}$", host):
                    ip = host
            vendor = _detect_vendor(hint + " " + text)
            if vendor == "ONVIF":
                vendor = "GENERIC"
            key = f"ssdp-{ip}"
            found[key] = _camera_record(ip=ip, vendor=vendor, name=f"{vendor} {ip}")
    finally:
        sock.close()
    return list(found.values())


def _subnet_from_ip(ip: str, mask: str) -> list[str]:
    ip_parts = [int(x) for x in ip.split(".")]
    mask_parts = [int(x) for x in mask.split(".")]
    base = [ip_parts[i] & mask_parts[i] for i in range(4)]
    host_bits = sum(bin(255 - m).count("1") for m in mask_parts)
    size = 254 if host_bits >= 8 else min(254, max(1, (1 << host_bits) - 2))
    size = min(size, 254)
    ips: list[str] = []
    for i in range(1, size + 1):
        last = base[3] + i
        if last > 254:
            break
        candidate = f"{base[0]}.{base[1]}.{base[2]}.{last}"
        if candidate != ip:
            ips.append(candidate)
    return ips


def _read_ipconfig() -> str:
    for enc in ("oem", "cp866", "cp1251", "utf-8"):
        try:
            return subprocess.check_output(["ipconfig"], encoding=enc, errors="replace")
        except Exception:
            continue
    return subprocess.check_output(["ipconfig"], errors="replace").decode("utf-8", errors="replace")


def _parse_ipconfig_subnets(text: str) -> list[str]:
    subnets: list[str] = []
    for block in re.split(r"\n\s*\n", text):
        lowered = block.lower()
        if "media disconnected" in lowered or "отключ" in lowered:
            continue
        ip = None
        mask = None
        for line in block.splitlines():
            if "IPv4" in line or "IP Address" in line:
                match = re.search(r"(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})", line)
                if match:
                    ip = match.group(1)
                continue
            if ip and not mask and ":" in line:
                match = re.search(r":\s*(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})", line)
                if not match:
                    continue
                candidate = match.group(1)
                if candidate == ip:
                    continue
                first_octet = int(candidate.split(".")[0])
                if first_octet >= 128:
                    mask = candidate
        if ip and mask and not ip.startswith("127."):
            subnets.extend(_subnet_from_ip(ip, mask))
    return subnets


def _prefix_to_mask(prefix: int) -> str:
    mask_parts = []
    bits = prefix
    for _ in range(4):
        if bits >= 8:
            mask_parts.append("255")
            bits -= 8
        elif bits > 0:
            mask_parts.append(str(256 - (1 << (8 - bits))))
            bits = 0
        else:
            mask_parts.append("0")
    return ".".join(mask_parts)


def _local_subnets_from_cidr_lines(lines: list[str]) -> list[str]:
    subnets: list[str] = []
    for line in lines:
        line = line.strip()
        if "/" not in line:
            continue
        ip, prefix_raw = line.split("/", 1)
        try:
            prefix = int(prefix_raw)
        except ValueError:
            continue
        if not (8 <= prefix <= 30):
            continue
        if ip.startswith("127.") or ip.startswith("169.254."):
            continue
        mask = _prefix_to_mask(prefix)
        subnets.extend(_subnet_from_ip(ip, mask))
    return subnets


def _local_subnets_powershell() -> list[str]:
    script = (
        "Get-NetIPAddress -AddressFamily IPv4 | "
        "Where-Object { $_.IPAddress -notlike '127.*' -and $_.PrefixLength -ge 8 -and $_.PrefixLength -le 30 } | "
        "ForEach-Object { \"$($_.IPAddress)/$($_.PrefixLength)\" }"
    )
    try:
        out = subprocess.check_output(
            ["powershell", "-NoProfile", "-Command", script],
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=8,
        )
    except Exception:
        return []
    return _local_subnets_from_cidr_lines(out.splitlines())


def _local_subnets_linux() -> list[str]:
    """Parse `ip -4 -o addr show` (Ubuntu/Debian agent PC)."""
    try:
        out = subprocess.check_output(
            ["ip", "-4", "-o", "addr", "show", "scope", "global"],
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=5,
        )
    except Exception:
        return []
    cidrs: list[str] = []
    for line in out.splitlines():
        # Faqat LAN: WireGuard (wg0, wg-agent, ...), docker, tunnel va virtual interfeyslar skanerlanmaydi
        # (aks holda 10.x VPN tarmog'i maxScanIps limitini yeb, haqiqiy kameralar topilmay qoladi).
        iface = line.split()[1] if len(line.split()) > 1 else ""
        if re.match(r"^(wg|docker|br-|veth|tun|tap|tailscale|zt|virbr|vmnet|utun)", iface, re.I):
            continue
        # 2: eth0    inet 192.168.1.10/24 brd ...
        match = re.search(r"\binet\s+(\d{1,3}(?:\.\d{1,3}){3}/\d{1,2})\b", line)
        if match:
            cidrs.append(match.group(1))
    return _local_subnets_from_cidr_lines(cidrs)


def local_subnets() -> list[str]:
    if sys.platform.startswith("linux"):
        subnets = _local_subnets_linux()
        if subnets:
            return subnets
    try:
        subnets = _parse_ipconfig_subnets(_read_ipconfig())
        if subnets:
            return subnets
    except Exception:
        pass
    subnets = _local_subnets_powershell()
    if subnets:
        return subnets
    return _local_subnets_linux()


def check_port(ip: str, port: int, timeout_ms: int = 450) -> bool:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(timeout_ms / 1000)
    try:
        sock.connect((ip, port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def _http_get(url: str, timeout: float = 1.4) -> tuple[int, str]:
    req = urllib.request.Request(url, method="GET", headers={"User-Agent": "SchoolHubCameraAgent/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="replace")
        return err.code, body
    except Exception:
        return 0, ""


def probe_hikvision(ip: str) -> dict[str, Any] | None:
    for path in ("/ISAPI/System/deviceInfo", "/SDK/webLanguage"):
        status, text = _http_get(f"{_H}{ip}{path}")
        if status == 0:
            continue
        if "hikvision" in text.lower() or status == 401 or "<deviceName>" in text:
            name_match = re.search(r"<deviceName>([^<]+)", text, re.I)
            return _camera_record(
                ip=ip,
                vendor="HIKVISION",
                name=name_match.group(1) if name_match else f"Hikvision {ip}",
            )
    return None


def probe_dahua(ip: str) -> dict[str, Any] | None:
    paths = (
        "/cgi-bin/magicBox.cgi?action=getDeviceType",
        "/cgi-bin/magicBox.cgi?action=getSystemInfo",
        "/cgi-bin/configManager.cgi?action=getConfig&name=General",
    )
    for path in paths:
        status, text = _http_get(f"{_H}{ip}{path}")
        if status == 0:
            continue
        lower = text.lower()
        if status in (200, 401) and (
            "dahua" in lower
            or "devicetype=" in lower
            or "serialnumber" in lower
            or "ipc-" in lower
            or "dh-" in lower
        ):
            type_match = re.search(r"type[=\s]+([^\r\n]+)", text, re.I)
            return _camera_record(
                ip=ip,
                vendor="DAHUA",
                name=(type_match.group(1).strip() if type_match else f"Dahua {ip}"),
            )
        if status == 401 and check_port(ip, 37777, 300):
            return _camera_record(ip=ip, vendor="DAHUA", name=f"Dahua {ip}")
    if check_port(ip, 37777, 350):
        return _camera_record(ip=ip, vendor="DAHUA", name=f"Dahua {ip}")
    return None


def probe_onvif_http(ip: str) -> dict[str, Any] | None:
    paths = (
        "/onvif/device_service",
        "/onvif/device",
        "/onvif/services",
        ":80/onvif/device_service",
    )
    for path in paths:
        url = f"{_H}{ip}{path}" if not path.startswith(":") else f"{_H}{ip}{path}"
        status, text = _http_get(url)
        if status in (200, 400, 401, 405) and (
            "onvif" in text.lower() or status in (401, 405) or "soap" in text.lower()
        ):
            return _camera_record(ip=ip, vendor=_detect_vendor(text) or "ONVIF", name=f"ONVIF {ip}")
    return None


def probe_generic_http(ip: str) -> dict[str, Any] | None:
    for port in (80, 8080, 8000, 88):
        if not check_port(ip, port, 300):
            continue
        status, text = _http_get(f"{_H}{ip}:{port}/" if port != 80 else f"{_H}{ip}/")
        if status == 0:
            continue
        vendor = _detect_vendor(text)
        if vendor != "ONVIF" or any(
            x in text.lower()
            for x in ("camera", "nvr", "dvr", "ipc", "video", "rtsp", "live view", "webcam")
        ):
            return _camera_record(
                ip=ip,
                vendor=vendor if vendor != "ONVIF" else "GENERIC",
                name=f"{vendor if vendor != 'ONVIF' else 'Kamera'} {ip}",
                port=554,
            )
    return None


def identify_camera(ip: str) -> dict[str, Any] | None:
    open_ports = [p for p in CAMERA_PORTS if check_port(ip, p)]
    if not open_ports:
        return None

    hik = probe_hikvision(ip)
    if hik:
        return hik
    dahua = probe_dahua(ip)
    if dahua:
        return dahua
    onvif = probe_onvif_http(ip)
    if onvif:
        return onvif
    http_cam = probe_generic_http(ip)
    if http_cam:
        return http_cam

    if 554 in open_ports or 8554 in open_ports:
        return _camera_record(ip=ip, vendor="GENERIC", name=f"Kamera {ip}", port=554 if 554 in open_ports else 8554)
    return None


def _merge(found: dict[str, dict[str, Any]], cam: dict[str, Any]) -> None:
    ip = cam.get("ipAddress") or ""
    key = cam.get("externalId") or f"ip-{ip}"
    existing = found.get(key) or next((v for v in found.values() if v.get("ipAddress") == ip), None)
    if not existing:
        found[key] = cam
        return
    if existing.get("vendor") in (None, "GENERIC", "ONVIF") and cam.get("vendor") not in (None, "GENERIC", "ONVIF"):
        existing["vendor"] = cam["vendor"]
        existing["manufacturer"] = cam.get("manufacturer") or cam["vendor"]
    if (not existing.get("name") or existing["name"].startswith("Kamera ") or existing["name"].startswith("ONVIF ")) and cam.get("name"):
        existing["name"] = cam["name"]
    if not existing.get("macAddress") and cam.get("macAddress"):
        existing["macAddress"] = cam["macAddress"]


MAX_EXTRA_SCAN_HOSTS = 1024


def expand_scan_targets(targets: Any) -> list[str]:
    """`extraScanIps` qiymatini IP ro'yxatiga aylantiradi.

    Qabul qiladi: "192.168.1.150" yoki "192.168.1.0/24" (tarmoq — barcha hostlar).
    Noto'g'ri yozuvlar e'tiborsiz qoldiriladi; jami MAX_EXTRA_SCAN_HOSTS dan oshmaydi.
    """
    if not targets:
        return []
    if isinstance(targets, str):
        targets = [targets]
    ips: list[str] = []
    for raw in targets:
        text = str(raw).strip()
        if not text:
            continue
        try:
            if "/" in text:
                net = ipaddress.ip_network(text, strict=False)
                if net.version != 4:
                    continue
                ips.extend(str(h) for h in net.hosts())
            else:
                addr = ipaddress.ip_address(text)
                if addr.version == 4:
                    ips.append(str(addr))
        except ValueError:
            print(f"extraScanIps: noto'g'ri qiymat e'tiborsiz qoldirildi: {text!r}")
            continue
    return list(dict.fromkeys(ips))[:MAX_EXTRA_SCAN_HOSTS]


def parse_scan_networks(targets: Any) -> list[ipaddress.IPv4Network]:
    """"192.168.1.5" yoki "192.168.110.0/24" yozuvlarini IPv4 tarmoqlarga aylantiradi."""
    if not targets:
        return []
    if isinstance(targets, str):
        targets = [targets]
    nets: list[ipaddress.IPv4Network] = []
    for raw in targets:
        text = str(raw).strip()
        if not text:
            continue
        try:
            net = ipaddress.ip_network(text, strict=False)
        except ValueError:
            print(f"excludeScanIps: noto'g'ri qiymat e'tiborsiz qoldirildi: {text!r}")
            continue
        if net.version == 4:
            nets.append(net)
    return nets


def scan_local_network(cfg: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    cfg = cfg or {}
    timeout = int(cfg.get("discoveryTimeoutMs", 8000))
    found: dict[str, dict[str, Any]] = {}

    for cam in onvif_discover(timeout):
        _merge(found, cam)
    for cam in ssdp_discover(max(timeout, 5000)):
        _merge(found, cam)

    if cfg.get("subnets"):
        unique_ips = list(dict.fromkeys(cfg["subnets"]))
    else:
        unique_ips = list(dict.fromkeys(local_subnets()))

    # Full /24 when possible — multi-vendor cameras often silent on SSDP/ONVIF.
    unique_ips = unique_ips[: int(cfg.get("maxScanIps", 254))]
    # Router ortidagi (boshqa tarmoqdagi) kameralar: maxScanIps cheklovidan tashqari qo'shiladi.
    extra_ips = expand_scan_targets(cfg.get("extraScanIps"))
    # excludeScanIps: shu IP/tarmoqlar skanerlanmaydi va serverga yuborilmaydi.
    # extraScanIps da aniq yozilgan IP har doim qoladi (masalan: tarmoqni chiqarib, bitta kamerani qoldirish).
    excluded_nets = parse_scan_networks(cfg.get("excludeScanIps"))
    keep_ips = set(extra_ips)

    def is_excluded(ip: str | None) -> bool:
        if not ip or ip in keep_ips or not excluded_nets:
            return False
        try:
            addr = ipaddress.ip_address(ip)
        except ValueError:
            return False
        return any(addr in net for net in excluded_nets)

    unique_ips = [ip for ip in dict.fromkeys(unique_ips + extra_ips) if not is_excluded(ip)]
    known_ips = {c.get("ipAddress") for c in found.values()}

    def scan_ip(ip: str) -> dict[str, Any] | None:
        # Still probe known SSDP/ONVIF IPs to refine vendor (Hik/Dahua/…).
        return identify_camera(ip)

    batch_size = int(cfg.get("scanBatchSize", 48))
    for i in range(0, len(unique_ips), batch_size):
        batch = unique_ips[i : i + batch_size]
        with ThreadPoolExecutor(max_workers=min(batch_size, 48)) as pool:
            futures = [pool.submit(scan_ip, ip) for ip in batch]
            for future in as_completed(futures):
                cam = future.result()
                if cam:
                    _merge(found, cam)
                    known_ips.add(cam.get("ipAddress"))

    # ONVIF/SSDP natijalari ham chiqarib tashlanadi.
    return [c for c in found.values() if not is_excluded(c.get("ipAddress"))]
