import base64
import hashlib
import hmac
import os
import time
import uuid
from typing import Dict, Optional, Tuple

import requests

ALLOWED_FOLDERS = "libra3d/categories"
MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_CONTENT_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
}
ALLOWED_FORMATS = {"jpg", "jpeg", "png", "webp", "gif"}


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


def _folder(folder: Optional[str] = None) -> str:
    if folder:
        candidate = folder.strip()
    else:
        candidate = _config()["folder"]
    if not candidate.startswith("libra3d/"):
        candidate = ALLOWED_FOLDERS
    return candidate


def create_upload_signature(folder: Optional[str] = None) -> Dict[str, object]:
    if not is_configured():
        raise RuntimeError("cloudinary not configured")
    config = _config()
    folder = _folder(folder)
    public_id = f"{folder}/{uuid.uuid4().hex}"
    timestamp = str(int(time.time()))
    params = {
        "folder": folder,
        "public_id": public_id,
        "timestamp": timestamp,
    }
    signature = _sign(params, config["api_secret"])
    return {
        "cloud_name": config["cloud_name"],
        "api_key": config["api_key"],
        "timestamp": timestamp,
        "signature": signature,
        "folder": folder,
        "public_id": public_id,
        "upload_url": f"https://api.cloudinary.com/v1_1/{config['cloud_name']}/image/upload",
        "max_bytes": MAX_IMAGE_BYTES,
    }


def upload_image(data: bytes, content_type: str, folder: Optional[str] = None) -> Tuple[str, str]:
    if not is_configured():
        raise RuntimeError("cloudinary not configured")
    validate_image_bytes(data, content_type)
    config = _config()
    folder = _folder(folder)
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


def verify_image(public_id: str, secure_url: str, folder: Optional[str] = None) -> Tuple[str, str]:
    if not is_configured():
        raise RuntimeError("cloudinary not configured")
    if not public_id or not secure_url:
        raise ValueError("missing image verification data")
    folder = _folder(folder)
    if not public_id.startswith(f"{folder}/"):
        raise ValueError("image is outside the permitted folder")
    config = _config()
    url = f"https://api.cloudinary.com/v1_1/{config['cloud_name']}/resources/image/upload/{public_id}"
    try:
        response = requests.get(url, auth=(config["api_key"], config["api_secret"]), timeout=15)
    except requests.RequestException as exc:
        raise RuntimeError("cloudinary request failed") from exc
    if response.status_code >= 400:
        raise RuntimeError("cloudinary verification failed")
    try:
        payload = response.json()
    except ValueError as exc:
        raise RuntimeError("invalid cloudinary response") from exc
    if payload.get("resource_type") != "image":
        raise ValueError("uploaded asset is not an image")
    if payload.get("public_id") != public_id:
        raise ValueError("cloudinary public id mismatch")
    if payload.get("secure_url") != secure_url:
        raise ValueError("cloudinary secure url mismatch")
    returned_url = payload.get("secure_url")
    if not isinstance(returned_url, str) or not returned_url.startswith("https://res.cloudinary.com/"):
        raise ValueError("invalid cloudinary url")
    image_format = str(payload.get("format") or "").lower()
    if image_format not in ALLOWED_FORMATS:
        raise ValueError("unsupported image format")
    if int(payload.get("bytes") or 0) > MAX_IMAGE_BYTES or int(payload.get("bytes") or 0) <= 0:
        raise ValueError("image size is invalid")
    return returned_url, public_id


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