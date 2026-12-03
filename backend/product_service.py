import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import category_service

ALLOWED_CATEGORIES = category_service.LEGACY_CATEGORY_IDS

BEST_SELLER_MIN_SOLD_QUANTITY = int(os.environ.get("PRODUCT_BEST_SELLER_MIN_SOLD_QUANTITY", "10"))
NEW_PRODUCT_DAYS = int(os.environ.get("PRODUCT_NEW_DAYS", "30"))


async def validate_category(db, category: str) -> str:
    return await category_service.validate_category(db, category)


def _safe_regex(value: str) -> str:
    return re.escape(value[:100])


def slugify(value: str) -> str:
    return category_service.slugify(value)


def utcnow():
    return datetime.now(timezone.utc)


async def _unique_product_id(db, base: str) -> str:
    base = base or "product"
    candidate = base
    suffix = 2
    while await db.products.find_one({"id": candidate}, {"_id": 1}) is not None:
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


def _clean_materials(value: Any) -> List[str]:
    if value is None:
        return []
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    if isinstance(value, str):
        return [item.strip() for item in value.split(",") if item.strip()]
    return []




def _normalize_localized_text(value: Any, field: str, max_length: int, required: bool = False) -> Any:
    if value is None:
        if required:
            raise ValueError(f"{field} is required")
        return None
    if isinstance(value, str):
        text = value.strip()
        if not text:
            if required:
                raise ValueError(f"{field} is required")
            return None
        if len(text) > max_length:
            raise ValueError(f"{field} is too long")
        return {"en": text}
    if isinstance(value, dict):
        result = {}
        for lang in ("el", "en"):
            raw = value.get(lang)
            if isinstance(raw, str):
                text = raw.strip()
                if text:
                    if len(text) > max_length:
                        raise ValueError(f"{field} is too long")
                    result[lang] = text
        if not result:
            if required:
                raise ValueError(f"{field} is required")
            return None
        return result
    raise ValueError(f"{field} must be text or an object")


def localized_text(value: Any, preferred: str = "en") -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        if preferred in value and isinstance(value[preferred], str):
            return value[preferred]
        for lang in ("en", "el"):
            if isinstance(value.get(lang), str) and value[lang].strip():
                return value[lang]
        return ""
    if value is None:
        return ""
    return str(value)


async def sold_quantity_map(db) -> Dict[str, int]:
    result: Dict[str, int] = {}
    orders_collection = getattr(db, "orders", None)
    if orders_collection is None:
        return result
    try:
        cursor = orders_collection.find({"status": {"$ne": "cancelled"}}, {"_id": 0, "items": 1})
        orders = await cursor.to_list(100000)
    except Exception:
        return result
    for order in orders or []:
        for item in order.get("items") or []:
            pid = item.get("product_id")
            if not pid:
                continue
            try:
                qty = int(item.get("quantity") or 0)
            except (TypeError, ValueError):
                qty = 0
            result[pid] = result.get(pid, 0) + qty
    return result


def _parse_datetime(value: Any) -> Optional[datetime]:
    if value is None:
        return None
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    else:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _is_new(created_at: Any) -> bool:
    dt = _parse_datetime(created_at)
    if dt is None:
        return False
    return dt >= datetime.now(timezone.utc) - timedelta(days=NEW_PRODUCT_DAYS)


