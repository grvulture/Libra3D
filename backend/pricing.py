"""Reusable price-schedule helpers for Libra3D products."""

from typing import Any, Dict, List, Optional

MAX_TIERS = 5
MAX_QUANTITY = 100000


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _to_int(value, field):
    if isinstance(value, bool):
        raise ValueError(f"{field} must be an integer")
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, str):
        text = value.strip()
        try:
            return int(text)
        except ValueError:
            try:
                f = float(text)
            except ValueError:
                raise ValueError(f"{field} must be an integer")
            if not f.is_integer():
                raise ValueError(f"{field} must be an integer")
            return int(f)
    raise ValueError(f"{field} must be an integer")


def _to_float(value, field):
    if isinstance(value, bool):
        raise ValueError(f"{field} must be a number")
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        text = value.strip()
        try:
            return float(text)
        except ValueError:
            raise ValueError(f"{field} must be a number")
    raise ValueError(f"{field} must be a number")


_MODE_FIXED = {"fixed", "flat", "single", "unit"}
_MODE_TIERED = {"tiered", "quantity", "quantity_based", "quantity-based", "tiers", "volume"}


def _mode(value):
    if value is None:
        return None
    text = str(value).strip().lower().replace("-", "_")
    if text in _MODE_FIXED:
        return "fixed"
    if text in _MODE_TIERED:
        return "tiered"
    raise ValueError("invalid price mode")


def _blank_tier(row):
    if row is None:
        return True
    if not isinstance(row, dict):
        return False
    keys = ("min_quantity", "min", "from", "from_quantity", "quantity_from", "start",
            "max_quantity", "max", "to", "to_quantity", "quantity_to", "end",
            "unit_price", "price", "amount", "value")
    return all(
        (row.get(k) is None) or (isinstance(row.get(k), str) and not row.get(k).strip())
        for k in keys
    )


def _tier_field(row, names):
    for name in names:
        if name in row and row.get(name) is not None:
            value = row.get(name)
            if isinstance(value, str) and not value.strip():
                continue
            return value
    return None


def normalize_tier(row, index):
    if not isinstance(row, dict):
        raise ValueError(f"tier {index + 1} must be an object")
    min_raw = _tier_field(row, ("min_quantity", "min", "from", "from_quantity", "quantity_from", "start", "min_qty"))
    max_raw = _tier_field(row, ("max_quantity", "max", "to", "to_quantity", "quantity_to", "end", "max_qty"))
    price_raw = _tier_field(row, ("unit_price", "price", "amount", "value", "price_per_unit"))

    if min_raw is None or price_raw is None:
        raise ValueError(f"tier {index + 1} is incomplete")
    min_qty = _to_int(min_raw, f"tier {index + 1} min_quantity")
    if min_qty < 1:
        raise ValueError(f"tier {index + 1} min_quantity must be positive")
    if min_qty > MAX_QUANTITY:
        raise ValueError(f"tier {index + 1} min_quantity is too large")
    if max_raw is None or (isinstance(max_raw, str) and not max_raw.strip()):
        max_qty = None
    else:
        max_qty = _to_int(max_raw, f"tier {index + 1} max_quantity")
        if max_qty < min_qty:
            raise ValueError(f"tier {index + 1} max_quantity must be >= min_quantity")
        if max_qty > MAX_QUANTITY:
            raise ValueError(f"tier {index + 1} max_quantity is too large")
    price = _to_float(price_raw, f"tier {index + 1} unit_price")
    if price < 0:
        raise ValueError(f"tier {index + 1} unit_price must be non-negative")
    if price > 1000000:
        raise ValueError(f"tier {index + 1} unit_price is too large")

    canonical = {
        "min_quantity": min_qty,
        "max_quantity": max_qty,
        "unit_price": round(price, 2),
    }
    # aliases for compatibility
    canonical["min"] = min_qty
    canonical["max"] = max_qty
    canonical["price"] = round(price, 2)
    canonical["amount"] = round(price, 2)
    return canonical


def validate_tier_schedule(tiers_raw):
    if not isinstance(tiers_raw, list):
        raise ValueError("tiers must be a list")
    rows = [row for row in tiers_raw if not _blank_tier(row)]
    if not rows:
        raise ValueError("at least one tier is required for quantity-based pricing")
    if len(rows) > MAX_TIERS:
        raise ValueError(f"at most {MAX_TIERS} tiers are allowed")
    tiers = [normalize_tier(row, i) for i, row in enumerate(rows)]
    # sort by min_quantity
    tiers.sort(key=lambda t: t["min_quantity"])
    # check duplicates mins
    mins = [t["min_quantity"] for t in tiers]
    if len(set(mins)) != len(mins):
        raise ValueError("tier quantity ranges overlap")
    # coverage from 1, no gaps, no overlaps, last unbounded
    if tiers[0]["min_quantity"] != 1:
        raise ValueError("first tier must start at quantity 1")
    for i in range(len(tiers) - 1):
        current = tiers[i]
        nxt = tiers[i + 1]
        if current["max_quantity"] is None:
            raise ValueError("only the last tier may be unbounded")
        if nxt["min_quantity"] != current["max_quantity"] + 1:
            raise ValueError("tier quantity ranges must be contiguous without gaps or overlaps")
    if tiers[-1]["max_quantity"] is not None:
        # final tier must be unbounded to cover all larger quantities
        raise ValueError("final tier must have no upper bound (use +)")
    return tiers


