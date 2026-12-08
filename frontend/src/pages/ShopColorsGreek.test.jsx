import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { act } from "react-dom/test-utils";

jest.mock("../context/CartContext", () => ({ useCart: () => ({ addItem: jest.fn(), setDrawerOpen: jest.fn() }) }));
jest.mock("../context/LocaleContext", () => ({ useLocale: () => ({ t: (key) => key, formatPrice: (value) => value, symbol: "€", lang: "el" }) }));
jest.mock("../hooks/useCategories", () => ({ useCategories: () => ({ data: [], isLoading: false, isError: false }) }));
jest.mock("../hooks/useProducts", () => ({
  useProducts: () => ({
    data: [
      { id: "p1", name: "Red Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["Red", "Petrol, Ivory"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 },
      { id: "p3", name: "Greek Black Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["Μαύρο"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4 },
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

describe("Shop colors filter (el)", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("uses localized hover tooltips for color filters", () => {
    const container = renderShop();
    const button = container.querySelector('[data-testid="filter-color-Black"]');
    expect(button).not.toBeNull();
    expect(button.getAttribute("title")).toBe("Μαύρο");
    expect(button.getAttribute("aria-label")).toBe("Μαύρο");
  });
});
