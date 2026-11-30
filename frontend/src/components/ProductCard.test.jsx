import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { act } from "react-dom/test-utils";

jest.mock("../context/CartContext", () => ({ useCart: () => ({ addItem: jest.fn() }) }));
jest.mock("../context/LocaleContext", () => ({ useLocale: () => ({ t: (key) => key, formatPrice: (value) => value, lang: "en" }) }));
jest.mock("../hooks/useCategories", () => ({ useCategories: () => ({ data: [], isLoading: false, isError: false }) }));

import { ProductCard } from "./ProductCard";

describe("ProductCard color swatches", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("renders white and fallback swatches", () => {
    const product = { id: "p1", name: "Test", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: [], colors: ["WHITE", "UnknownColor"], images: ["x"], reviews: 5, rating: 4 };
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(<MemoryRouter><ProductCard product={product} /></MemoryRouter>);
    });
    const html = container.innerHTML.toLowerCase();
    expect(html).toContain("rgb(255, 255, 255)");
    expect(html).toContain("rgb(156, 163, 175)");
    expect(html).not.toContain("common.reviews");
  });
});
