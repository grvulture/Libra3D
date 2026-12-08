import axios from "axios";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:8000";
const api = axios.create({ baseURL: API_BASE_URL, withCredentials: true });

export async function requestQuote(payload) {
  const response = await api.post("/api/quotes", payload);
  return response.data;
}
