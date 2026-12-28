export function esTrazoCalle(path, nPuntos) {
  return Array.isArray(path) && path.length > Math.max(2, Number(nPuntos) || 0);
}

export function unirTrazos(tramos) {
  const out = [];
  for (const tramo of tramos || []) {
    if (!Array.isArray(tramo) || tramo.length < 2) return [];
    if (out.length) out.push(...tramo.slice(1));
    else out.push(...tramo);
  }
  return out;
}
