export function catalogStatusText(whatsapp) {
  if (!whatsapp?.connected) return null;
  if (whatsapp.catalogId) return "Catálogo conectado";
  if (whatsapp.catalogSyncError) return whatsapp.catalogSyncError;
  return "Catálogo pendiente";
}

export function catalogSyncLabel(status) {
  if (status === "connected") return "Catálogo conectado";
  if (status === "skipped") return "Sin número";
  return "No se pudo conectar";
}
