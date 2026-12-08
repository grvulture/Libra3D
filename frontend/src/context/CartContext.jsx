import { resolveUnitPrice, productBaseSchedule, productPricing, resolveCartItemUnitPrice } from "../utils/pricing";
import React, { createContext, useContext, useState, useMemo, useCallback, useEffect } from "react";

const CartContext = createContext(null);
const STORAGE_KEY = "3dlibra_cart_v1";

export const useCart = () => useContext(CartContext);

export const CartProvider = ({ children }) => {
  const [items, setItems] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items]);

  const addItem = useCallback((product, qty = 1, color = null, options = {}) => {
    setItems((prev) => {
      const key = `${product.id}__${color || product.colors[0]}`;
      const existing = prev.find((p) => p.key === key);
      if (existing) {
        return prev.map((p) => (p.key === key ? { ...p, qty: p.qty + qty } : p));
      }
      return [
        ...prev,
        {
          key,
          id: product.id,
          name: product.name,
          price: product.price,
          priceSchedule: productBaseSchedule(product),
          productPricing: productPricing(product),
          addons: {
            design: Boolean(options.design || options.design_service),
            reverse: Boolean(options.reverse || options.reverse_side || options.reverse_side_printing),
            nfc: Boolean(options.nfc || options.nfc_enabled),
          },
          quote: Boolean(product.price_on_request || product.quote_required || product.price_upon_request),
          nfcAvailable: Boolean(product.nfcAvailable || product.nfc_available || (product.nfc && product.nfc.available)),
          nfcPrice: product.nfcPrice ?? product.nfc_price ?? (product.nfc && product.nfc.price) ?? 0.5,
          image: product.images[0],
          material: product.material,
          color: color || product.colors[0],
          qty,
        },
      ];
    });
    setDrawerOpen(true);
  }, []);

  const updateQty = useCallback((key, qty) => {
    setItems((prev) =>
      prev
        .map((p) => (p.key === key ? { ...p, qty: Math.max(0, qty) } : p))
        .filter((p) => p.qty > 0)
    );
  }, []);

  const removeItem = useCallback((key) => {
    setItems((prev) => prev.filter((p) => p.key !== key));
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const subtotal = useMemo(
    () => items.reduce((sum, p) => {
      const baseLine = resolveCartItemUnitPrice(p) * p.qty;
      const designFee = (p.addons && p.addons.design) ? resolveUnitPrice(p.productPricing && p.productPricing.design, p.qty, 0) : 0;
      return sum + baseLine + designFee;
    }, 0),
    [items]
  );
  const totalCount = useMemo(() => items.reduce((s, p) => s + p.qty, 0), [items]);

  const lineTotalFor = (item) => resolveCartItemUnitPrice(item) * item.qty;
  const value = {
    items,
    drawerOpen,
    setDrawerOpen,
    addItem,
    updateQty,
    removeItem,
    clearCart,
    subtotal,
    lineTotalFor,
    totalCount,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};
