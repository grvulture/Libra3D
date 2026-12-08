import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import category_service
import pricing
import pricing as _pricing_mod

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





_BASE_CONTAINER_KEYS = ("base", "base_price", "basePrice", "primary", "main", "product", "core", "standard")
_REVERSE_CONTAINER_KEYS = ("reverse_side", "reverseSide", "reverse", "reverse_side_printing", "reverse_printing",
                          "flip_side", "flip", "back", "back_side", "second_side", "printing_reverse")
_DESIGN_CONTAINER_KEYS = ("design", "design_price", "designPrice", "maketa", "maketa_price", "maketaPrice",
                          "template", "artwork", "macro")
_CONTAINER_NAMES = ("pricing", "prices", "price_schedules", "priceSchedules", "schedules", "price_schedule_map")
_BASE_ALIASES = ("base_price", "basePrice", "price_schedule", "priceSchedule", "base_price_schedule",
                 "base_schedule", "basePriceSchedule")
_REVERSE_ALIASES = ("reverse_side_price", "reverseSidePrice", "reverse_price", "reversePrice",
                    "flip_side_price", "flipSidePrice", "back_price", "backPrice",
                    "reverse_side_price_schedule", "reversePriceSchedule")
_DESIGN_ALIASES = ("design_price", "designPrice", "maketa_price", "maketaPrice",
                   "design_price_schedule", "designPriceSchedule", "maketaPriceSchedule")


def _first_dict(data, keys):
    for key in keys:
        value = data.get(key)
        if isinstance(value, dict):
            return key, value
    return None, None


def _raw_from_container(container, candidate_keys):
    if not isinstance(container, dict):
        return None, False
    for key in candidate_keys:
        if key in container:
            return container.get(key), True
    return None, False


def _raw_from_aliases(data, alias_keys):
    for key in alias_keys:
        if key in data:
            return data.get(key), True
    return None, False


def _existing_pricing(existing):
    container = None
    for name in _CONTAINER_NAMES:
        if isinstance(existing.get(name), dict):
            container = existing.get(name)
            break
    pricing = {}
    if isinstance(container, dict):
        pricing = dict(container)
    # top-level aliases
    for field, aliases, container_keys in (
        ("base", _BASE_ALIASES, _BASE_CONTAINER_KEYS),
        ("reverse_side", _REVERSE_ALIASES, _REVERSE_CONTAINER_KEYS),
        ("design", _DESIGN_ALIASES, _DESIGN_CONTAINER_KEYS),
    ):
        if field not in pricing or pricing.get(field) is None:
            raw, found = _raw_from_aliases(existing, aliases)
            if found:
                pricing[field] = raw
            else:
                # maybe stored under container key already handled
                r2, f2 = _raw_from_container(pricing, container_keys)
                if f2:
                    pricing[field] = r2
    # base from legacy price
    if pricing.get("base") is None:
        price = existing.get("price")
        if isinstance(price, dict):
            pricing["base"] = price
        elif price is not None:
            pricing["base"] = price
    if pricing.get("base") is None:
        pricing["base"] = 0
    pricing.setdefault("reverse_side", None)
    pricing.setdefault("design", None)
    # normalize base
    try:
        pricing["base"] = _pricing_mod.normalize_price_schedule(pricing.get("base"), field="base price", required=True) if False else pricing_mod_normalize(pricing.get("base"), "base price", True)
    except Exception:
        pass
    return pricing


# avoid name collision; use pricing module
def pricing_mod_normalize(value, field, required):
    return _pricing_mod.normalize_price_schedule(value, field=field, required=required)