async def enrich_products(db, products: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    quantities = await sold_quantity_map(db)
    enriched = []
    for product in products or []:
        item = dict(product)
        pid = item.get("id")
        sold = quantities.get(pid, 0) if pid is not None else 0
        item["sold_quantity"] = sold
        if BEST_SELLER_MIN_SOLD_QUANTITY > 0:
            item["bestSeller"] = sold >= BEST_SELLER_MIN_SOLD_QUANTITY
        else:
            item["bestSeller"] = False
        item["new"] = _is_new(item.get("created_at"))
        if not isinstance(item.get("customizable"), bool):
            item["customizable"] = True
        enriched.append(item)
    return enriched


async def list_products(
    db,
    page: int = 1,
    page_size: int = 20,
    query: Optional[str] = None,
    category: Optional[str] = None,
    in_stock: Optional[bool] = None,
    material: Optional[str] = None,
):
    page = max(1, int(page))
    page_size = min(max(1, int(page_size)), 100)
    filters: Dict[str, Any] = {}
    if category:
        await validate_category(db, category)
        filters["category"] = category
    if in_stock is not None:
        filters["inStock"] = bool(in_stock)
    if material:
        filters["material"] = material
    if query:
        safe = _safe_regex(query)
        filters["$or"] = [
            {"id": {"$regex": safe, "$options": "i"}},
            {"name": {"$regex": safe, "$options": "i"}},
            {"name.el": {"$regex": safe, "$options": "i"}},
            {"name.en": {"$regex": safe, "$options": "i"}},
            {"description": {"$regex": safe, "$options": "i"}},
            {"description.el": {"$regex": safe, "$options": "i"}},
            {"description.en": {"$regex": safe, "$options": "i"}},
            {"material": {"$regex": safe, "$options": "i"}},
        ]
    total = await db.products.count_documents(filters)
    cursor = (
        db.products.find(filters, {"_id": 0})
        .sort("name", 1)
        .skip((page - 1) * page_size)
        .limit(page_size)
    )
    items = await cursor.to_list(page_size)
    items = await enrich_products(db, items)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


async def create_product(db, payload: Dict[str, Any]):
    data = dict(payload or {})
    for key in ("bestSeller", "new", "sold_quantity"):
        data.pop(key, None)
    data.pop("created_at", None)
    await validate_category(db, data["category"])
    if not data.get("id"):
        data["id"] = await _unique_product_id(db, slugify(str(data.get("name") or "")))
    else:
        data["id"] = str(data["id"]).strip()
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", data["id"]):
            raise ValueError("invalid product id")
    existing = await db.products.find_one({"id": data["id"]}, {"_id": 1})
    if existing is not None:
        raise ValueError("product id already exists")
    if "customizable" in data:
        if not isinstance(data["customizable"], bool):
            raise ValueError("customizable must be a boolean")
    else:
        data["customizable"] = True
    data["name"] = _normalize_localized_text(data.get("name"), "name", 200, required=True)
    data["description"] = _normalize_localized_text(data.get("description"), "description", 10000, required=False)
    if data["description"] is None:
        data["description"] = {}
    materials = _clean_materials(data.get("materials"))
    data["materials"] = materials
    if not data.get("material"):
        data["material"] = materials[0] if materials else ""
    if not isinstance(data.get("colors"), list):
        data["colors"] = _clean_materials(data.get("colors"))
    else:
        data["colors"] = [str(item).strip() for item in data["colors"] if str(item).strip()]
    if not isinstance(data.get("images"), list):
        data["images"] = []
    else:
        data["images"] = [str(item).strip() for item in data["images"] if str(item).strip()]
    data["created_at"] = utcnow()
    await db.products.insert_one(data)
    product = await db.products.find_one({"id": data["id"]}, {"_id": 0})
    enriched = await enrich_products(db, [product])
    return enriched[0]


async def update_product(db, product_id: str, updates: Dict[str, Any]):
    if not updates:
        product = await db.products.find_one({"id": product_id}, {"_id": 0})
        if product is None:
            raise ValueError("product not found")
        enriched = await enrich_products(db, [product])
        return enriched[0]
    data = dict(updates)
    for key in ("bestSeller", "new", "sold_quantity", "created_at", "id"):
        data.pop(key, None)
    if "name" in data:
        data["name"] = _normalize_localized_text(data.get("name"), "name", 200, required=True)
    if "description" in data:
        normalized_description = _normalize_localized_text(data.get("description"), "description", 10000, required=False)
        data["description"] = normalized_description if normalized_description is not None else {}
    if "category" in data and data["category"] is not None:
        await validate_category(db, data["category"])
    if "customizable" in data:
        if not isinstance(data["customizable"], bool):
            raise ValueError("customizable must be a boolean")
    result = await db.products.find_one({"id": product_id}, {"_id": 1})
    if result is None:
        raise ValueError("product not found")
    if "materials" in data:
        materials = _clean_materials(data.get("materials"))
        data["materials"] = materials
        if "material" not in data:
            data["material"] = materials[0] if materials else ""
    if "colors" in data and data["colors"] is not None:
        if not isinstance(data["colors"], list):
            data["colors"] = _clean_materials(data["colors"])
        else:
            data["colors"] = [str(item).strip() for item in data["colors"] if str(item).strip()]
    if "images" in data and data["images"] is not None:
        if not isinstance(data["images"], list):
            data["images"] = []
        else:
            data["images"] = [str(item).strip() for item in data["images"] if str(item).strip()]
    if data:
        await db.products.update_one({"id": product_id}, {"$set": data})
    product = await db.products.find_one({"id": product_id}, {"_id": 0})
    enriched = await enrich_products(db, [product])
    return enriched[0]


async def get_product(db, product_id: str):
    product = await db.products.find_one({"id": product_id}, {"_id": 0})
    if product is None:
        return None
    enriched = await enrich_products(db, [product])
    return enriched[0]


async def delete_product(db, product_id: str):
    product = await db.products.find_one({"id": product_id}, {"_id": 1})
    if product is None:
        raise ValueError("product not found")
    await db.products.delete_one({"id": product_id})
    return True
