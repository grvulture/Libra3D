export function localizedText(value, lang = "en") {
  if (value && typeof value === "object") {
    return value[lang] || value.en || value.el || "";
  }
  return value == null ? "" : String(value);
}
