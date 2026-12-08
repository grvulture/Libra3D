import uuid
from datetime import datetime, timezone
from pymongo.errors import DuplicateKeyError
from typing import Any, Dict, List, Optional

import auth
import product_service
import pricing
import ticket_service
from order_schemas import OrderCreate, OrderItemInput

VALID_ORDER_STATUSES = {"pending", "processing", "shipped", "delivered", "cancelled"}
ALLOWED_STATUS_TRANSITIONS = {
    "pending": {"processing", "cancelled"},
    "processing": {"shipped", "cancelled"},
    "shipped": {"delivered"},
    "delivered": set(),
    "cancelled": set(),
}
SHIPPING_THRESHOLD = 75.0
SHIPPING_COST = 8.5
CURRENCY = "EUR"


def utcnow():
    return datetime.now(timezone.utc)


def new_id():
    return str(uuid.uuid4())


def money(value):
    return round(float(value), 2)


def shipping_for_subtotal(subtotal):
    return 0.0 if subtotal >= SHIPPING_THRESHOLD else SHIPPING_COST


def _product_pricing(product):
    for key in ("pricing", "prices", "price_schedules"):
        value = product.get(key)
        if isinstance(value, dict):
            return value
    if isinstance(product.get("base_price"), dict):
        return {
            "base": product.get("base_price"),
            "reverse_side": product.get("reverse_side_price"),
            "design": product.get("design_price"),
        }
    return None


def _product_base_schedule(product):
    container = _product_pricing(product)
    if isinstance(container, dict) and "base" in container:
        return container.get("base")
    return container



_ADDON_ALIASES = {
    "design": {"design", "design_service", "maketa", "design_price", "maketa_service"},
    "reverse_side": {"reverse_side", "reverse", "reverse_side_printing", "flip_side", "flip", "back", "back_side", "reverse_printing"},
}


def _extra(item):
    return getattr(item, "__pydantic_extra__", None) or {}


def _selected_addons(item):
    selected = set()
    # explicit boolean fields
    for field in ("design_service", "design", "maketa", "design_price"):
        if getattr(item, field, None) is True:
            selected.add("design")
    for field in ("reverse_side_printing", "reverse", "reverse_side", "flip_side_printing", "flip", "back", "back_side"):
        if getattr(item, field, None) is True:
            selected.add("reverse_side")
    # extra booleans
    extra = _extra(item)
    for key, value in extra.items():
        if value is True:
            for addon, aliases in _ADDON_ALIASES.items():
                if key in aliases or key.lower() in aliases:
                    selected.add(addon)
    # list fields
    for field in ("addons", "selected_addons", "addon_list", "selectedAddons"):
        value = getattr(item, field, None)
        if value is None:
            value = extra.get(field)
        if isinstance(value, (list, tuple, set)):
            for entry in value:
                if isinstance(entry, str):
                    token = entry.strip().lower().replace("-", "_").replace(" ", "_")
                    for addon, aliases in _ADDON_ALIASES.items():
                        if token in aliases or token == addon:
                            selected.add(addon)
    # options dict
    options = getattr(item, "options", None)
    if options is None:
        options = extra.get("options")
    if isinstance(options, dict):
        for key, value in options.items():
            if value is True or value == 1 or str(value).lower() in {"true", "yes", "1"}:
                token = str(key).strip().lower().replace("-", "_").replace(" ", "_")
                for addon, aliases in _ADDON_ALIASES.items():
                    if token in aliases or token == addon:
                        selected.add(addon)
    return selected


def _product_addon_schedule(product, addon):
    pricing = _product_pricing(product)
    if isinstance(pricing, dict):
        if addon == "design":
            return pricing.get("design")
        if addon == "reverse_side":
            return pricing.get("reverse_side")
    # aliases
    if addon == "design":
        for key in ("design_price", "designPrice", "maketa_price", "maketaPrice"):
            if isinstance(product.get(key), dict):
                return product.get(key)
    if addon == "reverse_side":
        for key in ("reverse_side_price", "reverseSidePrice", "reverse_price", "reversePrice", "flip_side_price", "flipSidePrice"):
            if isinstance(product.get(key), dict):
                return product.get(key)
    return None


def _nfc_selected(item):
    if getattr(item, "nfc", None) is True:
        return True
    extra = getattr(item, "__pydantic_extra__", None) or {}
    if extra.get("nfc") is True:
        return True
    options = getattr(item, "options", None)
    if options is None:
        options = extra.get("options")
    if isinstance(options, dict):
        value = options.get("nfc")
        if value is True or value == 1 or str(value).lower() in {"true", "yes", "1"}:
            return True
    addons = getattr(item, "addons", None)
    if addons is None:
        addons = extra.get("addons")
    if isinstance(addons, (list, tuple, set)):
        for entry in addons:
            if isinstance(entry, str) and entry.strip().lower() in {"nfc", "nfc_enabled"}:
                return True
    selected = getattr(item, "selected_addons", None)
    if selected is None:
        selected = extra.get("selected_addons")
    if isinstance(selected, (list, tuple, set)):
        for entry in selected:
            if isinstance(entry, str) and entry.strip().lower() in {"nfc", "nfc_enabled"}:
                return True
    return False