def normalize_price_schedule(value, field="price", required=True):
    if value is None:
        if required:
            raise ValueError(f"{field} is required")
        return None
    if isinstance(value, bool):
        raise ValueError(f"{field} must be a price schedule or number")
    if _is_number(value):
        price = float(value)
        if price < 0 or price > 1000000:
            raise ValueError(f"{field} price is out of range")
        schedule = {
            "mode": "fixed",
            "fixed_price": round(price, 2),
            "type": "fixed",
            "kind": "fixed",
            "amount": round(price, 2),
            "price": round(price, 2),
            "unit_price": round(price, 2),
        }
        return schedule
    if not isinstance(value, dict):
        raise ValueError(f"{field} must be a price schedule or number")

    raw_mode = value.get("mode", value.get("type", value.get("kind", value.get("pricing_mode"))))
    # infer mode
    if raw_mode is None:
        if "tiers" in value or "quantity_prices" in value or "quantity_tiers" in value or "levels" in value:
            mode = "tiered"
        elif any(k in value for k in ("fixed_price", "amount", "unit_price")) and "tiers" not in value:
            mode = "fixed"
        elif "price" in value and not isinstance(value.get("price"), list):
            mode = "fixed"
        else:
            raise ValueError(f"{field} mode is required")
    else:
        mode = _mode(raw_mode)

    if mode == "fixed":
        price_raw = value.get("fixed_price", value.get("amount", value.get("unit_price", value.get("price", value.get("value")))))
        if price_raw is None:
            raise ValueError(f"{field} fixed price is required")
        price = _to_float(price_raw, f"{field} fixed price")
        if price < 0 or price > 1000000:
            raise ValueError(f"{field} fixed price is out of range")
        schedule = {
            "mode": "fixed",
            "fixed_price": round(price, 2),
            "type": "fixed",
            "kind": "fixed",
            "amount": round(price, 2),
            "price": round(price, 2),
            "unit_price": round(price, 2),
        }
        return schedule

    tiers_raw = value.get("tiers", value.get("quantity_prices", value.get("quantity_tiers", value.get("levels"))))
    if tiers_raw is None:
        raise ValueError(f"{field} tiers are required")
    tiers = validate_tier_schedule(tiers_raw)
    schedule = {
        "mode": "tiered",
        "tiers": tiers,
        "type": "tiered",
        "kind": "tiered",
        "quantity_prices": [dict(t) for t in tiers],
        "quantity_tiers": [dict(t) for t in tiers],
        "levels": [dict(t) for t in tiers],
    }
    # fixed_price None
    schedule["fixed_price"] = None
    return schedule


def resolve_unit_price(schedule, quantity, legacy_price=None):
    """Return (unit_price, tier_dict_or_None, mode_str)."""
    qty = int(quantity)
    if isinstance(schedule, dict):
        mode = schedule.get("mode", schedule.get("type", schedule.get("kind")))
        if str(mode).lower() in _MODE_TIERED or "tiers" in schedule:
            tiers = schedule.get("tiers", schedule.get("quantity_prices", schedule.get("quantity_tiers", schedule.get("levels"))))
            if isinstance(tiers, list):
                for tier in tiers:
                    mn = tier.get("min_quantity", tier.get("min", tier.get("from")))
                    mx = tier.get("max_quantity", tier.get("max", tier.get("to")))
                    if mn is None:
                        continue
                    mn = int(mn)
                    if mx is None or (isinstance(mx, str) and not mx.strip()):
                        upper = None
                    else:
                        upper = int(mx)
                    if qty >= mn and (upper is None or qty <= upper):
                        price = tier.get("unit_price", tier.get("price", tier.get("amount")))
                        return float(price), dict(tier), "tiered"
                # fallback last tier
                if tiers:
                    last = tiers[-1]
                    price = last.get("unit_price", last.get("price", last.get("amount")))
                    return float(price), dict(last), "tiered"
        # fixed
        price = schedule.get("fixed_price", schedule.get("amount", schedule.get("price", schedule.get("unit_price"))))
        if price is not None:
            return float(price), None, "fixed"
    if legacy_price is not None:
        return float(legacy_price), None, "fixed"
    raise ValueError("unable to resolve price")


def min_price(schedule, legacy_price=None):
    if isinstance(schedule, dict):
        mode = schedule.get("mode", schedule.get("type", schedule.get("kind")))
        if str(mode).lower() in _MODE_TIERED or "tiers" in schedule:
            tiers = schedule.get("tiers", schedule.get("quantity_prices", schedule.get("quantity_tiers", schedule.get("levels"))))
            if isinstance(tiers, list) and tiers:
                prices = [float(t.get("unit_price", t.get("price", t.get("amount")))) for t in tiers]
                return min(prices)
        price = schedule.get("fixed_price", schedule.get("amount", schedule.get("price", schedule.get("unit_price"))))
        if price is not None:
            return float(price)
    if legacy_price is not None:
        return float(legacy_price)
    return None


def is_tiered(schedule):
    if isinstance(schedule, dict):
        mode = schedule.get("mode", schedule.get("type", schedule.get("kind")))
        if str(mode).lower() in _MODE_TIERED:
            return True
        if "tiers" in schedule or "quantity_prices" in schedule:
            return True
    return False
