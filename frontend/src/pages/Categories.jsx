import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { useProducts } from "../hooks/useProducts";
import { useCategories } from "../hooks/useCategories";
import { useLocale } from "../context/LocaleContext";

const Categories = () => {
  const { t, lang } = useLocale();
  const { data: products = [], isLoading: productsLoading, isError: productsError, error: productsErr, refetch: refetchProducts } = useProducts();
  const { data: categories = [], isLoading: categoriesLoading, isError: categoriesError, error: categoriesErr, refetch: refetchCategories } = useCategories();

  const countFor = (id) => (products || []).filter((p) => p.category === id).length;
  const nameOf = (category) => category?.name?.[lang] || category?.name?.en || category?.name?.el || category?.id;
  const blurbOf = (category) => category?.blurb?.[lang] || category?.blurb?.en || category?.blurb?.el || "";

  if (categoriesLoading) {
    return (
      <div data-testid="categories-page" className="text-white">
        <section className="border-b border-[#D4A53A]/15">
          <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-12">
            <div className="eyebrow mb-4">{t("categories.eyebrow")}</div>
            <h1 className="font-heading font-black text-4xl lg:text-6xl">{t("categories.title")}</h1>
          </div>
        </section>
        <div data-testid="categories-loading" className="max-w-7xl mx-auto px-6 lg:px-10 py-6 text-white/70">Loading categories…</div>
      </div>
    );
  }

  if (categoriesError) {
    return (
      <div data-testid="categories-page" className="text-white">
        <section className="border-b border-[#D4A53A]/15">
          <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-12">
            <div className="eyebrow mb-4">{t("categories.eyebrow")}</div>
            <h1 className="font-heading font-black text-4xl lg:text-6xl">{t("categories.title")}</h1>
          </div>
        </section>
        <div data-testid="categories-error" className="max-w-7xl mx-auto px-6 lg:px-10 py-6 text-white/70">
          Could not load categories. {categoriesErr?.message}
          <button onClick={() => refetchCategories()} className="ml-3 text-[#D4A53A] underline">Retry</button>
        </div>
      </div>
    );
  }

  if (!categories.length) {
    return (
      <div data-testid="categories-page" className="text-white">
        <section className="border-b border-[#D4A53A]/15">
          <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-12">
            <div className="eyebrow mb-4">{t("categories.eyebrow")}</div>
            <h1 className="font-heading font-black text-4xl lg:text-6xl">{t("categories.title")}</h1>
          </div>
        </section>
        <div data-testid="categories-empty" className="max-w-7xl mx-auto px-6 lg:px-10 py-6 text-white/70">No categories available.</div>
      </div>
    );
  }

  return (
    <div data-testid="categories-page" className="text-white">
      <section className="border-b border-[#D4A53A]/15">
        <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-16 pb-12">
          <div className="eyebrow mb-4">{t("categories.eyebrow")}</div>
          <h1 className="font-heading font-black text-4xl lg:text-6xl">{t("categories.title")}</h1>
          <p className="text-white/70 mt-3 max-w-2xl">{t("categories.subtitle")}</p>
        </div>
      </section>

      {productsError && (
        <div data-testid="products-error" className="max-w-7xl mx-auto px-6 lg:px-10 py-6 text-white/70">
          Could not load products. {productsErr?.message}
          <button onClick={() => refetchProducts()} className="ml-3 text-[#D4A53A] underline">Retry</button>
        </div>
      )}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map((c, i) => {
            const isCustom = c.id === "custom-prints";
            const linkTo = isCustom ? "/custom-orders" : `/shop?category=${c.id}`;
            return (
              <Link
                key={c.id}
                to={linkTo}
                data-testid={`category-card-${c.id}`}
                className={`group relative overflow-hidden border border-[#D4A53A]/15 hover:border-[#D4A53A]/60 transition-all duration-500 ${
                  i === 0 ? "lg:col-span-2 lg:row-span-2 aspect-square lg:aspect-auto" : "aspect-[4/5]"
                }`}
              >
                <img
                  src={c.image}
                  alt={nameOf(c)}
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A4143] via-[#0A4143]/55 to-transparent" />

                <div className="absolute top-4 right-4 h-10 w-10 border border-[#D4A53A]/40 group-hover:bg-[#D4A53A] flex items-center justify-center transition-colors">
                  <ArrowUpRight size={16} className="text-[#D4A53A] group-hover:text-[#0A2A2B] transition-colors" />
                </div>

                <div className="absolute inset-0 p-6 flex flex-col justify-end">
                  <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.32em] text-[#D4A53A]">
                    <span>0{i + 1}</span>
                    <span className="h-px w-8 bg-[#D4A53A]/50" />
                    <span>{countFor(c.id)} {t("common.products")}</span>
                  </div>
                  <div className="font-heading font-black text-white text-2xl lg:text-3xl mt-3">
                    {nameOf(c)}
                  </div>
                  <p className="text-white/75 text-sm mt-2 max-w-md">{blurbOf(c)}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default Categories;
