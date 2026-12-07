import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { act } from "react-dom/test-utils";
import { TRANSLATIONS } from "../data/translations";

jest.mock("../context/CartContext", () => ({ useCart: () => ({ addItem: jest.fn(), setDrawerOpen: jest.fn() }) }));
jest.mock("../context/LocaleContext", () => ({ useLocale: () => ({ t: (key) => key, formatPrice: (value) => value, lang: "en" }) }));
jest.mock("../hooks/useCategories", () => ({ useCategories: () => ({ data: [], isLoading: false, isError: false }) }));
jest.mock("../hooks/useProducts", () => ({
  useProducts: () => ({
    data: [
      { id: "p1", name: "Test Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["White"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4, customizable: true },
      { id: "p2", name: "Plain Product", category: "home-decor", price: 10, inStock: true, material: "PLA", materials: ["PLA"], colors: ["White"], dimensions: "10mm", description: "Desc", images: ["x"], reviews: 5, rating: 4, customizable: false },
    ],
    isLoading: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

import ProductDetail from "./ProductDetail";

const renderProduct = (id = "p1") => {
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

const setInputValue = (element, value) => {
  const proto = element.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  act(() => {
    setter.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("ProductDetail customization", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("shows the switch only for customizable products", () => {
    const customizableContainer = renderProduct("p1");
    expect(customizableContainer.querySelector('[data-testid="product-customize-switch"]')).not.toBeNull();
    document.body.innerHTML = "";
    const plainContainer = renderProduct("p2");
    expect(plainContainer.querySelector('[data-testid="product-customize-switch"]')).toBeNull();
    expect(plainContainer.querySelector('[data-testid="product-customization-form"]')).toBeNull();
  });

  it("keeps the form hidden by default and reveals it when enabled", () => {
    const container = renderProduct("p1");
    expect(container.querySelector('[data-testid="product-customization-form"]')).toBeNull();
    const sw = container.querySelector('[data-testid="product-customize-switch"]');
    act(() => { sw.click(); });
    expect(container.querySelector('[data-testid="product-customization-form"]')).not.toBeNull();
  });

  it("preserves text and notes when toggling", () => {
    const container = renderProduct("p1");
    const sw = container.querySelector('[data-testid="product-customize-switch"]');
    act(() => { sw.click(); });
    const text = container.querySelector('[data-testid="product-customization-text"]');
    const notes = container.querySelector('[data-testid="product-customization-notes"]');
    setInputValue(text, "hello text");
    setInputValue(notes, "hello notes");
    act(() => { sw.click(); });
    expect(container.querySelector('[data-testid="product-customization-form"]')).toBeNull();
    act(() => { sw.click(); });
    expect(container.querySelector('[data-testid="product-customization-text"]').value).toBe("hello text");
    expect(container.querySelector('[data-testid="product-customization-notes"]').value).toBe("hello notes");
  });

  it("selects and removes files", () => {
    const container = renderProduct("p1");
    const sw = container.querySelector('[data-testid="product-customize-switch"]');
    act(() => { sw.click(); });
    const input = container.querySelector('[data-testid="product-customization-files"]');
    const file1 = new File(["a"], "one.pdf", { type: "application/pdf" });
    const file2 = new File(["b"], "two.png", { type: "image/png" });
    act(() => {
      Object.defineProperty(input, "files", { value: [file1, file2], writable: false });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("one.pdf");
    expect(container.textContent).toContain("two.png");
    const remove = container.querySelector('[data-testid="product-customization-remove-file-0"]');
    act(() => { remove.click(); });
    expect(container.textContent).not.toContain("one.pdf");
    expect(container.textContent).toContain("two.png");
  });

  it("shows validation feedback for invalid files", () => {
    const container = renderProduct("p1");
    const sw = container.querySelector('[data-testid="product-customize-switch"]');
    act(() => { sw.click(); });
    const input = container.querySelector('[data-testid="product-customization-files"]');
    const bad = new File(["x"], "bad.exe", { type: "application/x-msdownload" });
    act(() => {
      Object.defineProperty(input, "files", { value: [bad], writable: false });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.querySelector('[data-testid="product-customization-error"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="product-customization-selected-files"]')).toBeNull();
  });

  it("shows the preview notice", () => {
    const container = renderProduct("p1");
    const sw = container.querySelector('[data-testid="product-customize-switch"]');
    act(() => { sw.click(); });
    const notice = container.querySelector('[data-testid="product-customization-notice"]');
    expect(notice).not.toBeNull();
    expect(notice.textContent).toBe("pd.customizationPreviewNotice");
  });

  it("keeps translations for both languages", () => {
    for (const lang of ["en", "el"]) {
      expect(TRANSLATIONS[lang]["pd.customize"]).toBeTruthy();
      expect(TRANSLATIONS[lang]["pd.customizationPreviewNotice"]).toBeTruthy();
      expect(TRANSLATIONS[lang]["pd.customizationText"]).toBeTruthy();
      expect(TRANSLATIONS[lang]["pd.customizationFiles"]).toBeTruthy();
      expect(TRANSLATIONS[lang]["pd.customizationNotes"]).toBeTruthy();
    }
  });

  it("preserves existing product page behavior", () => {
    const container = renderProduct("p1");
    expect(container.querySelector('[data-testid="product-title"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="product-add-to-cart"]')).not.toBeNull();
    expect(container.textContent).not.toContain("common.reviews");
  });
});
