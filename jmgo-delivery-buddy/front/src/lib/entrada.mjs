export const ENTRADA_KEY = "mm-entrada";

function normalizar(path) {
  if (!path || path === "/") return "/";
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

// Primera apertura sin token: login. Con token y sin haber pasado por la bienvenida
// en este proceso: bienvenida. Dentro de la misma sesión no se interrumpe la ruta.
export function entradaRepartidor({ token, visto, path }) {
  const ruta = normalizar(path);
  if (!token) return ruta === "/login" ? null : "/login";
  if (ruta === "/login" || (!visto && ruta !== "/")) return "/";
  return null;
}
