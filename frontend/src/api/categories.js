import axios from "axios";
import { fetchCsrfToken } from "./auth";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:8000";

const api = axios.create({ baseURL: API_BASE_URL, withCredentials: true });

const readCookie = (name) => {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
};

const ensureCsrfToken = async () => {
  if (readCookie("libra3d_csrf")) return readCookie("libra3d_csrf");
  return fetchCsrfToken();
};

export async function fetchCategories() {
  const response = await api.get("/api/categories");
  return response.data;
}

export async function fetchCategory(categoryId) {
  const response = await api.get(`/api/categories/${encodeURIComponent(categoryId)}`);
  return response.data;
}

export async function createCategory(payload) {
  const response = await api.post("/api/admin/categories", payload);
  return response.data;
}

export async function updateCategory(categoryId, payload) {
  const response = await api.patch(`/api/admin/categories/${encodeURIComponent(categoryId)}`, payload);
  return response.data;
}

export async function suggestCategoryTranslation(text, sourceLang, targetLang) {
  const response = await api.post("/api/admin/translate/suggest", {
    text,
    source_lang: sourceLang,
    target_lang: targetLang,
  });
  return response.data;
}

export async function uploadCategoryImage(file) {
  const csrfToken = await ensureCsrfToken();
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post("/api/admin/categories/upload-image", formData, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
  });
  return response.data;
}

export { API_BASE_URL };
