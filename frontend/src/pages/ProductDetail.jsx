import React, { useState, useMemo, useEffect } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { Star, Minus, Plus, ShoppingBag, ShieldCheck, Truck, Repeat, ChevronRight, X } from "lucide-react";
import { REVIEWS, CATEGORIES } from "../data/products";
import { useProducts } from "../hooks/useProducts";
import { useCart } from "../context/CartContext";
import { useLocale } from "../context/LocaleContext";
import { localizedText } from "../utils/productLocale";
import { parseProductColors, getNamedProductColors, hasManyColors, colorHex, colorLabel } from "../utils/productColors";
import { productBaseSchedule, productPricing, isTieredSchedule, minSchedulePrice, resolveUnitPrice, scheduleTiers, isQuoteRequired } from "../utils/pricing";
import { ProductCard } from "../components/ProductCard";
import { Switch } from "../components/ui/switch";

const hexFor = (name) => colorHex(name);

const CUSTOMIZATION_MAX_FILES = 5;
const CUSTOMIZATION_MAX_FILE_BYTES = 10 * 1024 * 1024;
const CUSTOMIZATION_ALLOWED_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "webp", "gif", "pdf", "stl", "obj", "step", "stp", "3mf", "f3d",
]);
const ProductDetail = () => {
  const { id } = useParams();
  const { data: products, isLoading, isError, error, refetch } = useProducts();
  const product = (products || []).find((p) => p.id === id);
  const navigate = useNavigate();
  const { addItem, setDrawerOpen } = useCart();
  const { t, formatPrice, lang } = useLocale();
  const [activeImg, setActiveImg] = useState(0);
  const [qty, setQty] = useState(1);
  const [showDiscounts, setShowDiscounts] = useState(false);
  const [designAddon, setDesignAddon] = useState(false);
  const [reverseAddon, setReverseAddon] = useState(false);
  const [nfcEnabled, setNfcEnabled] = useState(false);
  const [designTiersOpen, setDesignTiersOpen] = useState(false);
  const [reverseTiersOpen, setReverseTiersOpen] = useState(false);
  const [color, setColor] = useState(null);
  const [tab, setTab] = useState("description");
  const [customizeEnabled, setCustomizeEnabled] = useState(false);
  const [customText, setCustomText] = useState("");
  const [customNotes, setCustomNotes] = useState("");
  const [customFiles, setCustomFiles] = useState([]);
  const [customFileError, setCustomFileError] = useState("");
  const category = useMemo(
    () => CATEGORIES.find((c) => c.id === product?.category),
    [product]
  );
  const parsedColors = useMemo(() => parseProductColors(product?.colors), [product?.colors]);
  const colorValues = useMemo(() => getNamedProductColors(product?.colors), [product?.colors]);
  const manyColors = useMemo(() => hasManyColors(product?.colors), [product?.colors]);
  const firstColor = colorValues[0] ?? null;
  const related = useMemo(
    () => (products || []).filter((p) => p.category === product?.category && p.id !== product?.id).slice(0, 4),
    [products, product]
  );

  useEffect(() => {
    setColor(firstColor);
  }, [id, firstColor]);

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-6 lg:px-10 py-32 text-center text-white">
        <h2 className="font-heading text-3xl">Loading product…</h2>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="max-w-7xl mx-auto px-6 lg:px-10 py-32 text-center text-white">
        <h2 className="font-heading text-3xl">Could not load product</h2>
        <p className="text-white/70 mt-3">{error?.message}</p>
        <button onClick={() => refetch()} className="btn-ghost-gold mt-6 inline-flex">Retry</button>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-7xl mx-auto px-6 lg:px-10 py-32 text-center text-white">
        <h2 className="font-heading text-3xl">Product not found</h2>
        <Link to="/shop" className="btn-ghost-gold mt-6 inline-flex">{t("common.browseShop")}</Link>
      </div>
    );
  }

  const pricing = productPricing(product);
  const baseSchedule = (pricing && pricing.base) || productBaseSchedule(product);
  const designSchedule = pricing && pricing.design;
  const reverseSchedule = pricing && pricing.reverse_side;
  const hasDesign = Boolean(designSchedule);
  const hasReverse = Boolean(reverseSchedule);
  const isBaseTiered = isTieredSchedule(baseSchedule);
  const baseUnit = resolveUnitPrice(baseSchedule, qty, product.price);
  const designUnit = hasDesign ? resolveUnitPrice(designSchedule, qty, 0) : 0;
  const reverseUnit = hasReverse ? resolveUnitPrice(reverseSchedule, qty, 0) : 0;
  const nfcAvailable = Boolean(product.nfcAvailable || product.nfc_available || (product.nfc && product.nfc.available));
  const nfcPrice = product.nfcPrice ?? product.nfc_price ?? (product.nfc && product.nfc.price) ?? 0.5;
  const nfcUnit = nfcAvailable ? Number(nfcPrice) : 0;
  const nfcTotal = nfcEnabled ? nfcUnit * qty : 0;
  const selectedUnit = baseUnit + (reverseAddon ? reverseUnit : 0) + (nfcEnabled ? nfcUnit : 0);
  const selectedLineTotal = selectedUnit * qty + (designAddon ? designUnit : 0);
  const showComparison = !isBaseTiered;

  const handleAdd = () => addItem(product, qty, color, { design: designAddon, reverse: reverseAddon, nfc: nfcEnabled });
  const handleBuyNow = () => {
    addItem(product, qty, color, { design: designAddon, reverse: reverseAddon, nfc: nfcEnabled });
    setTimeout(() => { setDrawerOpen(false); navigate("/checkout"); }, 100);
  };

  return (
    <div data-testid="product-detail-page" className="text-white">
      {/* Breadcrumb */}
      <div className="max-w-7xl mx-auto px-6 lg:px-10 pt-8 text-[11px] uppercase tracking-[0.22em] text-white/55 flex items-center gap-2">
        <Link to="/" className="hover:text-[#D4A53A]">{t("nav.home")}</Link>
        <ChevronRight size={12} />
        <Link to="/shop" className="hover:text-[#D4A53A]">{t("nav.shop")}</Link>
        <ChevronRight size={12} />
        {category && (
          <>
            <Link to={`/shop?category=${category.id}`} className="hover:text-[#D4A53A]">{t(`cat.${category.id}`)}</Link>
            <ChevronRight size={12} />
          </>
        )}
        <span className="text-white/80">{localizedText(product.name, lang)}</span>
      </div>

      {/* Hero */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-10 grid grid-cols-1 lg:grid-cols-2 gap-12">
        {/* Gallery */}
        <div>
          <div className="aspect-square bg-[#0A4143] border border-[#D4A53A]/15 overflow-hidden">
            <img
              src={product.images[activeImg]}
              alt={localizedText(product.name, lang)}
              className="w-full h-full object-cover"
              data-testid="product-main-image"
            />
          </div>
          <div className="grid grid-cols-4 gap-3 mt-4">
            {product.images.map((img, idx) => (
              <button
                key={idx}
                onClick={() => setActiveImg(idx)}
                data-testid={`product-thumb-${idx}`}
                className={`aspect-square overflow-hidden border-2 transition ${
                  activeImg === idx ? "border-[#D4A53A]" : "border-[#D4A53A]/15 hover:border-[#D4A53A]/45"
                }`}
              >
                <img src={img} alt="" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>

        {/* Info */}
        <div className="flex flex-col">
          <div className="eyebrow mb-3">{category && t(`cat.${category.id}`)}</div>
          <h1 data-testid="product-title" className="font-heading font-black text-3xl lg:text-5xl leading-tight">
            {localizedText(product.name, lang)}
          </h1>

          <div className="flex items-center gap-4 mt-4">
            {/* Rating UI temporarily hidden
            <div className="flex items-center gap-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  size={14}
                  className={i < Math.round(product.rating) ? "fill-[#D4A53A] text-[#D4A53A]" : "text-white/30"}
                />
              ))}
            </div>
            <span className="text-sm text-white/65">{product.rating} · {product.reviews} {t("common.reviews")}</span>
            <span className="text-white/20">|</span>
            */}
            <span className="text-xs uppercase tracking-[0.22em] text-[#D4A53A]">
              {product.inStock ? t("common.inStock") : t("common.soldOut")}
            </span>
          </div>

          {isQuoteRequired(product) ? (
            <div className="mt-6 flex items-end gap-3 flex-wrap">
              <span data-testid="product-price" className="font-heading font-black text-4xl text-[#D4A53A]">
                {t("common.priceUponRequest")}
              </span>
              <details className="text-sm text-white/70">
                <summary className="cursor-pointer text-[#D4A53A]">ⓘ</summary>
                <div className="mt-2 max-w-md">{t("common.priceUponRequestHelp")}</div>
              </details>
            </div>
          ) : (() => {
            const baseSchedule = productBaseSchedule(product);
            const tiered = isTieredSchedule(baseSchedule);
            const selectedPrice = selectedUnit;
            const fromPrice = minSchedulePrice(baseSchedule, product.price);
            return (
              <>
                <div className="mt-6 flex items-end gap-3 flex-wrap">
                  {tiered && (
                    <span className="text-xs uppercase tracking-[0.22em] text-white/60 mb-1.5">
                      {t("common.from")} {formatPrice(fromPrice)}
                    </span>
                  )}
                  <span data-testid="product-price" className="font-heading font-black text-4xl text-[#D4A53A]">
                    {formatPrice(selectedPrice)}
                  </span>
                  {showComparison && (
                    <span className="text-white/40 text-sm line-through mb-1.5">{formatPrice(product.price * 1.2)}</span>
                  )}
                  {tiered && (
                    <button
                      type="button"
                      data-testid="product-qty-discount-info"
                      aria-expanded={showDiscounts}
                      aria-controls="quantity-discounts"
                      onClick={() => setShowDiscounts((v) => !v)}
                      className="h-8 w-8 flex items-center justify-center border border-[#D4A53A]/40 text-[#D4A53A] hover:bg-[#D4A53A]/10"
                      title={t("common.quantityDiscounts")}
                    >
                      ⓘ
                    </button>
                  )}
                </div>
                {tiered && showDiscounts && (
                  <div id="quantity-discounts" role="table" aria-label={t("common.quantityDiscounts")} className="mt-4 border border-[#D4A53A]/20 bg-[#0A4143]/60 p-4 max-w-sm">
                    <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-3">{t("common.quantityDiscounts")}</div>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-white/60">
                          <th className="text-left py-1">Qty</th>
                          <th className="text-right py-1">Price</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scheduleTiers(baseSchedule).map((tier, idx) => {
                          const min = tier.min_quantity ?? tier.min ?? tier.from;
                          const max = tier.max_quantity ?? tier.max ?? tier.to;
                          const label = max == null || max === "" ? `${min}+` : `${min}–${max}`;
                          return (
                            <tr key={idx} className="border-t border-[#D4A53A]/10">
                              <td className="py-1 text-white/80">{label}</td>
                              <td className="py-1 text-right text-[#D4A53A]">{formatPrice(tier.unit_price ?? tier.price ?? tier.amount)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            );
          })()}

          <p className="text-white/75 leading-relaxed mt-5 max-w-lg">{localizedText(product.description, lang)}</p>

          {/* Specs */}
          <div className="grid grid-cols-2 gap-4 mt-7">
            <div className="border border-[#D4A53A]/20 p-4">
              <div className="text-[10px] uppercase tracking-[0.22em] text-[#D4A53A] mb-1">{t("common.material")}</div>
              <div className="text-white text-sm">{product.material}</div>
            </div>
            <div className="border border-[#D4A53A]/20 p-4">
              <div className="text-[10px] uppercase tracking-[0.22em] text-[#D4A53A] mb-1">{t("common.dimensions")}</div>
              <div className="text-white text-sm">{product.dimensions}</div>
            </div>
          </div>

          {/* Color */}
          {(colorValues.length > 0 || manyColors) && (
            <div className="mt-7">
              <div className="text-[11px] uppercase tracking-[0.28em] text-[#D4A53A] mb-3">
                {t("common.color")} · <span className="text-white/70">{color ? colorLabel(color, lang) : ""}</span>
              </div>
              {colorValues.length > 0 && (
                <div className="flex flex-wrap gap-2.5">
                  {colorValues.map((c) => {
                    const isWhite = colorHex(c).toLowerCase() === "#ffffff";
                    return (
                      <button
                        key={c}
                        onClick={() => setColor(c)}
                        data-testid={`product-color-${c}`}
                        title={colorLabel(c, lang)}
                        aria-label={colorLabel(c, lang)}
                        className={`h-9 w-9 rounded-full border-2 transition ${
                          color === c ? "border-[#D4A53A] ring-2 ring-[#D4A53A]/50" : isWhite ? "border-gray-300" : "border-white/30"
                        }`}
                        style={{ background: colorHex(c) }}
                      />
                    );
                  })}
                </div>
              )}
              {manyColors && (
                <p
                  data-testid="product-colors-many"
                  className="mt-3 text-sm text-white/70"
                >
                  {t("pd.colorsMany")}
                </p>
              )}
            </div>
          )}

          {/* Customization */}
          {product.customizable !== false && (
            <div data-testid="product-customization" className="mt-7 border border-[#D4A53A]/20 p-4 bg-[#0A4143]/40">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.28em] text-[#D4A53A] mb-1">{t("pd.customize")}</div>
                  <p className="text-xs text-white/60">{t("pd.customizationToggleHelp")}</p>
                </div>
                <Switch
                  data-testid="product-customize-switch"
                  checked={customizeEnabled}
                  onCheckedChange={setCustomizeEnabled}
                  aria-label={t("pd.customize")}
                />
              </div>

              {customizeEnabled && (
                <form data-testid="product-customization-form" className="mt-4 space-y-4" onSubmit={(e) => e.preventDefault()}>
                  <div>
                    <label htmlFor="product-customization-text" className="block text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">
                      {t("pd.customizationText")}
                    </label>
                    <textarea
                      id="product-customization-text"
                      data-testid="product-customization-text"
                      value={customText}
                      onChange={(e) => setCustomText(e.target.value)}
                      rows={3}
                      className="brand-input resize-none"
                      placeholder={t("pd.customizationTextPlaceholder")}
                    />
                  </div>

                  <div>
                    <label htmlFor="product-customization-files" className="block text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">
                      {t("pd.customizationFiles")}
                    </label>
                    <input
                      id="product-customization-files"
                      data-testid="product-customization-files"
                      type="file"
                      multiple
                      accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.stl,.obj,.step,.stp,.3mf,.f3d"
                      onChange={(e) => {
                        const selected = Array.from(e.target.files || []);
                        e.target.value = "";
                        if (selected.length === 0) return;
                        setCustomFileError("");
                        setCustomFiles((prev) => {
                          const errors = [];
                          const valid = [];
                          for (const file of selected) {
                            const ext = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "";
                            if (!CUSTOMIZATION_ALLOWED_EXTENSIONS.has(ext)) {
                              errors.push(t("pd.customizationFileErrorType"));
                              continue;
                            }
                            if (file.size > CUSTOMIZATION_MAX_FILE_BYTES) {
                              errors.push(t("pd.customizationFileErrorSize"));
                              continue;
                            }
                            valid.push(file);
                          }
                          if (prev.length + valid.length > CUSTOMIZATION_MAX_FILES) {
                            setCustomFileError(t("pd.customizationFileErrorCount"));
                            return prev;
                          }
                          if (errors.length > 0) {
                            setCustomFileError(errors.join(" "));
                            return prev;
                          }
                          return [...prev, ...valid];
                        });
                      }}
                      className="brand-input"
                    />
                    <p className="text-xs text-white/55 mt-1">{t("pd.customizationFilesHelp")}</p>
                    {customFileError && (
                      <p role="alert" data-testid="product-customization-error" className="text-red-300 text-sm mt-2">
                        {customFileError}
                      </p>
                    )}
                    {customFiles.length > 0 && (
                      <ul data-testid="product-customization-selected-files" className="mt-3 space-y-2">
                        {customFiles.map((file, index) => (
                          <li
                            key={`${file.name}-${index}`}
                            data-testid={`product-customization-file-${index}`}
                            className="flex items-center justify-between gap-3 border border-[#D4A53A]/15 px-3 py-2"
                          >
                            <span className="text-sm text-white/85 truncate">{file.name}</span>
                            <button
                              type="button"
                              data-testid={`product-customization-remove-file-${index}`}
                              onClick={() => setCustomFiles((prev) => prev.filter((_, i) => i !== index))}
                              aria-label={`${t("pd.customizationRemoveFile")} ${file.name}`}
                              className="text-red-300 text-xs uppercase tracking-[0.18em] hover:text-red-200"
                            >
                              {t("pd.customizationRemoveFile")} <X size={12} className="inline" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <label htmlFor="product-customization-notes" className="block text-[11px] uppercase tracking-[0.22em] text-[#D4A53A] mb-2">
                      {t("pd.customizationNotes")}
                    </label>
                    <textarea
                      id="product-customization-notes"
                      data-testid="product-customization-notes"
                      value={customNotes}
                      onChange={(e) => setCustomNotes(e.target.value)}
                      rows={3}
                      className="brand-input resize-none"
                      placeholder={t("pd.customizationNotesPlaceholder")}
                    />
                  </div>

                  {(hasDesign || hasReverse || nfcAvailable) && (
                    <div data-testid="product-addon-options" className="space-y-3 border border-[#D4A53A]/20 p-3">
                      <div className="text-[11px] uppercase tracking-[0.22em] text-[#D4A53A]">{t("common.options")}</div>
                      {hasDesign && (
                        <label className="flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={designAddon}
                              onChange={(e) => setDesignAddon(e.target.checked)}
                              data-testid="product-addon-design"
                            />
                            {t("common.design")}
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="text-[#D4A53A]">{formatPrice(designUnit)}</span>
                            {isTieredSchedule(designSchedule) && (
                              <button
                                type="button"
                                data-testid="product-addon-design-info"
                                aria-expanded={designTiersOpen}
                                aria-controls="design-discounts"
                                onClick={() => setDesignTiersOpen((v) => !v)}
                                className="h-6 w-6 flex items-center justify-center border border-[#D4A53A]/40 text-[#D4A53A]"
                              >
                                ⓘ
                              </button>
                            )}
                          </span>
                        </label>
                      )}
                      {designTiersOpen && hasDesign && isTieredSchedule(designSchedule) && (
                        <div id="design-discounts" role="table" aria-label="Quantity discounts" className="border border-[#D4A53A]/20 p-3">
                          <table className="w-full text-sm">
                            <tbody>
                              {scheduleTiers(designSchedule).map((tier, idx) => (
                                <tr key={idx} className="border-t border-[#D4A53A]/10">
                                  <td className="py-1 text-white/80">{tier.min_quantity ?? tier.min}–{tier.max_quantity ?? tier.max ?? "+"}</td>
                                  <td className="py-1 text-right text-[#D4A53A]">{formatPrice(tier.unit_price ?? tier.price ?? tier.amount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {hasReverse && (
                        <label className="flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={reverseAddon}
                              onChange={(e) => setReverseAddon(e.target.checked)}
                              data-testid="product-addon-reverse"
                            />
                            {t("common.reverseSidePrinting")}
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="text-[#D4A53A]">{formatPrice(reverseUnit)}</span>
                            {isTieredSchedule(reverseSchedule) && (
                              <button
                                type="button"
                                data-testid="product-addon-reverse-info"
                                aria-expanded={reverseTiersOpen}
                                aria-controls="reverse-discounts"
                                onClick={() => setReverseTiersOpen((v) => !v)}
                                className="h-6 w-6 flex items-center justify-center border border-[#D4A53A]/40 text-[#D4A53A]"
                              >
                                ⓘ
                              </button>
                            )}
                          </span>
                        </label>
                      )}
                      {reverseTiersOpen && hasReverse && isTieredSchedule(reverseSchedule) && (
                        <div id="reverse-discounts" role="table" aria-label="Quantity discounts" className="border border-[#D4A53A]/20 p-3">
                          <table className="w-full text-sm">
                            <tbody>
                              {scheduleTiers(reverseSchedule).map((tier, idx) => (
                                <tr key={idx} className="border-t border-[#D4A53A]/10">
                                  <td className="py-1 text-white/80">{tier.min_quantity ?? tier.min}–{tier.max_quantity ?? tier.max ?? "+"}</td>
                                  <td className="py-1 text-right text-[#D4A53A]">{formatPrice(tier.unit_price ?? tier.price ?? tier.amount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {nfcAvailable && (
                        <label className="flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={nfcEnabled}
                              onChange={(e) => setNfcEnabled(e.target.checked)}
                              data-testid="product-addon-nfc"
                            />
                            NFC
                          </span>
                          <span className="text-[#D4A53A]">{formatPrice(nfcUnit)}</span>
                        </label>
                      )}
                      <div data-testid="product-price-breakdown" className="border-t border-[#D4A53A]/15 pt-2 text-sm space-y-1">
                        {isQuoteRequired(product) ? (
                          <div className="font-bold">{t("common.priceUponRequest")}</div>
                        ) : (
                          <>
                            <div className="flex justify-between"><span>{t("common.base")}</span><span>{formatPrice(baseUnit)}</span></div>
                        {designAddon && <div className="flex justify-between"><span>{t("common.design")}</span><span>{formatPrice(designUnit)}</span></div>}
                        {reverseAddon && <div className="flex justify-between"><span>{t("common.reverseSidePrinting")}</span><span>{formatPrice(reverseUnit)}</span></div>}
                        {nfcEnabled && <div className="flex justify-between"><span>NFC</span><span>{formatPrice(nfcUnit)}</span></div>}
                        <div className="flex justify-between font-bold"><span>{t("common.total")} ({qty})</span><span>{formatPrice(selectedLineTotal)}</span></div>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                  <div role="status" data-testid="product-customization-notice" className="border border-[#D4A53A]/20 bg-[#0A4143]/60 p-3 text-xs text-white/75">
                    {t("pd.customizationPreviewNotice")}
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Quantity + buttons */}
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <div className="flex items-center border border-[#D4A53A]/40">
              <button onClick={() => setQty(Math.max(1, qty - 1))} data-testid="product-qty-dec" className="h-12 w-12 flex items-center justify-center text-white hover:text-[#D4A53A]">
                <Minus size={14} />
              </button>
              <input
              type="number"
              min={1}
              max={1000}
              value={qty}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === "") {
                  setQty(1);
                  return;
                }
                const next = Number(raw);
                if (Number.isInteger(next) && next >= 1 && next <= 1000) {
                  setQty(next);
                }
              }}
              onBlur={(e) => {
                const next = Number(e.target.value);
                if (!Number.isInteger(next) || next < 1) setQty(1);
                else if (next > 1000) setQty(1000);
              }}
              data-testid="product-qty"
              className="w-12 text-center text-white bg-transparent border-0 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
              <button onClick={() => setQty(qty + 1)} data-testid="product-qty-inc" className="h-12 w-12 flex items-center justify-center text-white hover:text-[#D4A53A]">
                <Plus size={14} />
              </button>
            </div>
            <button onClick={handleAdd} disabled={!product.inStock} data-testid="product-add-to-cart" className="btn-gold flex-1 min-w-[180px] justify-center disabled:opacity-40">
              <ShoppingBag size={16} /> {t("common.addToCart")}
            </button>
            <button onClick={handleBuyNow} disabled={!product.inStock} data-testid="product-buy-now" className="btn-ghost-gold flex-1 min-w-[140px] justify-center disabled:opacity-40">
              {t("common.buyNow")}
            </button>
          </div>

          {/* Perks */}
          <div className="grid grid-cols-3 gap-3 mt-8 border-t border-[#D4A53A]/15 pt-7">
            {[
              { icon: Truck, t: t("pd.freeShip") },
              { icon: ShieldCheck, t: t("pd.warranty") },
              { icon: Repeat, t: t("pd.returns") },
            ].map((p) => (
              <div key={p.t} className="flex items-center gap-2">
                <p.icon size={16} className="text-[#D4A53A]" />
                <div className="text-xs text-white/70">{p.t}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tabs */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-12 border-t border-[#D4A53A]/15">
        <div className="flex flex-wrap gap-8 border-b border-[#D4A53A]/15 mb-8">
          {[
            { id: "description", l: t("pd.description") },
            { id: "specs", l: t("pd.specs") },
            /* { id: "reviews", l: `${t("pd.reviews")} (${REVIEWS.length})` }, */
          ].map((tab2) => (
            <button
              key={tab2.id}
              onClick={() => setTab(tab2.id)}
              data-testid={`product-tab-${tab2.id}`}
              className={`pb-4 text-xs uppercase tracking-[0.22em] border-b-2 -mb-px transition ${
                tab === tab2.id ? "border-[#D4A53A] text-[#D4A53A]" : "border-transparent text-white/65 hover:text-white"
              }`}
            >
              {tab2.l}
            </button>
          ))}
        </div>

        {tab === "description" && (
          <div className="max-w-3xl text-white/80 leading-relaxed space-y-4">
            <p>{localizedText(product.description, lang)}</p>
          </div>
        )}

        {tab === "specs" && (
          <div className="max-w-3xl">
            <table className="w-full text-sm">
              <tbody>
            {[
              [t("pd.materialOptions"), product.materials.join(", ")],
              [t("pd.availableColors"), colorValues.map((c) => colorLabel(c, lang)).join(", ")],
              [t("common.dimensions"), product.dimensions],
              [t("pd.printTechnology"), product.material === "Resin" ? "MSLA Resin" : "FDM"],
              [t("pd.layerHeight"), "100 μm"],
              [t("pd.finish"), "Sanded · UV satin coat"],
            ].map(([k, v]) => (
                  <tr key={k} className="border-b border-[#D4A53A]/10">
                    <td className="py-3 text-[#D4A53A] uppercase tracking-[0.18em] text-xs w-1/3">{k}</td>
                    <td className="py-3 text-white/85">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Review UI temporarily hidden
        {tab === "reviews" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-1 border border-[#D4A53A]/20 p-7">
              <div className="font-heading text-6xl font-black text-[#D4A53A]">{product.rating}</div>
              <div className="flex items-center gap-1 mt-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star key={i} size={14} className="fill-[#D4A53A] text-[#D4A53A]" />
                ))}
              </div>
              <p className="text-white/65 text-sm mt-2">{product.reviews} {t("common.reviews")}.</p>
            </div>
            <div className="lg:col-span-2 space-y-5">
              {REVIEWS.map((r) => (
                <div key={r.id} className="border border-[#D4A53A]/15 p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-heading font-bold text-white">{r.name}</div>
                      <div className="text-xs text-white/55 mt-0.5">{r.date}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} size={12} className={i < r.rating ? "fill-[#D4A53A] text-[#D4A53A]" : "text-white/25"} />
                      ))}
                    </div>
                  </div>
                  <div className="font-heading text-white mt-3">{r.title}</div>
                  <p className="text-white/75 text-sm leading-relaxed mt-1.5">{r.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}
        */}
      </section>

      <style>{`
        .brand-input { width: 100%; background: #0A4143; border: 1px solid rgba(212,165,58,0.25); color: #fff; padding: 12px 14px; font-size: 14px; }
        .brand-input:focus { outline: none; border-color: #D4A53A; box-shadow: 0 0 0 1px rgba(212,165,58,0.4); }
      `}</style>

      {/* Related */}
      {related.length > 0 && (        <section className="max-w-7xl mx-auto px-6 lg:px-10 py-12">
          <div className="flex items-end justify-between mb-10">
            <h2 className="font-heading font-black text-2xl lg:text-4xl text-white">{t("pd.youMayLike")}</h2>
            <Link to="/shop" className="text-sm uppercase tracking-[0.22em] text-[#D4A53A] hover:text-white">
              {t("common.shopAll")}
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {related.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
    </div>
  );
};

export default ProductDetail;
