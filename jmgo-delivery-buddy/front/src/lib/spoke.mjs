const SPOKE_PKG = "com.underwood.route_optimiser";
const SPOKE_STORE = `https://play.google.com/store/apps/details?id=${SPOKE_PKG}`;

export function enlaceSpoke({ lat, lng, address, ua = "" } = {}) {
  const a = Number(lat);
  const b = Number(lng);
  const hasPoint = Number.isFinite(a) && Number.isFinite(b) && !(a === 0 && b === 0);
  const q = encodeURIComponent(String(address || "").trim() || (hasPoint ? `${a},${b}` : ""));
  if (!q) return "";
  const point = hasPoint ? `${a},${b}` : "0,0";
  // shortcut: Spoke no documenta deep link de una parada; intent Android abre la app, iOS usa geo:
  if (/Android/i.test(ua)) {
    return `intent://${point}?q=${q}#Intent;scheme=geo;package=${SPOKE_PKG};S.browser_fallback_url=${encodeURIComponent(SPOKE_STORE)};end`;
  }
  return `geo:${point}?q=${q}`;
}
