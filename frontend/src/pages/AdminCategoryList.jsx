import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "../context/LocaleContext";
import { fetchCategories, deleteCategory } from "../api/categories";

const AdminCategoryList = () => {
  const { t, lang } = useLocale();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await fetchCategories();
      setCategories(Array.isArray(result) ? result : (result?.items || []));
    } catch (err) {
      setError(err?.response?.data?.detail || t("categories.errors.load"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const deleteItem = async (category) => {
    const name = category?.name?.[lang] || category?.name?.en || category?.name?.el || category.id;
    if (!window.confirm(`Delete "${name}"?`)) return;
    setError("");
    setSuccess("");
    try {
      await deleteCategory(category.id);
      setSuccess(t("categories.deleted"));
      await load();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const message = Array.isArray(detail)
        ? detail.map((item) => (typeof item === "string" ? item : item?.msg || "Invalid input")).join("; ")
        : (detail || t("categories.errors.delete"));
      setError(message);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-16 text-white">
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-heading font-black text-3xl">{t("categories.categoryList")}</h1>
        <Link to="/admin/products" className="text-[#D4A53A] text-sm">{t("common.backToDashboard")}</Link>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-6">
        <Link to="/admin/categories/new" className="btn-ghost-gold">{t("categories.addNew")}</Link>
      </div>

      {success && <div className="text-green-300 text-sm mb-4">{success}</div>}
      {error && <div className="text-red-300 text-sm mb-4">{error}</div>}

      <div className="border border-[#D4A53A]/20 mb-10">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[#D4A53A]">
              <th className="text-left p-3">Name</th>
              <th className="text-left p-3">ID</th>
              <th className="text-left p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td className="p-3" colSpan="3">{t("common.loading")}</td></tr>
            ) : categories.length === 0 ? (
              <tr><td className="p-3" colSpan="3">{t("products.empty")}</td></tr>
            ) : (
              categories.map((category) => {
                const name = category?.name?.[lang] || category?.name?.en || category?.name?.el || category.id;
                return (
                  <tr key={category.id} className="border-t border-[#D4A53A]/10">
                    <td className="p-3">{name}</td>
                    <td className="p-3">{category.id}</td>
                    <td className="p-3">
                      <Link to={`/admin/categories/${encodeURIComponent(category.id)}/edit`} className="text-[#D4A53A] hover:underline">{t("common.edit")}</Link>
                      <button onClick={() => deleteItem(category)} className="text-red-300 hover:underline ml-3">{t("common.delete")}</button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <style>{`
        .brand-input { width: 100%; background: #0A4143; border: 1px solid rgba(212,165,58,0.25); color: #fff; padding: 12px 14px; font-size: 14px; }
      `}</style>
    </div>
  );
};

export default AdminCategoryList;
