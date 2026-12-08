import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { act } from "react-dom/test-utils";

jest.mock("../context/CartContext", () => ({ useCart: () => ({ addItem: jest.fn(), setDrawerOpen: jest.fn() }) }));
jest.mock("../context/LocaleContext", () => ({ useLocale: () => ({ t: (key) => key, formatPrice: (value) => value, symbol: "€", lang: "en" }) }));
jest.mock("../hooks/useCategories", () => ({ useCategories: () => ({ data: [], isLoading: false, isError: false }) }));
jest.mock("../hooks/useProducts", () => ({
  useProducts: () => ({
    data: [
      {
        id: "p1",
        name: "Red Product",
        category: "home-decor",
        price: 10,
        inStock: true,
        material: "PLA",
        materials: ["PLA"],
        colors: ["Red", "  red  ", "BLUE", "Petrol, Ivory", "24+"],
        dimensions: "10mm",
        description: "Desc",
        images: ["x"],
        reviews: 5,
        rating: 4,
      },
      {
        id: "p2",
        name: "Green Product",
        category: "home-decor",
        price: 10,
        inStock: true,
        material: "PLA",
        materials: ["PLA"],
        colors: ["Green", "Yellow", "Orange", "Pink", "#ff0000", "UnknownColor", "Μαύρο", "Μπλε"],
        dimensions: "10mm",
        description: "Desc",
        images: ["x"],
        reviews: 5,
        rating: 4,
      },
      {
        id: "p3",
        name: "Greek Black Product",
        category: "home-decor",
        price: 10,
        inStock: true,
        material: "PLA",
        materials: ["PLA"],
        colors: ["Μαύρο"],
        dimensions: "10mm",
        description: "Desc",
        images: ["x"],
        reviews: 5,
        rating: 4,
      },
    ],
    isLoading: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

import Shop from "./Shop";

const renderShop = () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter>
        <Shop />
      </MemoryRouter>
    );
  });
  return container;
};

describe("Shop colors filter", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("shows more than five distinct colors from all products", () => {
    const container = renderShop();
    const colorButtons = container.querySelectorAll('[data-testid^="filter-color-"]');
    expect(colorButtons.length).toBeGreaterThan(5);
  });

  it("parses comma-separated colors and trims whitespace", () => {
    const container = renderShop();
    expect(container.querySelector('[data-testid="filter-color-Petrol"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="filter-color-Ivory"]')).not.toBeNull();
  });

  it("normalizes case so variants do not become separate options", () => {
    const container = renderShop();
    expect(container.querySelector('[data-testid="filter-color-Red"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="filter-color-red"]')).toBeNull();
    expect(container.querySelector('[data-testid="filter-color-  red  "]')).toBeNull();
  });

  it("does not show 24+ as an ordinary color", () => {
    const container = renderShop();
    expect(container.querySelector('[data-testid="filter-color-24+"]')).toBeNull();
  });

  it("uses localized hover tooltips for color filters", () => {
    const container = renderShop();
    const button = container.querySelector('[data-testid="filter-color-Red"]');
    expect(button).not.toBeNull();
    expect(button.getAttribute("title")).toBe("Red");
    expect(button.getAttribute("aria-label")).toBe("Red");
  });

  it("dedups colors stored in different languages", () => {
    const container = renderShop();
    expect(container.querySelector('[data-testid="filter-color-Black"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="filter-color-Μαύρο"]')).toBeNull();
    expect(container.querySelector('[data-testid="filter-color-Blue"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="filter-color-Μπλε"]')).toBeNull();
  });

  it("filters products when a color is stored in another language", () => {
    const container = renderShop();
    const button = container.querySelector('[data-testid="filter-color-Black"]');
    act(() => {
      button.click();
    });
    expect(container.querySelector('[data-testid="product-card-p3"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="product-card-p1"]')).toBeNull();
  });

  it("filters products by the selected color", () => {
    const container = renderShop();
    const button = container.querySelector('[data-testid="filter-color-Red"]');
    act(() => {
      button.click();
    });
    expect(container.querySelector('[data-testid="product-card-p1"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="product-card-p2"]')).toBeNull();
  });

  it("includes colors from the complete product set", () => {
    const container = renderShop();
    expect(container.querySelector('[data-testid="filter-color-Green"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="filter-color-#ff0000"]')).not.toBeNull();
  });
});
