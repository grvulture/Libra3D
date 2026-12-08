import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { useLocale } from "../context/LocaleContext";
import { localizedText } from "../utils/productLocale";
import { useCategories } from "../hooks/useCategories";
import { Switch } from "../components/ui/switch";
import { fetchAdminProducts, createAdminProduct, updateAdminProduct, deleteAdminProduct, uploadProductImageDirect } from "../api/adminProducts";
import { suggestCategoryTranslation } from "../api/categories";

const emptyTierRow = () => ({ min: "", max: "", price: "" });

const emptyForm = {
  nameEl: "",
  nameEn: "",
  category: "",
  price: "",
  basePriceMode: "fixed",
  baseTiers: Array.from({ length: 5 }, emptyTierRow),
  reverseEnabled: false,
  reversePriceMode: "fixed",
  reversePriceFixed: "",
  reverseTiers: Array.from({ length: 5 }, emptyTierRow),
  designEnabled: false,
  designPriceMode: "fixed",
  designPriceFixed: "",
  designTiers: Array.from({ length: 5 }, emptyTierRow),
  inStock: true,
  customizable: true,
  materials: "",
  colors: "",
  dimensions: "",
  descriptionEl: "",
  descriptionEn: "",
  images: [],
  nfcAvailable: false,
  nfcPrice: "0.50",
  priceOnRequest: false,
};

