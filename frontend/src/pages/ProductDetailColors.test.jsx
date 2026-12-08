import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { act } from "react-dom/test-utils";

jest.mock("../context/CartContext", () => ({ useCart: () => ({ addItem: jest.fn(), setDrawerOpen: jest.fn() }) }));
jest.mock("../context/LocaleContext", () => ({ useLocale: () => ({ t: (key) => key, formatPrice: (value) => value, lang: "en" }) }));
jest.mock("../hooks/useCategories", () => ({ useCategories: () => ({ data: [], isLoading: false, isError: false }) }));
jest.mock("../hooks/useProducts", () => ({
  useProducts: () => ({
    data: [
      { id: "red", name: "Red Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["Red"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 },
      { id: "ws", name: "Whitespace Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["  ReD  "], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 },
      { id: "white", name: "White Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["Black", "White"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 },
      { id: "css", name: "CSS Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["#ff0000"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 },
      { id: "unknown", name: "Unknown Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["UnknownColor"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 },
      { id: "many", name: "Many Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["24+"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 },
      { id: "mixed", name: "Mixed Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["Petrol, Ivory", "24+"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 },
    ],
    isLoading: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

import ProductDetail from "./ProductDetail";

const renderProduct = (id) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[`/product/${id}`]}>
        <Routes><Route path="/product/:id" element={<ProductDetail />} /></Routes>
      </MemoryRouter>
    );
  });
  return container;
};

describe("ProductDetail colors (en)", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("renders standardized English color as its actual color", () => {
    const container = renderProduct("red");
    const swatch = container.querySelector('[data-testid="product-color-Red"]');
    expect(swatch).not.toBeNull();
    expect(swatch.getAttribute("style")).toContain("rgb(255, 0, 0)");
    expect(swatch.getAttribute("title")).toBe("Red");
    expect(swatch.getAttribute("aria-label")).toBe("Red");
  });

  it("handles capitalization and whitespace", () => {
    const container = renderProduct("ws");
    const swatch = container.querySelector('[data-testid="product-color-ReD"]');
    expect(swatch).not.toBeNull();
    expect(swatch.getAttribute("style")).toContain("rgb(255, 0, 0)");
  });

  it("keeps white distinguishable with a border", () => {
    const container = renderProduct("white");
    const swatch = container.querySelector('[data-testid="product-color-White"]');
    expect(swatch).not.toBeNull();
    expect(swatch.className).toContain("border-gray-300");
  });

  it("supports valid CSS color values", () => {
    const container = renderProduct("css");
    const swatch = container.querySelector('[data-testid="product-color-#ff0000"]');
    expect(swatch).not.toBeNull();
    expect(swatch.getAttribute("style")).toContain("rgb(255, 0, 0)");
  });

  it("uses a clear fallback for unknown colors", () => {
    const container = renderProduct("unknown");
    const swatch = container.querySelector('[data-testid="product-color-UnknownColor"]');
    expect(swatch).not.toBeNull();
    expect(swatch.getAttribute("style")).toContain("rgb(156, 163, 175)");
  });

  it("treats 24+ as a special marker and shows a message", () => {
    const container = renderProduct("many");
    expect(container.querySelector('[data-testid="product-color-24+"]')).toBeNull();
    const message = container.querySelector('[data-testid="product-colors-many"]');
    expect(message).not.toBeNull();
    expect(message.textContent).toBe("pd.colorsMany");
  });

  it("parses comma-separated colors and still shows the message", () => {
    const container = renderProduct("mixed");
    expect(container.querySelector('[data-testid="product-color-Petrol"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="product-color-Ivory"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="product-color-24+"]')).toBeNull();
    expect(container.querySelector('[data-testid="product-colors-many"]')).not.toBeNull();
  });
});
