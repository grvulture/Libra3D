import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";

jest.mock("../context/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" }, loading: false }) }));
jest.mock("../hooks/useProducts", () => ({
  useProducts: () => ({ data: [{ id: "p1", name: "Product", category: "first", price: 10, inStock: true, material: "PLA", images: ["x"] }], isLoading: false, isError: false, error: null, refetch: jest.fn() }),
}));
jest.mock("../hooks/useCategories", () => ({
  useCategories: () => ({ data: [{ id: "first", name: { en: "First", el: "Πρώτη" } }], isLoading: false, isError: false }),
}));
jest.mock("../context/LocaleContext", () => ({
  useLocale: () => ({ t: (key) => key, formatPrice: (value) => value, lang: "en" }),
}));
jest.mock("react-router-dom", () => ({
  Link: ({ children, to, ...props }) => <a href={to} {...props}>{children}</a>,
  MemoryRouter: ({ children }) => <div>{children}</div>,
  useLocation: () => ({ pathname: "/admin", state: null }),
}), { virtual: true });

import Admin from "./Admin";

describe("Admin dashboard category rendering", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("renders actual category name instead of translation key", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => { root.render(<Admin />); });
    expect(container.textContent).toContain("First");
    expect(container.textContent).not.toContain("cat.first");
  });
});
