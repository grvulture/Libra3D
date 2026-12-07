// Product color helpers: parsing, normalization, swatch resolution, and localization.
import { COLORS } from "../data/products";

const STANDARD_COLORS = [
  { hex: "#FF0000", labels: { en: "Red", el: "Κόκκινο" }, names: ["red", "κόκκινο", "κοκκινο"] },
  { hex: "#008000", labels: { en: "Green", el: "Πράσινο" }, names: ["green", "πράσινο", "πρασινο"] },
  { hex: "#0000FF", labels: { en: "Blue", el: "Μπλε" }, names: ["blue", "μπλε"] },
  { hex: "#FFFF00", labels: { en: "Yellow", el: "Κίτρινο" }, names: ["yellow", "κίτρινο", "κιτρινο"] },
  { hex: "#FFA500", labels: { en: "Orange", el: "Πορτοκαλί" }, names: ["orange", "πορτοκαλί", "πορτοκαλι"] },
  { hex: "#800080", labels: { en: "Purple", el: "Μωβ" }, names: ["purple", "μωβ"] },
  { hex: "#FFC0CB", labels: { en: "Pink", el: "Ροζ" }, names: ["pink", "ροζ"] },
  { hex: "#A52A2A", labels: { en: "Brown", el: "Καφέ" }, names: ["brown", "καφέ", "καφε"] },
  { hex: "#000000", labels: { en: "Black", el: "Μαύρο" }, names: ["black", "μαύρο", "μαυρο"] },
  { hex: "#FFFFFF", labels: { en: "White", el: "Λευκό" }, names: ["white", "λευκό", "λευκο", "άσπρο", "ασπρο"] },
  { hex: "#808080", labels: { en: "Gray", el: "Γκρι" }, names: ["gray", "grey", "γκρι", "γκρίζο", "γκριζο"] },
  { hex: "#00FFFF", labels: { en: "Cyan", el: "Κυανό" }, names: ["cyan", "κυανό", "κυανο"] },
  { hex: "#FF00FF", labels: { en: "Magenta", el: "Ματζέντα" }, names: ["magenta", "ματζέντα", "ματζεντα"] },
];

const BRAND_COLORS = (COLORS || []).map((color) => ({
  hex: color.hex,
  labels: { en: color.name, el: color.name },
  names: [String(color.name || "").toLowerCase()],
}));

const COLOR_LOOKUP = {};
for (const entry of [...STANDARD_COLORS, ...BRAND_COLORS]) {
  for (const name of entry.names) {
    const key = String(name || "").trim().toLowerCase();
    if (key && !COLOR_LOOKUP[key]) COLOR_LOOKUP[key] = entry;
  }
}

export const parseProductColors = (value) => {
  const source = Array.isArray(value) ? value : value == null ? [] : [value];
  const result = [];
  for (const item of source) {
    if (item == null) continue;
    String(item)
      .split(",")
      .forEach((part) => {
        const trimmed = part.trim();
        if (trimmed) result.push(trimmed);
      });
  }
  return result;
};

export const isManyColorsValue = (value) => String(value || "").trim() === "24+";

export const getNamedProductColors = (value) =>
  parseProductColors(value).filter((color) => !isManyColorsValue(color));

export const hasManyColors = (value) => parseProductColors(value).some(isManyColorsValue);

export const lookupColor = (value) => {
  const trimmed = String(value || "").trim();
  if (!trimmed) return null;
  return COLOR_LOOKUP[trimmed.toLowerCase()] || null;
};

export const isValidCssColor = (value) => {
  const trimmed = String(value || "").trim();
  if (!trimmed) return false;
  if (typeof document !== "undefined") {
    const probe = document.createElement("div");
    probe.style.color = "";
    probe.style.color = trimmed;
    return probe.style.color !== "";
  }
  return /^#(?:[0-9a-f]{3,8})$/i.test(trimmed) || /^(rgb|rgba|hsl|hsla)\(/i.test(trimmed);
};

export const colorHex = (value) => {
  const entry = lookupColor(value);
  if (entry) return entry.hex;
  const trimmed = String(value || "").trim();
  if (isValidCssColor(trimmed)) return trimmed;
  return "#9CA3AF";
};

export const colorLabel = (value, lang = "en") => {
  const entry = lookupColor(value);
  if (entry) return entry.labels?.[lang] || entry.labels?.en || String(value || "").trim();
  return String(value || "").trim();
};

export default {
  parseProductColors,
  isManyColorsValue,
  getNamedProductColors,
  hasManyColors,
  lookupColor,
  isValidCssColor,
  colorHex,
  colorLabel,
  COLOR_LOOKUP,
};