const AdminProducts = () => {
  const { t, lang } = useLocale();
  const { data: categories = [], isLoading: categoriesLoading } = useCategories();
  const location = useLocation();
  const navigate = useNavigate();
  const isCreateRoute = location.pathname === "/admin/products/new";
  const [data, setData] = useState({ items: [], total: 0, page: 1, page_size: 20 });
  const [success, setSuccess] = useState(location.state?.created ? t("products.created") : "");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  });
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadError, setUploadError] = useState("");

  useEffect(() => {
    if (categories.length > 0 && !form.category) {
      setForm((current) => (current.category ? current : { ...current, category: categories[0].id }));
    }
  }, [categories, form.category]);
  const filtersRef = useRef({ query, category });
  useEffect(() => {
    filtersRef.current = { query, category };
  });

  useEffect(() => {
    const openCreate = new URLSearchParams(location.search).get("create") === "1" || location.pathname.endsWith("/new");
    if (openCreate) {
      setEditingId(null);
      setForm(emptyForm);
      setSuccess("");
    }
    if (location.state?.created) {
      setSuccess(t("products.created"));
    }
  }, [location.pathname, location.search, location.state, t]);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    setError("");
    try {
      const { query: currentQuery, category: currentCategory } = filtersRef.current;
      const result = await fetchAdminProducts({
        page,
        page_size: 20,
        q: currentQuery || undefined,
        category: currentCategory || undefined,
      });
      setData(result);
    } catch (err) {
      setError(err?.response?.data?.detail || tRef.current("products.errors.load"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(1);
  }, [load]);

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const splitList = (value) => value.split(",").map((item) => item.trim()).filter(Boolean);

  const [suggestingName, setSuggestingName] = useState(false);
  const [suggestingDescription, setSuggestingDescription] = useState(false);

  const suggestField = async (sourceValue, targetSetter, setSuggesting) => {
    if (!sourceValue.trim()) return;
    setSuggesting(true);
    try {
      const result = await suggestCategoryTranslation(sourceValue.trim(), "EL", "EN");
      if (result?.text) targetSetter(result.text);
    } catch (err) {
      setError(tRef.current("categories.translationUnavailable"));
    } finally {
      setSuggesting(false);
    }
  };

  const handleImageUpload = async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;
    setUploadError("");
    setUploadingImages(true);
    try {
      const results = [];
      for (const file of files) {
        const result = await uploadProductImageDirect(file);
        if (result?.url) results.push(result.url);
      }
      setForm((current) => ({ ...current, images: [...current.images, ...results] }));
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const message = Array.isArray(detail)
        ? detail.map((item) => (typeof item === "string" ? item : item?.msg || "Invalid input")).join("; ")
        : (detail || err?.message || tRef.current("products.errors.save"));
      setUploadError(message);
    } finally {
      setUploadingImages(false);
      event.target.value = "";
    }
  };

  const removeImage = (index) => {
    setForm((current) => ({
      ...current,
      images: current.images.filter((_, i) => i !== index),
    }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    if (!form.nameEl.trim() && !form.nameEn.trim()) {
      setError(t("products.errors.save"));
      setSaving(false);
      return;
    }
    if (!form.category) {
      setError(t("products.errors.save"));
      setSaving(false);
      return;
    }
    if (form.basePriceMode === "fixed") {
      const p = Number(form.price);
      if (!Number.isFinite(p) || p < 0) {
        setError(t("products.errors.save"));
        setSaving(false);
        return;
      }
    }
    const buildSchedule = (mode, fixed, tiers) => {
      if (mode === "fixed") {
        const v = fixed.trim();
        if (v === "") return null;
        return { mode: "fixed", fixed_price: Number(v) };
      }
      const rows = tiers
        .map((row) => {
          const min = row.min.trim();
          const max = row.max.trim();
          const price = row.price.trim();
          if (min === "" && max === "" && price === "") return null;
          return { min_quantity: Number(min), max_quantity: max === "" ? null : Number(max), unit_price: Number(price) };
        })
        .filter(Boolean);
      return { mode: "tiered", tiers: rows };
    };

    const baseSchedule = form.basePriceMode === "tiered"
      ? buildSchedule("tiered", "", form.baseTiers)
      : (form.price.trim() === "" ? null : { mode: "fixed", fixed_price: Number(form.price) });

    // backward compat: keep price number for base
    const price = form.basePriceMode === "tiered"
      ? null
      : (form.price.trim() === "" ? 0 : Number(form.price));

    try {
      const payload = {
        name: { el: form.nameEl.trim(), en: form.nameEn.trim() },
        category: form.category,
        price: price,
        base_price: baseSchedule,
        reverse_side_price: form.reverseEnabled ? buildSchedule(form.reversePriceMode, form.reversePriceFixed, form.reverseTiers) : null,
        design_price: form.designEnabled ? buildSchedule(form.designPriceMode, form.designPriceFixed, form.designTiers) : null,
        nfcAvailable: form.nfcAvailable,
        nfcPrice: form.nfcAvailable ? Number(form.nfcPrice || 0.5) : 0,
        price_on_request: form.priceOnRequest,
        inStock: form.inStock,
        customizable: form.customizable,
        materials: splitList(form.materials),
        colors: splitList(form.colors),
        dimensions: form.dimensions.trim(),
        description: { el: form.descriptionEl.trim(), en: form.descriptionEn.trim() },
        images: form.images,
      };
      if (editingId) {
        await updateAdminProduct(editingId, payload);
      } else {
        await createAdminProduct(payload);
      }
      setForm(emptyForm);
      setEditingId(null);
      setSuccess(t("products.created"));
      await load(data.page || 1);
      navigate("/admin/products", { replace: true, state: { created: true } });
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const message = Array.isArray(detail)
        ? detail.map((item) => (typeof item === "string" ? item : item?.msg || "Invalid input")).join("; ")
        : (detail || tRef.current("products.errors.save"));
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const editProduct = (product) => {
    setEditingId(product.id);
    const productName = (product.name && typeof product.name === "object") ? product.name : { en: product.name || "" };
    const productDescription = (product.description && typeof product.description === "object") ? product.description : { en: product.description || "" };

    const loadSchedule = (schedule, fallbackPrice) => {
      // returns { mode, fixed, tiers, enabled }
      const s = schedule;
      // schedule may be under product fields; accept object
      if (!s || typeof s !== "object") {
        // maybe fixed price number
        if (typeof s === "number") {
          return { mode: "fixed", fixed: String(s), tiers: Array.from({ length: 5 }, emptyTierRow), enabled: true };
        }
        if (fallbackPrice != null && fallbackPrice !== "") {
          return { mode: "fixed", fixed: String(fallbackPrice), tiers: Array.from({ length: 5 }, emptyTierRow), enabled: true };
        }
        return { mode: "fixed", fixed: "", tiers: Array.from({ length: 5 }, emptyTierRow), enabled: false };
      }
      const mode = (s.mode || s.type || s.kind) === "tiered" ? "tiered" : "fixed";
      if (mode === "fixed") {
        const fp = s.fixed_price ?? s.amount ?? s.price ?? s.unit_price ?? fallbackPrice;
        return { mode: "fixed", fixed: fp == null ? "" : String(fp), tiers: Array.from({ length: 5 }, emptyTierRow), enabled: true };
      }
      const tiers = (s.tiers || s.quantity_prices || s.quantity_tiers || s.levels || []).map((t) => ({
        min: String(t.min_quantity ?? t.min ?? t.from ?? ""),
        max: (t.max_quantity ?? t.max ?? t.to) == null ? "" : String(t.max_quantity ?? t.max ?? t.to),
        price: String(t.unit_price ?? t.price ?? t.amount ?? ""),
      }));
      while (tiers.length < 5) tiers.push(emptyTierRow());
      return { mode: "tiered", fixed: "", tiers: tiers.slice(0, 5), enabled: true };
    };

    const baseLoaded = loadSchedule(product.base_price ?? product.basePrice ?? product.price_schedule ?? product.priceSchedule ?? (typeof product.price === "object" ? product.price : null), product.price);
    const reverseLoaded = loadSchedule(product.reverse_side_price ?? product.reverseSidePrice ?? product.reverse_price ?? product.reversePrice ?? product.flip_side_price, null);
    const designLoaded = loadSchedule(product.design_price ?? product.designPrice ?? product.maketa_price ?? product.maketaPrice, null);

    // Determine enabled for optional schedules: enabled if schedule present/configured
    const reverseEnabled = !!(product.reverse_side_price ?? product.reverseSidePrice ?? product.reverse_price ?? product.reversePrice ?? product.flip_side_price);
    const designEnabled = !!(product.design_price ?? product.designPrice ?? product.maketa_price ?? product.maketaPrice);

    setForm({
      nameEl: productName.el || "",
      nameEn: productName.en || "",
      category: product.category || categories[0]?.id || "",
      price: baseLoaded.mode === "fixed" ? baseLoaded.fixed : String(product.price ?? ""),
      basePriceMode: baseLoaded.mode,
      baseTiers: baseLoaded.tiers,
      reverseEnabled: reverseEnabled,
      reversePriceMode: reverseLoaded.mode,
      reversePriceFixed: reverseLoaded.fixed,
      reverseTiers: reverseLoaded.tiers,
      designEnabled: designEnabled,
      designPriceMode: designLoaded.mode,
      designPriceFixed: designLoaded.fixed,
      designTiers: designLoaded.tiers,
      inStock: Boolean(product.inStock),
      customizable: product.customizable !== false,
      materials: (product.materials || []).join(", "),
      colors: (product.colors || []).join(", "),
      dimensions: product.dimensions || "",
      descriptionEl: productDescription.el || "",
      descriptionEn: productDescription.en || "",
      images: Array.isArray(product.images) ? product.images : [],
      nfcAvailable: Boolean(product.nfcAvailable || product.nfc_available || (product.nfc && product.nfc.available)),
      nfcPrice: String(product.nfcPrice ?? product.nfc_price ?? (product.nfc && product.nfc.price) ?? 0.5),
      priceOnRequest: Boolean(product.price_on_request || product.quote_required || product.price_upon_request),
    });
  };

  const deleteProduct = async (product) => {
    const name = localizedText(product.name, lang);
    if (!window.confirm(`Delete "${name}"?`)) return;
    setError("");
    setSuccess("");
    try {
      await deleteAdminProduct(product.id);
      setSuccess(tRef.current("products.deleted"));
      await load(data.page || 1);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const message = Array.isArray(detail)
        ? detail.map((item) => (typeof item === "string" ? item : item?.msg || "Invalid input")).join("; ")
        : (detail || tRef.current("products.errors.delete"));
      setError(message);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-16 text-white">
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-heading font-black text-3xl">Products</h1>
        <Link to="/admin" className="text-[#D4A53A] text-sm">{t("common.backToDashboard")}</Link>
      </div>

      {!isCreateRoute && (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-6">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("products.search")} className="brand-input w-64" />
            <select value={category} onChange={(e) => { const value = e.target.value; setCategory(value); filtersRef.current = { query, category: value }; load(1); }} className="brand-input w-36">
              <option value="">{t("products.allCategories")}</option>
              {categories.map((item) => {
                const name = item?.name?.[lang] || item?.name?.en || item?.name?.el || item.id;
                return <option key={item.id} value={item.id}>{name}</option>;
              })}
            </select>
            <Link to="/admin/categories/new" className="btn-ghost-gold">{t("categories.addNew")}</Link>
            <Link to="/admin/categories" className="btn-ghost-gold">{t("categories.categoryList")}</Link>
          </div>

          <div className="border border-[#D4A53A]/20 mb-10">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[#D4A53A]">
              <th className="text-left p-3">Name</th>
              <th className="text-left p-3">Category</th>
              <th className="text-left p-3">Price</th>
              <th className="text-left p-3">{t("products.stock")}</th>
              <th className="text-left p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td className="p-3" colSpan="5">{t("products.loading")}</td></tr>
            ) : data.items.length === 0 ? (
              <tr><td className="p-3" colSpan="5">{t("products.empty")}</td></tr>
            ) : (
              data.items.map((product) => (
                <tr key={product.id} className="border-t border-[#D4A53A]/10">
                  <td className="p-3">{localizedText(product.name, lang)}</td>
                  <td className="p-3">{product.category}</td>
                  <td className="p-3">{product.price}</td>
                  <td className="p-3">{product.inStock ? t("common.inStock") : t("common.soldOut")}</td>
                  <td className="p-3">
                    <button onClick={() => editProduct(product)} className="text-[#D4A53A] hover:underline">{t("common.edit")}</button>
                    <button onClick={() => deleteProduct(product)} className="text-red-300 hover:underline ml-3">{t("common.delete")}</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex gap-2 mb-10">
        {Array.from({ length: Math.ceil((data.total || 0) / (data.page_size || 20)) }).map((_, index) => (
          <button
            key={index}
            onClick={() => load(index + 1)}
            className={`border px-3 py-1 text-sm ${data.page === index + 1 ? "border-[#D4A53A] text-[#D4A53A]" : "border-[#D4A53A]/25 text-white/70"}`}
          >
            {index + 1}
          </button>
        ))}
      </div>
      </>
      )}

      {success && <div className="text-green-300 text-sm mb-4">{success}</div>}
      {error && <div className="text-red-300 text-sm mb-4">{error}</div>}

      <form onSubmit={submit} className="border border-[#D4A53A]/20 bg-[#0F5E60] p-7 space-y-5">
        <h2 className="font-heading font-bold text-xl text-white">{editingId ? t("products.editProduct") : t("products.createProduct")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <label className="block">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.name")} (EL)</div>
            <input value={form.nameEl} onChange={(e) => setField("nameEl", e.target.value)} className="brand-input" />
          </label>
          <div className="flex gap-3 items-end">
            <label className="block flex-1">
              <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.name")} (EN)</div>
              <input value={form.nameEn} onChange={(e) => setField("nameEn", e.target.value)} className="brand-input" />
            </label>
            <button
              type="button"
              onClick={async () => {
                if (form.nameEn.trim() && !window.confirm("Replace the current English name with a suggestion?")) return;
                await suggestField(form.nameEl, (value) => setField("nameEn", value), setSuggestingName);
              }}
              disabled={suggestingName || !form.nameEl.trim()}
              className="btn-ghost-gold !py-2 !px-4 !text-[11px]"
            >
              {suggestingName ? t("categories.suggesting") : t("categories.suggestEnglish")}
            </button>
          </div>
          <label className="block">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.category")}</div>
            <select value={form.category} onChange={(e) => setField("category", e.target.value)} className="brand-input">
              {categories.map((item) => {
                const name = item?.name?.[lang] || item?.name?.en || item?.name?.el || item.id;
                return <option key={item.id} value={item.id} className="bg-[#0F5E60]">{name}</option>;
              })}
            </select>
          </label>
          <div className="block sm:col-span-2">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.price")} (base)</div>
            <div className="flex gap-2 mb-2">
              <button type="button" onClick={() => setField("basePriceMode", "fixed")} className={`px-3 py-1 border ${form.basePriceMode === "fixed" ? "border-[#D4A53A] text-[#D4A53A]" : "border-[#D4A53A]/25 text-white/70"}`}>{t("products.priceMode.fixed")}</button>
              <button type="button" onClick={() => setField("basePriceMode", "tiered")} className={`px-3 py-1 border ${form.basePriceMode === "tiered" ? "border-[#D4A53A] text-[#D4A53A]" : "border-[#D4A53A]/25 text-white/70"}`}>{t("products.priceMode.quantity")}</button>
            </div>
            {form.basePriceMode === "fixed" ? (
              <input value={form.price} onChange={(e) => setField("price", e.target.value)} className="brand-input" placeholder="0.00" />
            ) : (
              <div className="space-y-2">
                {form.baseTiers.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-3 gap-2">
                    <input value={row.min} onChange={(e) => {
                      const next = [...form.baseTiers]; next[idx] = { ...row, min: e.target.value }; setField("baseTiers", next);
                    }} className="brand-input" placeholder={t("products.tier.minQty")} />
                    <input value={row.max} onChange={(e) => {
                      const next = [...form.baseTiers]; next[idx] = { ...row, max: e.target.value }; setField("baseTiers", next);
                    }} className="brand-input" placeholder={t("products.tier.maxQty")} />
                    <input value={row.price} onChange={(e) => {
                      const next = [...form.baseTiers]; next[idx] = { ...row, price: e.target.value }; setField("baseTiers", next);
                    }} className="brand-input" placeholder={t("products.tier.unitPrice")} />
                  </div>
                ))}
              </div>
            )}
          </div>
          <label className="block">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.materials")}</div>
            <input value={form.materials} onChange={(e) => setField("materials", e.target.value)} className="brand-input" />
          </label>
          <label className="block">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.colors")}</div>
            <input value={form.colors} onChange={(e) => setField("colors", e.target.value)} className="brand-input" />
          </label>
          <label className="block">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.dimensions")}</div>
            <input value={form.dimensions} onChange={(e) => setField("dimensions", e.target.value)} className="brand-input" />
          </label>
        </div>
        <label className="block">
          <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.description")} (EL)</div>
          <textarea value={form.descriptionEl} onChange={(e) => setField("descriptionEl", e.target.value)} rows={5} className="brand-input resize-none" />
        </label>
        <div className="flex gap-3 items-end">
          <label className="block flex-1">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.description")} (EN)</div>
            <textarea value={form.descriptionEn} onChange={(e) => setField("descriptionEn", e.target.value)} rows={5} className="brand-input resize-none" />
          </label>
          <button
            type="button"
            onClick={async () => {
              if (form.descriptionEn.trim() && !window.confirm("Replace the current English description with a suggestion?")) return;
              await suggestField(form.descriptionEl, (value) => setField("descriptionEn", value), setSuggestingDescription);
            }}
            disabled={suggestingDescription || !form.descriptionEl.trim()}
            className="btn-ghost-gold !py-2 !px-4 !text-[11px]"
          >
            {suggestingDescription ? t("categories.suggesting") : t("categories.suggestEnglish")}
          </button>
        </div>

        <div className="border border-[#D4A53A]/20 p-4 space-y-3">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.reverseEnabled} onChange={(e) => setField("reverseEnabled", e.target.checked)} />
          <span>{t("products.reverseSidePrice")}</span>
        </label>
        {form.reverseEnabled && (
          <>
            <div className="flex gap-2">
              <button type="button" onClick={() => setField("reversePriceMode", "fixed")} className={`px-3 py-1 border ${form.reversePriceMode === "fixed" ? "border-[#D4A53A] text-[#D4A53A]" : "border-[#D4A53A]/25 text-white/70"}`}>{t("products.priceMode.fixed")}</button>
              <button type="button" onClick={() => setField("reversePriceMode", "tiered")} className={`px-3 py-1 border ${form.reversePriceMode === "tiered" ? "border-[#D4A53A] text-[#D4A53A]" : "border-[#D4A53A]/25 text-white/70"}`}>{t("products.priceMode.quantity")}</button>
            </div>
            {form.reversePriceMode === "fixed" ? (
              <input value={form.reversePriceFixed} onChange={(e) => setField("reversePriceFixed", e.target.value)} className="brand-input" placeholder="0.00" />
            ) : (
              <div className="space-y-2">
                {form.reverseTiers.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-3 gap-2">
                    <input value={row.min} onChange={(e) => { const next = [...form.reverseTiers]; next[idx] = { ...row, min: e.target.value }; setField("reverseTiers", next); }} className="brand-input" placeholder={t("products.tier.minQty")} />
                    <input value={row.max} onChange={(e) => { const next = [...form.reverseTiers]; next[idx] = { ...row, max: e.target.value }; setField("reverseTiers", next); }} className="brand-input" placeholder={t("products.tier.maxQty")} />
                    <input value={row.price} onChange={(e) => { const next = [...form.reverseTiers]; next[idx] = { ...row, price: e.target.value }; setField("reverseTiers", next); }} className="brand-input" placeholder={t("products.tier.unitPrice")} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="border border-[#D4A53A]/20 p-4 space-y-3">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.designEnabled} onChange={(e) => setField("designEnabled", e.target.checked)} />
          <span>{t("products.designPrice")}</span>
        </label>
        {form.designEnabled && (
          <>
            <div className="flex gap-2">
              <button type="button" onClick={() => setField("designPriceMode", "fixed")} className={`px-3 py-1 border ${form.designPriceMode === "fixed" ? "border-[#D4A53A] text-[#D4A53A]" : "border-[#D4A53A]/25 text-white/70"}`}>{t("products.priceMode.fixed")}</button>
              <button type="button" onClick={() => setField("designPriceMode", "tiered")} className={`px-3 py-1 border ${form.designPriceMode === "tiered" ? "border-[#D4A53A] text-[#D4A53A]" : "border-[#D4A53A]/25 text-white/70"}`}>{t("products.priceMode.quantity")}</button>
            </div>
            {form.designPriceMode === "fixed" ? (
              <input value={form.designPriceFixed} onChange={(e) => setField("designPriceFixed", e.target.value)} className="brand-input" placeholder="0.00" />
            ) : (
              <div className="space-y-2">
                {form.designTiers.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-3 gap-2">
                    <input value={row.min} onChange={(e) => { const next = [...form.designTiers]; next[idx] = { ...row, min: e.target.value }; setField("designTiers", next); }} className="brand-input" placeholder={t("products.tier.minQty")} />
                    <input value={row.max} onChange={(e) => { const next = [...form.designTiers]; next[idx] = { ...row, max: e.target.value }; setField("designTiers", next); }} className="brand-input" placeholder={t("products.tier.maxQty")} />
                    <input value={row.price} onChange={(e) => { const next = [...form.designTiers]; next[idx] = { ...row, price: e.target.value }; setField("designTiers", next); }} className="brand-input" placeholder={t("products.tier.unitPrice")} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="border border-[#D4A53A]/20 p-4 space-y-3">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.nfcAvailable} onChange={(e) => setField("nfcAvailable", e.target.checked)} />
          <span>NFC available</span>
        </label>
        {form.nfcAvailable && (
          <input value={form.nfcPrice} onChange={(e) => setField("nfcPrice", e.target.value)} className="brand-input" placeholder="0.50" />
        )}
      </div>

      <div className="border border-[#D4A53A]/20 p-4 space-y-3">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.priceOnRequest} onChange={(e) => setField("priceOnRequest", e.target.checked)} />
          <span>Price upon request</span>
        </label>
      </div>

      <label className="block">
          <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("products.images")}</div>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={handleImageUpload} className="brand-input" disabled={uploadingImages} />
          {uploadingImages && <div className="text-white/70 text-sm mt-2">{t("categories.uploading")}</div>}
          {uploadError && <div className="text-red-300 text-sm mt-2">{uploadError}</div>}
          {form.images.length > 0 && (
            <div className="flex flex-wrap gap-3 mt-3">
              {form.images.map((url, index) => (
                <div key={`${url}-${index}`} className="relative">
                  <img src={url} alt="" className="h-24 w-24 object-cover border border-[#D4A53A]/30" />
                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    className="absolute -top-2 -right-2 bg-red-600 text-white rounded-full w-5 h-5 text-xs leading-5"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </label>

        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.inStock} onChange={(e) => setField("inStock", e.target.checked)} />
            <span>{t("common.inStock")}</span>
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={form.customizable} onCheckedChange={(value) => setField("customizable", value)} />
            <span>{t("products.customizable")}</span>
          </label>
        </div>
        <div className="flex gap-3">
          <button type="submit" disabled={saving || uploadingImages} className="btn-gold">{saving ? t("common.saving") : editingId ? t("products.updateProduct") : t("products.createProduct")}</button>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setForm(emptyForm);
              setSuccess("");
              navigate("/admin/products", { replace: true });
            }}
            className="btn-ghost-gold"
          >
            {t("common.cancel")}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(emptyForm);
              }}
              className="btn-ghost-gold"
            >
              {t("common.cancel")}
            </button>
          )}
        </div>
      </form>

      <style>{`
        .brand-input { width: 100%; background: #0A4143; border: 1px solid rgba(212,165,58,0.25); color: #fff; padding: 12px 14px; font-size: 14px; }
      `}</style>
    </div>
  );
};

export default AdminProducts;