def _product_nfc_available(product):
    if isinstance(product.get("nfc"), dict):
        return bool(product["nfc"].get("available", product["nfc"].get("enabled", False)))
    if "nfcAvailable" in product:
        return bool(product.get("nfcAvailable"))
    if "nfc_available" in product:
        return bool(product.get("nfc_available"))
    return False


def _product_nfc_price(product):
    if isinstance(product.get("nfc"), dict):
        value = product["nfc"].get("price", product["nfc"].get("unit_price"))
        if value is not None:
            return float(value)
    for key in ("nfcPrice", "nfc_price", "nfcUnitPrice"):
        if product.get(key) is not None:
            return float(product.get(key))
    return 0.5

async def _canonical_items(db, items: List[OrderItemInput]):
    if not items:
        raise ValueError("cart is empty")
    result = []
    subtotal = 0.0
    for item in items:
        product = await db.products.find_one({"id": item.product_id}, {"_id": 0})
        if not product:
            raise ValueError(f"product not found: {item.product_id}")
        if not product.get("inStock", True):
            raise ValueError(f"product unavailable: {item.product_id}")
        color = item.color
        if color is None and product.get("colors"):
            color = product["colors"][0]
        if color is not None and product.get("colors") and color not in product["colors"]:
            raise ValueError(f"invalid color for product: {item.product_id}")
        selected = _selected_addons(item)
        base_schedule = _product_base_schedule(product)
        base_unit, base_tier, base_mode = pricing.resolve_unit_price(
            base_schedule, item.quantity, product.get("price")
        )
        base_unit = float(base_unit)

        addon_units = {}
        addon_tiers = {}
        addon_modes = {}
        for addon in ("design", "reverse_side"):
            if addon in selected:
                addon_schedule = _product_addon_schedule(product, addon)
                if not addon_schedule:
                    raise ValueError(f"addon not available for product: {item.product_id}")
                addon_unit, addon_tier, addon_mode = pricing.resolve_unit_price(
                    addon_schedule, item.quantity, None
                )
                addon_units[addon] = float(addon_unit)
                addon_tiers[addon] = addon_tier
                addon_modes[addon] = addon_mode
            else:
                addon_units[addon] = 0.0
                addon_tiers[addon] = None
                addon_modes[addon] = None

        nfc_enabled = _nfc_selected(item)
        if nfc_enabled and not _product_nfc_available(product):
            raise ValueError(f"nfc not available for product: {item.product_id}")
        nfc_unit = _product_nfc_price(product) if nfc_enabled else 0.0
        nfc_total = money(nfc_unit * item.quantity) if nfc_enabled else 0.0
        design_fee = money(addon_units["design"]) if "design" in selected else 0.0

        total_unit = base_unit + (addon_units["reverse_side"] if "reverse_side" in selected else 0.0) + (nfc_unit if nfc_enabled else 0.0)
        line_total = money(total_unit * item.quantity)
        subtotal = money(subtotal + line_total + design_fee)
        result.append(
            {
                "product_id": product["id"],
                "product_name": product_service.localized_text(product.get("name"), "en"),
                "material": product.get("material"),
                "color": color,
                "quantity": item.quantity,
                "unit_price": total_unit,
                "base_unit_price": base_unit,
                "addon_unit_prices": {k: addon_units[k] for k in ("design", "reverse_side") if k in selected},
                "selected_addons": sorted(selected),
                "nfc": nfc_enabled,
                "nfc_unit_price": nfc_unit if nfc_enabled else 0.0,
                "nfc_total": nfc_total,
                "design_fee": design_fee,
                "line_total": line_total,
                "price_mode": base_mode,
                "applied_tier": base_tier,
                "pricing_snapshot": {
                    "base": {
                        "mode": base_mode,
                        "unit_price": base_unit,
                        "tier": base_tier,
                    },
                    "addons": {
                        addon: {
                            "mode": addon_modes[addon],
                            "unit_price": addon_units[addon],
                            "tier": addon_tiers[addon],
                        }
                        for addon in selected
                    },
                    "selected_addons": sorted(selected),
                    "nfc": {
                        "enabled": nfc_enabled,
                        "unit_price": nfc_unit if nfc_enabled else 0.0,
                        "total": nfc_total,
                    },
                    "design_fee": design_fee,
                },
            }
        )
    shipping = shipping_for_subtotal(subtotal)
    total = money(subtotal + shipping)
    return result, subtotal, shipping, total


