import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { act } from "react-dom/test-utils";

jest.mock("../context/CartContext", () => ({ useCart: () => ({ addItem: jest.fn(), setDrawerOpen: jest.fn() }) }));
jest.mock("../context/LocaleContext", () => ({ useLocale: () => ({ t: (key) => key, formatPrice: (value) => value, lang: "en" }) }));
jest.mock("../hooks/useProducts", () => ({
  useProducts: () => ({ data: [{ id: "p1", name: "Test Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["White"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 }], isLoading: false, isError: false, error: null, refetch: jest.fn() }),
}));

import ProductDetail from "./ProductDetail";

describe("ProductDetail hidden rating/review UI", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("does not render rating or review UI", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <MemoryRouter initialEntries={["/product/p1"]}>
          <Routes><Route path="/product/:id" element={<ProductDetail />} /></Routes>
        </MemoryRouter>
      );
    });
    const text = container.textContent;
    expect(text).not.toContain("common.reviews");
    expect(text).not.toContain("pd.reviews");
    expect(container.innerHTML).not.toContain("product-tab-reviews");
  });
});
