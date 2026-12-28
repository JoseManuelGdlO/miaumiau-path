export type DireccionPartes = {
  calle: string;
  colonia: string;
  numero: string;
  referencias: string;
};

export const PARTES_VACIAS: DireccionPartes = { calle: "", colonia: "", numero: "", referencias: "" };

export function partesDe(raw?: Partial<DireccionPartes> | null): DireccionPartes {
  return {
    calle: String(raw?.calle || "").trim().slice(0, 120),
    colonia: String(raw?.colonia || "").trim().slice(0, 120),
    numero: String(raw?.numero || "").trim().slice(0, 20),
    referencias: String(raw?.referencias || "").trim().slice(0, 200),
  };
}

export function hayPartes(partes: DireccionPartes) {
  return Boolean(partes.calle || partes.colonia || partes.numero || partes.referencias);
}

export function faltaDireccion(partes: DireccionPartes, codigoPostal: string) {
  if (!partes.calle.trim()) return "Escribe la calle.";
  if (!partes.numero.trim()) return "Escribe el número.";
  if (!partes.colonia.trim()) return "Escribe la colonia o el fraccionamiento.";
  if (String(codigoPostal || "").replace(/\D/g, "").length !== 5) {
    return "Agrega el código postal de 5 dígitos para ubicar la casa.";
  }
  return "";
}

export function busquedaDe(escrita: string, partes: DireccionPartes, codigoPostal: string, ciudad?: string, estado?: string) {
  const calleNum = [partes.calle, partes.numero].filter(Boolean).join(" ");
  const cp = String(codigoPostal || "").match(/\d{5}/)?.[0] || "";
  return [cp, partes.colonia, calleNum || escrita.trim(), ciudad, estado, "México"].filter(Boolean).join(", ");
}

export function partesDePlace(components?: Array<{ types: string[]; long_name: string }>) {
  const de = (tipo: string) => components?.find((c) => c.types.includes(tipo))?.long_name || "";
  return {
    calle: de("route"),
    numero: de("street_number"),
    colonia: de("neighborhood") || de("sublocality_level_1") || de("sublocality") || de("administrative_area_level_3"),
  };
}

export function ocultaDireccion(texto: string, ocultas?: string[] | null) {
  const clave = texto.trim().toLowerCase();
  return (ocultas || []).some((item) => String(item || "").trim().toLowerCase() === clave);
}
