from __future__ import annotations

import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any


def app_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


def config_path() -> Path:
    override = os.environ.get("CAMERA_AGENT_CONFIG")
    if override:
        return Path(override)
    return app_dir() / "config.json"


def example_config_path() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        bundled = Path(sys._MEIPASS) / "config.example.json"
        if bundled.exists():
            return bundled
    local = app_dir() / "config.example.json"
    if local.exists():
        return local
    return Path(__file__).resolve().parent.parent / "config.example.json"


def load_config() -> dict[str, Any]:
    path = config_path()
    if not path.exists():
        example = example_config_path()
        if example.exists():
            shutil.copy(example, path)
            print(f"config.json yaratildi: {path}")
        else:
            bundled = Path(__file__).resolve().parent / "config.example.json"
            if bundled.exists():
                shutil.copy(bundled, path)
                print(f"config.json yaratildi: {path}")

    if not path.exists():
        print(f"Config topilmadi: {path}")
        sys.exit(1)

    with path.open(encoding="utf-8") as f:
        return json.load(f)
