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

export async function fetchAdminProducts(params = {}) {
  const response = await api.get("/api/admin/products", { params });
  return response.data;
}

export async function createAdminProduct(payload) {
  const csrfToken = await ensureCsrfToken();
  const response = await api.post("/api/admin/products", payload, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
  });
  return response.data;
}

export async function updateAdminProduct(productId, payload) {
  const csrfToken = await ensureCsrfToken();
  const response = await api.patch(`/api/admin/products/${encodeURIComponent(productId)}`, payload, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
  });
  return response.data;
}


export async function deleteAdminProduct(productId) {
  const csrfToken = await ensureCsrfToken();
  const response = await api.delete(`/api/admin/products/${encodeURIComponent(productId)}`, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
  });
  return response.data;
}


export async function fetchProductUploadSignature() {
  const csrfToken = await ensureCsrfToken();
  const response = await api.post("/api/admin/products/upload-signature", null, {
    headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
  });
  return response.data;
}

export async function uploadProductImageDirect(file) {
  const signature = await fetchProductUploadSignature();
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