def _normalize_existing_pricing(existing):
    container = None
    for name in _CONTAINER_NAMES:
        if isinstance(existing.get(name), dict):
            container = existing.get(name)
            break
    pricing = {}
    if isinstance(container, dict):
        pricing = dict(container)
    for field, aliases, container_keys in (
        ("base", _BASE_ALIASES, _BASE_CONTAINER_KEYS),
        ("reverse_side", _REVERSE_ALIASES, _REVERSE_CONTAINER_KEYS),
        ("design", _DESIGN_ALIASES, _DESIGN_CONTAINER_KEYS),
    ):
        if field not in pricing or pricing.get(field) is None:
            raw, found = _raw_from_aliases(existing, aliases)
            if found:
                pricing[field] = raw
            else:
                r2, f2 = _raw_from_container(pricing, container_keys)
                if f2:
                    pricing[field] = r2
    if pricing.get("base") is None:
        price = existing.get("price")
        if isinstance(price, dict):
            pricing["base"] = price
        elif price is not None:
            pricing["base"] = price
    if pricing.get("base") is None:
        pricing["base"] = 0
    pricing.setdefault("reverse_side", None)
    pricing.setdefault("design", None)
    # normalize
    try:
        pricing["base"] = _pricing_mod.normalize_price_schedule(pricing.get("base"), field="base price", required=True)
    except Exception:
        try:
            pricing["base"] = _pricing_mod.normalize_price_schedule(0, field="base price", required=True)
        except Exception:
            pass
    if pricing.get("reverse_side") is not None:
        try:
            pricing["reverse_side"] = _pricing_mod.normalize_price_schedule(pricing.get("reverse_side"), field="reverse-side price", required=False)
        except Exception:
            pricing["reverse_side"] = None
    if pricing.get("design") is not None:
        try:
            pricing["design"] = _pricing_mod.normalize_price_schedule(pricing.get("design"), field="design price", required=False)
        except Exception:
            pricing["design"] = None
    return pricing



_QUOTE_KEYS = ("price_on_request", "quote_required", "price_upon_request", "quote", "request_price", "priceOnRequest", "quoteRequired", "upon_request")
_QUOTE_MODES = {"quote", "request", "upon_request", "price_on_request", "price_upon_request", "on_request"}


def _is_quote_requested(data, container):
    for key in _QUOTE_KEYS:
        if data.get(key) is True:
            return True
    if isinstance(container, dict):
        mode = container.get("mode", container.get("type", container.get("kind")))
        if isinstance(mode, str) and mode.strip().lower() in _QUOTE_MODES:
            return True
        if container.get("quote") is True or container.get("price_on_request") is True:
            return True
    for key in ("pricing_mode", "price_mode", "mode"):
        value = data.get(key)
        if isinstance(value, str) and value.strip().lower() in _QUOTE_MODES:
            return True
    return False

