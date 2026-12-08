const MODE_FIXED = new Set(["fixed", "flat", "single", "unit"]);
const MODE_TIERED = new Set(["tiered", "quantity", "quantity_based", "quantity-based", "tiers", "volume"]);

export function isTieredSchedule(schedule) {
  if (!schedule || typeof schedule !== "object") return false;
  const mode = String(schedule.mode || schedule.type || schedule.kind || "").toLowerCase();
  if (MODE_TIERED.has(mode)) return true;
  const tiers = schedule.tiers || schedule.quantity_prices || schedule.quantity_tiers || schedule.levels;
  return Array.isArray(tiers) && tiers.length > 0 && !MODE_FIXED.has(mode);
}

export function scheduleFixedPrice(schedule) {
  if (!schedule || typeof schedule !== "object") return null;
  const v = schedule.fixed_price ?? schedule.amount ?? schedule.price ?? schedule.unit_price;
  return typeof v === "number" ? v : (v == null ? null : Number(v));
}

export function scheduleTiers(schedule) {
  if (!schedule || typeof schedule !== "object") return [];
  return schedule.tiers || schedule.quantity_prices || schedule.quantity_tiers || schedule.levels || [];
}

export function minSchedulePrice(schedule, fallback = null) {
  if (schedule == null) return fallback;
  if (typeof schedule === "number") return schedule;
  if (isTieredSchedule(schedule)) {
    const prices = scheduleTiers(schedule).map((t) => Number(t.unit_price ?? t.price ?? t.amount));
    return prices.length ? Math.min(...prices) : fallback;
  }
  const v = scheduleFixedPrice(schedule);
  return v == null ? fallback : v;
}

export function resolveUnitPrice(schedule, quantity, fallback = null) {
  const qty = Math.max(1, Number(quantity) || 1);
  if (schedule == null) return fallback == null ? 0 : fallback;
  if (typeof schedule === "number") return schedule;
  if (isTieredSchedule(schedule)) {
    const tiers = scheduleTiers(schedule);
    for (const tier of tiers) {
      const min = Number(tier.min_quantity ?? tier.min ?? tier.from ?? tier.from_quantity ?? tier.start ?? 1);
      const maxRaw = tier.max_quantity ?? tier.max ?? tier.to ?? tier.to_quantity ?? tier.end;
      const max = maxRaw == null || maxRaw === "" ? Infinity : Number(maxRaw);
      if (qty >= min && qty <= max) {
        return Number(tier.unit_price ?? tier.price ?? tier.amount);
      }
    }
    if (tiers.length) {
      const last = tiers[tiers.length - 1];
      return Number(last.unit_price ?? last.price ?? last.amount);
    }
  }
  const v = scheduleFixedPrice(schedule);
  return v == null ? (fallback == null ? 0 : fallback) : v;
}

export function productBaseSchedule(product) {
  if (!product) return null;
  for (const key of ["pricing", "prices", "price_schedules"]) {
    const v = product[key];
    if (v && typeof v === "object" && v.base) return v.base;
    if (v && typeof v === "object" && (v.mode || v.type || v.tiers)) return v;
  }
  if (product.base_price && typeof product.base_price === "object") return product.base_price;
  if (product.basePrice && typeof product.basePrice === "object") return product.basePrice;
  if (product.price_schedule && typeof product.price_schedule === "object") return product.price_schedule;
  if (product.priceSchedule && typeof product.priceSchedule === "object") return product.priceSchedule;
  if (product.price && typeof product.price === "object") return product.price;
  return null;
}

export function productPricing(product) {
  if (!product) return null;
  for (const key of ["pricing", "prices", "price_schedules"]) {
    const v = product[key];
    if (v && typeof v === "object") return v;
  }
  const base = productBaseSchedule(product);
  if (base) {
    return {
      base,
      reverse_side: product.reverse_side_price || product.reverseSidePrice || product.reverse_price || null,
      design: product.design_price || product.designPrice || product.maketa_price || null,
    };
  }
  return null;
}

export function resolveCartItemUnitPrice(item) {
  const pricing = item.productPricing || item.pricing;
  const baseSchedule = (pricing && pricing.base) || item.priceSchedule || null;
  const qty = item.qty || 1;
  let unit = resolveUnitPrice(baseSchedule, qty, item.price);
  const addons = item.addons || {};
  if (addons.design || addons.design_service) {
    unit += resolveUnitPrice(pricing && pricing.design, qty, 0);
  }
  if (addons.reverse || addons.reverse_side || addons.reverse_side_printing) {
    unit += resolveUnitPrice(pricing && pricing.reverse_side, qty, 0);
  }
  if (addons.nfc || addons.nfc_enabled) {
    unit += Number(item.nfcPrice ?? item.nfc_price ?? 0.5);
  }
  return unit;
}

export function isQuoteRequired(product) {
  if (!product) return false;
  if (product.price_on_request === true || product.quote_required === true || product.price_upon_request === true) return true;
  if (product.pricing_mode === "quote" || product.price_mode === "quote" || product.quote === true) return true;
  if (product.pricing && (product.pricing.price_on_request === true || product.pricing.mode === "quote")) return true;
  if (product.price == null && product.base_price == null && !product.price_schedule && !product.priceSchedule) {
    // only treat as quote if explicitly marked; otherwise false
  }
  return false;
}
