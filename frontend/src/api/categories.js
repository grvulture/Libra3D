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
  const csrfToken = await ensureCsrfToken();
  const response = await api.post("/api/admin/categories", payload, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
  });
  return response.data;
}

export async function updateCategory(categoryId, payload) {
  const csrfToken = await ensureCsrfToken();
  const response = await api.patch(`/api/admin/categories/${encodeURIComponent(categoryId)}`, payload, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
  });
  return response.data;
}


export async function deleteCategory(categoryId) {
  const csrfToken = await ensureCsrfToken();
  const response = await api.delete(`/api/admin/categories/${encodeURIComponent(categoryId)}`, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
  });
  return response.data;
}

export async function suggestCategoryTranslation(text, sourceLang, targetLang) {
  const csrfToken = await ensureCsrfToken();
  const response = await api.post("/api/admin/translate/suggest", {
    text,
    source_lang: sourceLang,
    target_lang: targetLang,
  }, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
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

export async function fetchCategoryUploadSignature() {
  const csrfToken = await ensureCsrfToken();
  const response = await api.post("/api/admin/categories/upload-signature", null, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
  });
  return response.data;
}

export async function uploadCategoryImageDirect(file) {
  const signature = await fetchCategoryUploadSignature();
  const formData = new FormData();
  formData.append("file", file);
  formData.append("api_key", signature.api_key);
  formData.append("timestamp", signature.timestamp);
  formData.append("signature", signature.signature);
  formData.append("folder", signature.folder);
  formData.append("public_id", signature.public_id);
  const response = await fetch(signature.upload_url, {
    method: "POST",
    body: formData,
  });
  if (!response.ok) {
    throw new Error("Cloudinary upload failed");
  }
  const result = await response.json();
  if (!result.secure_url || !result.public_id) {
    throw new Error("Invalid Cloudinary response");
  }
  return { url: result.secure_url, public_id: result.public_id };
}

export { API_BASE_URL };
