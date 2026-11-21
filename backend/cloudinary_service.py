import base64
import hashlib
import hmac
import os
import time
import uuid
from typing import Dict, Tuple

import requests

ALLOWED_FOLDERS = "libra3d/categories"
MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_CONTENT_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
}


def is_configured() -> bool:
    return all(
        os.environ.get(name, "").strip()
        for name in ("CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET")
    )


def _config():
    return {
        "cloud_name": os.environ["CLOUDINARY_CLOUD_NAME"].strip(),
        "api_key": os.environ["CLOUDINARY_API_KEY"].strip(),
        "api_secret": os.environ["CLOUDINARY_API_SECRET"].strip(),
        "folder": os.environ.get("CLOUDINARY_UPLOAD_FOLDER", ALLOWED_FOLDERS).strip() or ALLOWED_FOLDERS,
    }


def validate_image_bytes(data: bytes, content_type: str) -> str:
    if not data:
        raise ValueError("empty file")
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError("image is too large")
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise ValueError("unsupported image type")
    # Validate actual image content via magic bytes.
    if data.startswith(b"\xff\xd8\xff"):
        detected = "image/jpeg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        detected = "image/png"
    elif data.startswith(b"GIF87a") or data.startswith(b"GIF89a"):
        detected = "image/gif"
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        detected = "image/webp"
    else:
        raise ValueError("file is not a valid image")
    if detected != content_type:
        raise ValueError("image content does not match declared type")
    return detected


def _sign(params: Dict[str, str], api_secret: str) -> str:
    payload = "&".join(f"{key}={params[key]}" for key in sorted(params))
    return hashlib.sha1((payload + api_secret).encode("utf-8")).hexdigest()


def upload_image(data: bytes, content_type: str) -> Tuple[str, str]:
    if not is_configured():
        raise RuntimeError("cloudinary not configured")
    validate_image_bytes(data, content_type)
    config = _config()
    folder = config["folder"]
    if not folder.startswith("libra3d/"):
        folder = ALLOWED_FOLDERS
    public_id = f"{folder}/{uuid.uuid4().hex}"
    timestamp = str(int(time.time()))
    params = {
        "folder": folder,
        "public_id": public_id,
        "timestamp": timestamp,
    }
    signature = _sign(params, config["api_secret"])
    files = {"file": ("image", data, content_type)}
    form = {
        "api_key": config["api_key"],
        "timestamp": timestamp,
        "signature": signature,
        "folder": folder,
        "public_id": public_id,
    }
    url = f"https://api.cloudinary.com/v1_1/{config['cloud_name']}/image/upload"
    try:
        response = requests.post(url, data=form, files=files, timeout=30)
    except requests.RequestException as exc:
        raise RuntimeError("cloudinary request failed") from exc
    if response.status_code >= 400:
        raise RuntimeError("cloudinary upload failed")
    try:
        payload = response.json()
    except ValueError as exc:
        raise RuntimeError("invalid cloudinary response") from exc
    secure_url = payload.get("secure_url")
    returned_public_id = payload.get("public_id")
    if not secure_url or not returned_public_id:
        raise RuntimeError("invalid cloudinary response")
    if not secure_url.startswith("https://res.cloudinary.com/"):
        raise RuntimeError("invalid cloudinary url")
    return secure_url, returned_public_id


def delete_asset(public_id: str) -> None:
    if not is_configured() or not public_id:
        return
    if not public_id.startswith("libra3d/"):
        return
    config = _config()
    timestamp = str(int(time.time()))
    params = {"public_id": public_id, "timestamp": timestamp}
    signature = _sign(params, config["api_secret"])
    url = f"https://api.cloudinary.com/v1_1/{config['cloud_name']}/image/destroy"
    try:
        requests.post(
            url,
            data={
                "public_id": public_id,
                "timestamp": timestamp,
                "api_key": config["api_key"],
                "signature": signature,
            },
            timeout=15,
        )
    except requests.RequestException:
        pass