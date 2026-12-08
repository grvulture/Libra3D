import uuid
from typing import List
from datetime import datetime, timedelta, timezone

import auth
import order_service
import product_service
from quote_schemas import QuoteCreate, QuoteItemInput

VALID_STATUSES = {"requested", "offered", "accepted", "declined", "expired", "cancelled"}
CURRENCY = "EUR"


def utcnow():
    return datetime.now(timezone.utc)


def new_id():
    return str(uuid.uuid4())


async def _canonical_items(db, items: List[QuoteItemInput]):
    if not items:
        raise ValueError("quote request is empty")
    result = []
    for item in items:
        product = await db.products.find_one({"id": item.product_id}, {"_id": 0})
        if not product:
            raise ValueError(f"product not found: {item.product_id}")
        if not product.get("inStock", True):
            raise ValueError(f"product unavailable: {item.product_id}")
        if not (product.get("price_on_request") or product.get("quote_required") or product.get("price_upon_request")):
            raise ValueError(f"product is not quote-required: {item.product_id}")
        color = item.color
        if color is None and product.get("colors"):
            color = product["colors"][0]
        if color is not None and product.get("colors") and color not in product["colors"]:
            raise ValueError(f"invalid color for product: {item.product_id}")
        # reuse order_service selected addons normalization by calling its helper
        selected = order_service._selected_addons(item) if hasattr(order_service, "_selected_addons") else set()
        nfc_enabled = order_service._nfc_selected(item) if hasattr(order_service, "_nfc_selected") else False
        result.append(
            {
                "product_id": product["id"],
                "product_name": product_service.localized_text(product.get("name"), "en"),
                "material": product.get("material"),
                "color": color,
                "quantity": item.quantity,
                "selected_addons": sorted(selected),
                "nfc": bool(nfc_enabled),
                "product_snapshot": {k: v for k, v in product.items() if k != "_id"},
            }
        )
    return result


async def create_quote(db, payload: QuoteCreate, ip=None):
    if ip is not None:
        await auth.check_rate_limit_placeholder(db, ip) if hasattr(auth, "check_rate_limit_placeholder") else None
    items = await _canonical_items(db, payload.items)
    now = utcnow()
    quote = {
        "id": new_id(),
        "client_quote_id": payload.client_order_id if hasattr(payload, "client_order_id") else None,
        "created_at": now,
        "updated_at": now,
        "status": "requested",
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
        "offer": None,
        "accepted_order_id": None,
        "history": [{"event": "requested", "changed_at": now}],
    }
    if getattr(payload, "client_quote_id", None):
        quote["client_quote_id"] = payload.client_quote_id
    else:
        quote.pop("client_quote_id", None)
    await db.quotes.insert_one(quote)
    return await db.quotes.find_one({"id": quote["id"]}, {"_id": 0})


async def get_quote(db, quote_id):
    return await db.quotes.find_one({"id": quote_id}, {"_id": 0})


async def list_quotes(db, page=1, page_size=20, status=None):
    page = max(1, int(page))
    page_size = min(max(1, int(page_size)), 50)
    filters = {}
    if status:
        filters["status"] = status
    total = await db.quotes.count_documents(filters)
    cursor = db.quotes.find(filters, {"_id": 0}).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size)
    items = await cursor.to_list(page_size)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


async def create_offer(db, quote_id, amount, message=None, expires_in_days=7, user=None):
    quote = await get_quote(db, quote_id)
    if not quote:
        raise ValueError("quote not found")
    if quote["status"] not in {"requested", "offered"}:
        raise ValueError("invalid quote status")
    now = utcnow()
    expiry = now + timedelta(days=expires_in_days)
    offer = {
        "amount": round(float(amount), 2),
        "currency": CURRENCY,
        "message": message,
        "created_at": now,
        "expires_at": expiry,
        "offered_by": user["id"] if user else None,
    }
    await db.quotes.update_one({"id": quote_id}, {"$set": {"status": "offered", "offer": offer, "updated_at": now}})
    return await get_quote(db, quote_id)


async def accept_quote(db, quote_id, ip=None):
    quote = await get_quote(db, quote_id)
    if not quote:
        raise ValueError("quote not found")
    if quote.get("accepted_order_id"):
        order = await db.orders.find_one({"id": quote["accepted_order_id"]}, {"_id": 0})
        if order:
            return quote, order
    if quote["status"] != "offered":
        raise ValueError("quote is not offered")
    offer = quote.get("offer") or {}
    expires_at = offer.get("expires_at")
    if expires_at is not None:
        if isinstance(expires_at, str):
            expires_at = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if utcnow() > expires_at:
            raise ValueError("quote has expired")
    amount = float(offer.get("amount"))
    now = utcnow()
    order_id = str(uuid.uuid4())
    # build items snapshot
    order_items = []
    for item in quote.get("items") or []:
        order_items.append(
            {
                "product_id": item.get("product_id"),
                "product_name": item.get("product_name"),
                "material": item.get("material"),
                "color": item.get("color"),
                "quantity": item.get("quantity"),
                "unit_price": round(amount / max(1, sum(i.get("quantity", 1) for i in quote.get("items") or [])), 2),
                "line_total": None,
                "selected_addons": item.get("selected_addons", []),
                "nfc": item.get("nfc", False),
            }
        )
    # simpler: set single line? We'll instead create one synthetic? Better keep items but unit prices not trusted; final amount authoritative.
    # Recompute line totals proportionally is not meaningful; store agreed total only.
    order = {
        "id": order_id,
        "created_at": now,
        "updated_at": now,
        "status": "pending",
        "payment_status": "not_integrated",
        "payment_provider": None,
        "source": "quote",
        "created_by": None,
        "currency": CURRENCY,
        "email": quote["email"],
        "first_name": quote["first_name"],
        "last_name": quote["last_name"],
        "shipping_address": quote["shipping_address"],
        "city": quote["city"],
        "postal_code": quote["postal_code"],
        "country": quote["country"],
        "notes": quote.get("notes"),
        "items": order_items,
        "subtotal": amount,
        "shipping": 0.0,
        "total": amount,
        "quote_id": quote_id,
        "status_history": [{"status": "pending", "changed_at": now, "changed_by": None, "note": "Order created from accepted quote"}],
        "history": [{"event": "created", "changed_at": now, "changed_by": None, "details": {"source": "quote", "quote_id": quote_id}}],
    }
    await db.orders.insert_one(order)
    await db.quotes.update_one({"id": quote_id}, {"$set": {"status": "accepted", "accepted_order_id": order_id, "updated_at": now}})
    return await db.quotes.find_one({"id": quote_id}, {"_id": 0}), await db.orders.find_one({"id": order_id}, {"_id": 0})


async def decline_quote(db, quote_id):
    quote = await get_quote(db, quote_id)
    if not quote:
        raise ValueError("quote not found")
    if quote["status"] not in {"requested", "offered"}:
        raise ValueError("invalid quote status")
    now = utcnow()
    await db.quotes.update_one({"id": quote_id}, {"$set": {"status": "declined", "updated_at": now}})
    return await get_quote(db, quote_id)