def _apply_pricing(data, existing, partial=False):
    # determine if any pricing-related input present
    relevant_keys = set(_CONTAINER_NAMES) | set(_BASE_ALIASES) | set(_REVERSE_ALIASES) | set(_DESIGN_ALIASES) | {"price"}
    present = [k for k in relevant_keys if k in data]
    # also container nested keys already counted via container
    if partial and not present:
        return
    pricing = _normalize_existing_pricing(existing) if partial else _normalize_existing_pricing({})
    # If creating and no existing, base default 0? We'll handle.
    if not partial:
        pricing = {"base": 0, "reverse_side": None, "design": None}
    # container
    container = None
    container_key = None
    for name in _CONTAINER_NAMES:
        if isinstance(data.get(name), dict):
            container = data.pop(name)
            container_key = name
            break

    quote_requested = _is_quote_requested(data, container)
    # pop top-level aliases from data as we consume
    # base
    base_raw = None
    base_found = False
    if quote_requested:
        base_found = True
        base_raw = None
    else:
        if container is not None:
            r, f = _raw_from_container(container, _BASE_CONTAINER_KEYS)
            if f:
                base_raw = r
                base_found = True
        r, f = _raw_from_aliases(data, _BASE_ALIASES)
        if f:
            base_raw = r
            base_found = True
            for k in _BASE_ALIASES:
                data.pop(k, None)
    # price
    if "price" in data:
        val = data.get("price")
        if val is None:
            if quote_requested:
                data.pop("price", None)
        elif isinstance(val, dict):
            base_raw = val
            base_found = True
            data.pop("price", None)
        elif isinstance(val, (int, float, str)) and not isinstance(val, bool):
            if not base_found:
                base_raw = val
                base_found = True
                data.pop("price", None)
    # reverse
    reverse_raw = None
    reverse_found = False
    if container is not None:
        r, f = _raw_from_container(container, _REVERSE_CONTAINER_KEYS)
        if f:
            reverse_raw = r
            reverse_found = True
    r, f = _raw_from_aliases(data, _REVERSE_ALIASES)
    if f:
        reverse_raw = r
        reverse_found = True
        for k in _REVERSE_ALIASES:
            data.pop(k, None)
    # design
    design_raw = None
    design_found = False
    if container is not None:
        r, f = _raw_from_container(container, _DESIGN_CONTAINER_KEYS)
        if f:
            design_raw = r
            design_found = True
    r, f = _raw_from_aliases(data, _DESIGN_ALIASES)
    if f:
        design_raw = r
        design_found = True
        for k in _DESIGN_ALIASES:
            data.pop(k, None)

    if partial:
        if not (base_found or reverse_found or design_found or container_key):
            # nothing pricing-related
            return
        if quote_requested:
            pricing["base"] = None
        elif base_found:
            if base_raw is None:
                try:
                    pricing["base"] = _pricing_mod.normalize_price_schedule(0, field="base price", required=True)
                except Exception:
                    pass
            else:
                try:
                    pricing["base"] = _pricing_mod.normalize_price_schedule(base_raw, field="base price", required=True)
                except Exception:
                    raise
        if reverse_found:
            if reverse_raw is None:
                pricing["reverse_side"] = None
            else:
                try:
                    pricing["reverse_side"] = _pricing_mod.normalize_price_schedule(reverse_raw, field="reverse-side price", required=False)
                except Exception:
                    raise
        if design_found:
            if design_raw is None:
                pricing["design"] = None
            else:
                try:
                    pricing["design"] = _pricing_mod.normalize_price_schedule(design_raw, field="design price", required=False)
                except Exception:
                    raise
    else:
        # create
        if quote_requested:
            pricing["base"] = None
        elif base_found and base_raw is not None:
            pricing["base"] = _pricing_mod.normalize_price_schedule(base_raw, field="base price", required=True)
        elif not base_found:
            pricing["base"] = _pricing_mod.normalize_price_schedule(0, field="base price", required=True)
        if reverse_found:
            pricing["reverse_side"] = _pricing_mod.normalize_price_schedule(reverse_raw, field="reverse-side price", required=False) if reverse_raw is not None else None
        else:
            pricing["reverse_side"] = None
        if design_found:
            pricing["design"] = _pricing_mod.normalize_price_schedule(design_raw, field="design price", required=False) if design_raw is not None else None
        else:
            pricing["design"] = None

    # ensure base
    if pricing.get("base") is None:
        pricing["base"] = _pricing_mod.normalize_price_schedule(0, field="base price", required=True)
    pricing.setdefault("reverse_side", None)
    pricing.setdefault("design", None)

    # legacy price number from base
    base_min = _pricing_mod.min_price(pricing.get("base")) if hasattr(pricing, "min_price") else None
    if base_min is None:
        try:
            base_min = _pricing_mod.min_price(pricing["base"])
        except Exception:
            base_min = 0
    if quote_requested or pricing.get("base") is None:
        data["price"] = None
    else:
        # pricing module function
        base_min = _pricing_mod.min_price(pricing["base"])
        data["price"] = base_min

    data["price_on_request"] = bool(quote_requested or pricing.get("base") is None)
    data["quote_required"] = bool(data["price_on_request"])
    data["price_upon_request"] = bool(data["price_on_request"])
    data["pricing_mode"] = "quote" if data["price_on_request"] else ("tiered" if (isinstance(pricing.get("base"), dict) and pricing["base"].get("mode") == "tiered") else "fixed")
    if data["price_on_request"]:
        pricing["base"] = None
        data["price"] = None
    # store canonical + aliases
    data["pricing"] = pricing
    data["prices"] = {k: (v if not isinstance(v, dict) else dict(v)) for k, v in pricing.items()}
    data["price_schedules"] = {k: (v if not isinstance(v, dict) else dict(v)) for k, v in pricing.items()}
    # top-level schedules
    data["base_price"] = dict(pricing["base"]) if isinstance(pricing["base"], dict) else pricing["base"]
    data["basePrice"] = data["base_price"]
    data["reverse_side_price"] = (dict(pricing["reverse_side"]) if isinstance(pricing["reverse_side"], dict) else pricing["reverse_side"])
    data["reverseSidePrice"] = data["reverse_side_price"]
    data["reverse_price"] = data["reverse_side_price"]
    data["reversePrice"] = data["reverse_side_price"]
    data["flip_side_price"] = data["reverse_side_price"]
    data["design_price"] = (dict(pricing["design"]) if isinstance(pricing["design"], dict) else pricing["design"])
    data["designPrice"] = data["design_price"]
    data["maketa_price"] = data["design_price"]
    data["maketaPrice"] = data["design_price"]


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
    _apply_pricing(data, {}, partial=False)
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
    existing = await db.products.find_one({"id": product_id}, {"_id": 0})
    if existing is None:
        raise ValueError("product not found")
    _apply_pricing(data, existing, partial=True)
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
