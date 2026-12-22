import { authHeader, parseApiError } from "./api-error.mjs";

const TOKEN_KEY = "mm-repartidor-token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const auth = authHeader(getToken());
  if (auth.Authorization) headers.set("Authorization", auth.Authorization);
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${import.meta.env["VITE_API_BASE_URL"]}${path}`, {
    ...init,
    headers,
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 401) {
    clearToken();
    if (location.pathname !== "/login") location.assign("/login");
  }
  if (!response.ok) throw parseApiError(response.status, body);
  return body.data;
}

export async function login(usuario: string, contrasena: string) {
  const id = usuario.trim();
  const credencial = id.includes("@") ? { email: id } : { codigo_repartidor: id };
  const response = await fetch(`${import.meta.env["VITE_API_BASE_URL"]}/api/repartidores/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...credencial, contrasena }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw parseApiError(response.status, body);
  const token = body.data.token;
  localStorage.setItem(TOKEN_KEY, token);
  return body.data;
}
