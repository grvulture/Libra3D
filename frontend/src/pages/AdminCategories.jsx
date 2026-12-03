import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLocale } from "../context/LocaleContext";
import { createCategory, updateCategory, fetchCategory, suggestCategoryTranslation, uploadCategoryImageDirect } from "../api/categories";

const emptyForm = {
  nameEl: "",
  nameEn: "",
  blurbEl: "",
  blurbEn: "",
  image: "",
  image_public_id: "",
};

const AdminCategories = () => {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { categoryId } = useParams();
  const [editingId, setEditingId] = useState(categoryId || null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [suggestingName, setSuggestingName] = useState(false);
  const [suggestingBlurb, setSuggestingBlurb] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [translationNotice, setTranslationNotice] = useState("");

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    if (!categoryId) return;
    let active = true;
    (async () => {
      try {
        const category = await fetchCategory(categoryId);
        if (!active || !category) return;
        setForm({
          nameEl: category?.name?.el || "",
          nameEn: category?.name?.en || "",
          blurbEl: category?.blurb?.el || "",
          blurbEn: category?.blurb?.en || "",
          image: category?.image || "",
          image_public_id: category?.image_public_id || "",
        });
        setEditingId(category.id);
      } catch (err) {
        setError(err?.response?.data?.detail || t("categories.errors.load"));
      }
    })();
    return () => {
      active = false;
    };
  }, [categoryId, t]);

  const suggest = async (field, sourceValue, targetSetter, setSuggesting) => {
    setTranslationNotice("");
    if (!sourceValue.trim()) return;
    setSuggesting(true);
    try {
      const result = await suggestCategoryTranslation(sourceValue.trim(), "EL", "EN");
      targetSetter(result.text || "");
    } catch (err) {
      setTranslationNotice(t("categories.translationUnavailable"));
    } finally {
      setSuggesting(false);
    }
  };

  const handleSuggestName = async () => {
    if (form.nameEn.trim() && !window.confirm("Replace the current English name with a suggestion?")) {
      return;
    }
    await suggest("name", form.nameEl, (value) => setField("nameEn", value), setSuggestingName);
  };

  const handleSuggestBlurb = async () => {
    if (form.blurbEn.trim() && !window.confirm("Replace the current English description with a suggestion?")) {
      return;
    }
    await suggest("blurb", form.blurbEl, (value) => setField("blurbEn", value), setSuggestingBlurb);
  };

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setUploadingImage(true);
    try {
      const result = await uploadCategoryImageDirect(file);
      setField("image", result.url || "");
      setField("image_public_id", result.public_id || "");
    } catch (err) {
      setError(err?.response?.data?.detail || t("categories.errors.save"));
    } finally {
      setUploadingImage(false);
      event.target.value = "";
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!form.nameEl.trim() || !form.nameEn.trim()) {
      setError(t("categories.errors.nameRequired"));
      return;
    }
    if (!form.blurbEl.trim() || !form.blurbEn.trim()) {
      setError(t("categories.errors.blurbRequired"));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: { el: form.nameEl.trim(), en: form.nameEn.trim() },
        blurb: { el: form.blurbEl.trim(), en: form.blurbEn.trim() },
        image: form.image.trim(),
        image_public_id: form.image_public_id.trim(),
      };
      if (editingId) {
        await updateCategory(editingId, payload);
        setSuccess(t("categories.updated"));
      } else {
        await createCategory(payload);
        setSuccess(t("categories.created"));
      }
      setForm(emptyForm);
      if (editingId) {
        navigate("/admin/categories", { replace: true, state: { categoryUpdated: true } });
      } else {
        navigate("/admin/products", { replace: true, state: { categoryCreated: true } });
      }
    } catch (err) {
      setError(err?.response?.data?.detail || t("categories.errors.save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-16 text-white">
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-heading font-black text-3xl">{editingId ? t("categories.updateCategory") : t("categories.createCategory")}</h1>
        <Link to="/admin/products" className="text-[#D4A53A] text-sm">{t("common.backToDashboard")}</Link>
      </div>

      {error && <div className="border border-red-400/30 bg-red-950/30 p-4 text-red-200 text-sm mb-4">{error}</div>}
      {success && <div className="border border-[#D4A53A]/30 bg-[#0F5E60] p-4 text-white text-sm mb-4">{success}</div>}
      {translationNotice && <div className="border border-[#D4A53A]/20 bg-[#0F5E60] p-4 text-white/80 text-sm mb-4">{translationNotice}</div>}

      <form onSubmit={submit} className="border border-[#D4A53A]/20 bg-[#0F5E60] p-7 space-y-5">
        <label className="block">
          <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("categories.nameEl")}</div>
          <input value={form.nameEl} onChange={(e) => setField("nameEl", e.target.value)} className="brand-input" />
        </label>

        <div className="flex gap-3 items-end">
          <label className="block flex-1">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("categories.nameEn")}</div>
            <input value={form.nameEn} onChange={(e) => setField("nameEn", e.target.value)} className="brand-input" />
          </label>
          <button
            type="button"
            onClick={handleSuggestName}
            disabled={suggestingName || !form.nameEl.trim()}
            className="btn-ghost-gold !py-2 !px-4 !text-[11px]"
          >
            {suggestingName ? t("categories.suggesting") : t("categories.suggestEnglish")}
          </button>
        </div>

        <label className="block">
          <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("categories.blurbEl")}</div>
          <textarea rows={4} value={form.blurbEl} onChange={(e) => setField("blurbEl", e.target.value)} className="brand-input resize-none" />
        </label>

        <div className="flex gap-3 items-end">
          <label className="block flex-1">
            <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("categories.blurbEn")}</div>
            <textarea rows={4} value={form.blurbEn} onChange={(e) => setField("blurbEn", e.target.value)} className="brand-input resize-none" />
          </label>
          <button
            type="button"
            onClick={handleSuggestBlurb}
            disabled={suggestingBlurb || !form.blurbEl.trim()}
            className="btn-ghost-gold !py-2 !px-4 !text-[11px]"
          >
            {suggestingBlurb ? t("categories.suggesting") : t("categories.suggestEnglish")}
          </button>
        </div>

        <label className="block">
          <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">{t("categories.image")}</div>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleImageUpload} className="brand-input" disabled={uploadingImage} />
          {uploadingImage && <div className="text-white/70 text-sm mt-2">{t("categories.uploading")}</div>}
          {form.image && (
            <div className="mt-3">
              <img src={form.image} alt="" className="max-h-40 border border-[#D4A53A]/30" />
            </div>
          )}
          <input value={form.image} onChange={(e) => setField("image", e.target.value)} className="brand-input mt-3" placeholder="https://..." />
        </label>

        <button type="submit" className="btn-gold" disabled={saving}>
          {saving ? t("common.saving") : editingId ? t("categories.updateCategory") : t("categories.createCategory")}
        </button>
      </form>

      <style>{`
        .brand-input {
          width: 100%;
          background: #0A4143;
          border: 1px solid rgba(212,165,58,0.25);
          color: #fff;
          padding: 12px 14px;
          font-size: 14px;
          transition: border 0.2s ease, box-shadow 0.2s ease;
        }
        .brand-input:focus {
          outline: none;
          border-color: #D4A53A;
          box-shadow: 0 0 0 1px rgba(212,165,58,0.4);
        }
      `}</style>
    </div>
  );
};

export default AdminCategories;
