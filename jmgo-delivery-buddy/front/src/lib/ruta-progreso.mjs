export function puntoValido(lat, lng) {
  if (lat == null || lng == null) return null;
  const a = Number(lat);
  const b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a === 0 && b === 0) return null;
  return { lat: a, lng: b };
}

export function mismoPunto(a, b, metros = 80) {
  if (!a || !b) return false;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const x = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) < metros;
}

export function destPedido(lat, lng, here) {
  const punto = puntoValido(lat, lng);
  if (!punto) return null;
  if (here && mismoPunto(punto, here)) return null;
  return punto;
}

export function rutaDeCalles(path) {
  return Array.isArray(path) && path.length > 2 ? path : [];
}

export function geojsonAPath(coords) {
  if (!Array.isArray(coords)) return [];
  const path = [];
  for (const pair of coords) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const lng = Number(pair[0]);
    const lat = Number(pair[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    path.push({ lat, lng });
  }
  return rutaDeCalles(path);
}

const destMemo = new Map();
const rutaMemo = new Map();

export function selloRuta(origen, destino) {
  if (!origen || !destino) return "";
  return `${origen.lat.toFixed(3)},${origen.lng.toFixed(3)}>${destino.lat.toFixed(5)},${destino.lng.toFixed(5)}`;
}

export function recordarDest(query, punto) {
  const key = String(query || "").trim().toLowerCase();
  if (key && punto) destMemo.set(key, punto);
}

export function destRecordado(query) {
  const key = String(query || "").trim().toLowerCase();
  return key ? destMemo.get(key) || null : null;
}

export async function pedirRutaCalles(origen, destino, httpGet = fetch) {
  if (!origen || !destino) return [];
  const sello = selloRuta(origen, destino);
  const hit = rutaDeCalles(rutaMemo.get(sello));
  if (hit.length) return hit;
  const url = `https://router.project-osrm.org/route/v1/driving/${origen.lng},${origen.lat};${destino.lng},${destino.lat}?overview=full&geometries=geojson`;
  const res = await httpGet(url);
  const data = typeof res.json === "function" ? await res.json() : res;
  const path = geojsonAPath(data?.routes?.[0]?.geometry?.coordinates);
  if (sello && path.length) rutaMemo.set(sello, path);
  return path;
}

export function splitRuta(path, here) {
  const linea = Array.isArray(path) ? path.filter((p) => puntoValido(p?.lat, p?.lng)) : [];
  if (!linea.length) return { hecho: [], falta: [] };
  if (!here) return { hecho: [], falta: linea };
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < linea.length; i += 1) {
    const d = (linea[i].lat - here.lat) ** 2 + (linea[i].lng - here.lng) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return {
    hecho: linea.slice(0, best + 1),
    falta: [here, ...linea.slice(best + 1)],
  };
}
