import re
from typing import Any, Dict, List, Optional

import cloudinary_service

LEGACY_CATEGORY_IDS = {
    "home-decor",
    "desk-accessories",
    "miniatures",
    "replacement-parts",
    "tools-gadgets",
    "gifts",
    "custom-prints",
}


def _clean_text(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("text is required")
    value = value.strip()
    if not value:
        raise ValueError("text is required")
    if len(value) > 200:
        raise ValueError("text is too long")
    return value


def normalize_bilingual(value: Any, field: str) -> Dict[str, str]:
    if not isinstance(value, dict):
        raise ValueError(f"{field} must be an object")
    result = {}
    for lang in ("el", "en"):
        if lang in value and value[lang] is not None:
            result[lang] = _clean_text(value[lang])
    if not result:
        raise ValueError(f"{field} requires at least one language")
    # Require both languages for admin-created categories; seed may provide both.
    for lang in ("el", "en"):
        if lang not in result:
            raise ValueError(f"{field} requires both el and en")
    return {"el": result["el"], "en": result["en"]}


def slugify(value: str) -> str:
    value = value.strip().lower()
    value = re.sub(r"[^a-z0-9]+", "-", value)
    value = value.strip("-")
    if not value:
        raise ValueError("could not generate category id")
    if len(value) > 80:
        value = value[:80].rstrip("-")
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", value):
        raise ValueError("invalid category id")
    return value


def validate_category_id(category_id: str) -> str:
    if not isinstance(category_id, str) or not category_id:
        raise ValueError("invalid category")
    if len(category_id) > 80:
        raise ValueError("invalid category")
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", category_id):
        raise ValueError("invalid category")
    return category_id


async def _has_categories(db) -> bool:
    try:
        return await db.categories.count_documents({}) > 0
    except Exception:
        return False


async def validate_category(db, category: str) -> str:
    category = validate_category_id(category)
    if await _has_categories(db):
        doc = await db.categories.find_one({"id": category}, {"_id": 1})
        if doc is None:
            raise ValueError("invalid category")
        return category
    if category not in LEGACY_CATEGORY_IDS:
        raise ValueError("invalid category")
    return category


async def list_categories(db) -> List[Dict[str, Any]]:
    cursor = db.categories.find({}, {"_id": 0}).sort("id", 1)
    items = await cursor.to_list(1000)
    # If the collection has not been migrated yet, expose the legacy ids with
    # minimal bilingual placeholders so existing products/filters keep working.
    if not items:
        items = [
            {"id": category_id, "name": {"el": category_id, "en": category_id},
             "blurb": {"el": "", "en": ""}, "image": "", "image_public_id": ""}
            for category_id in sorted(LEGACY_CATEGORY_IDS)
        ]
    return items


async def get_category(db, category_id: str) -> Optional[Dict[str, Any]]:
    category_id = validate_category_id(category_id)
    doc = await db.categories.find_one({"id": category_id}, {"_id": 0})
    if doc is None and category_id in LEGACY_CATEGORY_IDS:
        doc = {"id": category_id, "name": {"el": category_id, "en": category_id},
               "blurb": {"el": "", "en": ""}, "image": "", "image_public_id": ""}
    return doc


async def create_category(db, payload: Dict[str, Any]) -> Dict[str, Any]:
    data = dict(payload)
    name = normalize_bilingual(data.get("name"), "name")
    blurb = normalize_bilingual(data.get("blurb"), "blurb")
    if data.get("id"):
        category_id = validate_category_id(data["id"])
    else:
        category_id = slugify(name.get("en") or name.get("el") or "")
    existing = await db.categories.find_one({"id": category_id}, {"_id": 1})
    if existing is not None:
        raise ValueError("category id already exists")
    image = data.get("image", "")
    if image is not None:
        image = str(image).strip()
    else:
        image = ""
    if len(image) > 2000:
        raise ValueError("image url is too long")
    image_public_id = str(data.get("image_public_id") or "").strip()
    if len(image_public_id) > 300:
        raise ValueError("image public id is too long")
    if image_public_id:
        try:
            image, image_public_id = cloudinary_service.verify_image(image_public_id, image)
        except (ValueError, RuntimeError) as exc:
            raise ValueError("invalid image upload")
    doc = {
        "id": category_id,
        "name": name,
        "blurb": blurb,
        "image": image,
        "image_public_id": image_public_id,
    }
    await db.categories.insert_one(doc)
    return await db.categories.find_one({"id": category_id}, {"_id": 0})


async def update_category(db, category_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
    category_id = validate_category_id(category_id)
    existing = await db.categories.find_one({"id": category_id}, {"_id": 0})
    if existing is None:
        raise ValueError("category not found")
    data: Dict[str, Any] = {}
    old_public_id = existing.get("image_public_id") or ""
    if "name" in updates and updates["name"] is not None:
        data["name"] = normalize_bilingual(updates["name"], "name")
    if "blurb" in updates and updates["blurb"] is not None:
        data["blurb"] = normalize_bilingual(updates["blurb"], "blurb")
    if "image" in updates and updates["image"] is not None:
        image = str(updates["image"]).strip()
        if len(image) > 2000:
            raise ValueError("image url is too long")
        data["image"] = image
    if "image" in updates and updates["image"] is not None and "image_public_id" not in updates:
        data["image_public_id"] = ""
    if "image_public_id" in updates and updates["image_public_id"] is not None:
        new_public_id = str(updates["image_public_id"]).strip()
        if len(new_public_id) > 300:
            raise ValueError("image public id is too long")
        if new_public_id:
            image_value = data.get("image", updates.get("image", existing.get("image", "")))
            if image_value is None:
                image_value = existing.get("image", "")
            try:
                verified_url, verified_public_id = cloudinary_service.verify_image(new_public_id, str(image_value).strip())
            except (ValueError, RuntimeError):
                raise ValueError("invalid image upload")
            data["image"] = verified_url
            data["image_public_id"] = verified_public_id
        else:
            data["image_public_id"] = ""
        if old_public_id and old_public_id != data.get("image_public_id", "") and data.get("image_public_id", ""):
            cloudinary_service.delete_asset(old_public_id)
    if data:
        await db.categories.update_one({"id": category_id}, {"$set": data})
    return await db.categories.find_one({"id": category_id}, {"_id": 0})


async def delete_category(db, category_id: str) -> bool:
    category_id = validate_category_id(category_id)
    existing = await db.categories.find_one({"id": category_id}, {"_id": 0})
    if existing is None:
        raise ValueError("category not found")
    in_use = await db.products.count_documents({"category": category_id})
    if in_use:
        raise ValueError("category is in use")
    old_public_id = existing.get("image_public_id") or ""
    await db.categories.delete_one({"id": category_id})
    if old_public_id:
        cloudinary_service.delete_asset(old_public_id)
    return True