async def create_order(db, payload: OrderCreate, source="storefront", created_by=None, ip=None):
    if ip is not None:
        await ticket_service.check_rate_limit(db, f"order-ip:{ip}", 10, 3600)
        await ticket_service.check_rate_limit(db, f"order-email:{payload.email}", 5, 3600)

    if payload.client_order_id:
        existing = await db.orders.find_one({"client_order_id": payload.client_order_id}, {"_id": 0})
        if existing:
            return existing

    items, subtotal, shipping, total = await _canonical_items(db, payload.items)
    now = utcnow()
    order = {
        "id": new_id(),
        "client_order_id": payload.client_order_id if payload.client_order_id else None,
        "created_at": now,
        "updated_at": now,
        "status": "pending",
        "payment_status": "not_integrated",
        "payment_provider": None,
        "source": source,
        "created_by": created_by,
        "currency": CURRENCY,
        "email": auth.normalize_email(payload.email),
        "first_name": payload.first_name.strip(),
        "last_name": payload.last_name.strip(),
        "shipping_address": payload.shipping_address.strip(),
        "city": payload.city.strip(),
        "postal_code": payload.postal_code.strip(),
        "country": payload.country.strip(),
        "notes": payload.notes,
        "items": items,
        "subtotal": subtotal,
        "shipping": shipping,
        "total": total,
        "status_history": [
            {"status": "pending", "changed_at": now, "changed_by": created_by, "note": "Order created"}
        ],
        "history": [
            {"event": "created", "changed_at": now, "changed_by": created_by, "details": {"source": source}}
        ],
    }
    if not payload.client_order_id:
        order.pop("client_order_id", None)
    try:
        await db.orders.insert_one(order)
    except DuplicateKeyError:
        if payload.client_order_id:
            existing = await db.orders.find_one({"client_order_id": payload.client_order_id}, {"_id": 0})
            if existing:
                return existing
        raise
    return await db.orders.find_one({"id": order["id"]}, {"_id": 0})


async def list_orders(db, page=1, page_size=20, status=None, query=None):
    page = max(1, int(page))
    page_size = min(max(1, int(page_size)), 50)
    filters = {}
    if status in VALID_ORDER_STATUSES:
        filters["status"] = status
    if query:
        import re

        safe = re.escape(str(query))[:100]
        filters["$or"] = [
            {"id": {"$regex": safe, "$options": "i"}},
            {"email": {"$regex": safe, "$options": "i"}},
            {"first_name": {"$regex": safe, "$options": "i"}},
            {"last_name": {"$regex": safe, "$options": "i"}},
        ]
    total = await db.orders.count_documents(filters)
    cursor = db.orders.find(filters, {"_id": 0}).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size)
    items = await cursor.to_list(page_size)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


async def get_order(db, order_id):
    return await db.orders.find_one({"id": order_id}, {"_id": 0})


async def update_order(db, order_id, updates, user=None):
    order = await get_order(db, order_id)
    if not order:
        return None
    now = utcnow()
    update_doc = {"updated_at": now}
    history = []

    if "status" in updates and updates["status"] is not None:
        status = updates["status"]
        if status not in VALID_ORDER_STATUSES:
            raise ValueError("invalid status")
        if status != order["status"] and status not in ALLOWED_STATUS_TRANSITIONS.get(order["status"], set()):
            raise ValueError("invalid status transition")
        if status != order["status"]:
            update_doc["status"] = status
            update_doc["status_history"] = order.get("status_history", []) + [
                {"status": status, "changed_at": now, "changed_by": user["id"] if user else None, "note": updates.get("status_note")}
            ]
            history.append({"event": "status_changed", "changed_at": now, "changed_by": user["id"] if user else None, "details": {"from": order["status"], "to": status}})

    for field in ("notes", "first_name", "last_name", "shipping_address", "city", "postal_code", "country"):
        if field in updates and updates[field] is not None:
            update_doc[field] = updates[field]

    if updates.get("items") is not None:
        items, subtotal, shipping, total = await _canonical_items(db, updates["items"])
        update_doc["items"] = items
        update_doc["subtotal"] = subtotal
        update_doc["shipping"] = shipping
        update_doc["total"] = total
        history.append({"event": "items_updated", "changed_at": now, "changed_by": user["id"] if user else None, "details": {"item_count": len(items)}})

    if history:
        update_doc["history"] = order.get("history", []) + history

    if len(update_doc) == 1:
        return order

    await db.orders.update_one({"id": order_id}, {"$set": update_doc})
    return await get_order(db, order_id)
