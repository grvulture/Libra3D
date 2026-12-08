// Product color helpers: parsing, normalization, swatch resolution, and localization.
import { COLORS } from "../data/products";
import { TRANSLATIONS } from "../data/translations";

const STANDARD_COLORS = [
  { hex: "#FF0000", labelKey: "color.red", names: ["red", "κόκκινο", "κοκκινο"] },
  { hex: "#008000", labelKey: "color.green", names: ["green", "πράσινο", "πρασινο"] },
  { hex: "#0000FF", labelKey: "color.blue", names: ["blue", "μπλε"] },
  { hex: "#FFFF00", labelKey: "color.yellow", names: ["yellow", "κίτρινο", "κιτρινο"] },
  { hex: "#FFA500", labelKey: "color.orange", names: ["orange", "πορτοκαλί", "πορτοκαλι"] },
  { hex: "#800080", labelKey: "color.purple", names: ["purple", "μωβ"] },
  { hex: "#FFC0CB", labelKey: "color.pink", names: ["pink", "ροζ"] },
  { hex: "#A52A2A", labelKey: "color.brown", names: ["brown", "καφέ", "καφε"] },
  { hex: "#000000", labelKey: "color.black", names: ["black", "μαύρο", "μαυρο"] },
  { hex: "#FFFFFF", labelKey: "color.white", names: ["white", "λευκό", "λευκο", "άσπρο", "ασπρο"] },
  { hex: "#808080", labelKey: "color.gray", names: ["gray", "grey", "γκρι", "γκρίζο", "γκριζο"] },
  { hex: "#D3D3D3", labelKey: "color.silver", names: ["silver", "ασημί", "ασημι"] },
  { hex: "#00FFFF", labelKey: "color.cyan", names: ["cyan", "κυανό", "κυανο"] },
  { hex: "#FF00FF", labelKey: "color.magenta", names: ["magenta", "ματζέντα", "ματζεντα"] },
  ...(COLORS || []).map((color) => {
    const labelKey = `color.${String(color.name || "").toLowerCase()}`;
    const greek = (TRANSLATIONS?.el || {})[labelKey];
    const names = [String(color.name || "").toLowerCase()];
    if (greek) names.push(String(greek).toLowerCase());
    return { hex: color.hex, labelKey, names };
  }),
];

const COLOR_LOOKUP = {};
for (const entry of STANDARD_COLORS) {
  for (const name of entry.names) {
    const key = String(name || "").trim().toLowerCase();
    if (key && !COLOR_LOOKUP[key]) COLOR_LOOKUP[key] = entry;
  }
}

// Light/dark variants for every known color.
const VARIANTS = [
  { en: "Light", el: "Ανοιχτό", delta: 0.22 },
  { en: "Dark", el: "Σκούρο", delta: -0.22 },
];

const hexToHsl = (hex) => {
  const clean = String(hex || "").trim().replace(/^#/, "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return { h, s, l };
};

const hslToHex = (h, s, l) => {
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let r; let g; let b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (x) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

const adjustLightness = (hex, delta) => {
  const { h, s, l } = hexToHsl(hex);
  return hslToHex(h, s, Math.min(1, Math.max(0, l + delta)));
};

for (const base of STANDARD_COLORS) {
  for (const variant of VARIANTS) {
    const hex = adjustLightness(base.hex, variant.delta);
    const baseEn = (TRANSLATIONS?.en || {})[base.labelKey] || base.labelKey;
    const baseEl = (TRANSLATIONS?.el || {})[base.labelKey] || base.labelKey;
    const entry = {
      hex,
      labelKey: null,
      baseLabelKey: base.labelKey,
      variantPrefixKey: variant.en === "Light" ? "color.light" : "color.dark",
      names: [],
    };
    const names = [
      `${variant.en} ${baseEn}`,
      `${variant.el} ${baseEl}`,
      `${variant.en}${baseEn}`.replace(/\\s+/g, ""),
    ];
    for (const name of names) {
      const key = String(name).trim().toLowerCase();
      if (key && !COLOR_LOOKUP[key]) {
        COLOR_LOOKUP[key] = entry;
        entry.names.push(name);
      }
    }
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

const translateColor = (key, lang) => {
  const dict = TRANSLATIONS?.[lang] || TRANSLATIONS?.en || {};
  return dict[key] || TRANSLATIONS?.en?.[key] || key;
};

export const colorLabel = (value, lang = "en") => {
  const entry = lookupColor(value);
  if (entry) {
    if (entry.labelKey) return translateColor(entry.labelKey, lang);
    if (entry.baseLabelKey && entry.variantPrefixKey) {
      return `${translateColor(entry.variantPrefixKey, lang)} ${translateColor(entry.baseLabelKey, lang)}`;
    }
  }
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
