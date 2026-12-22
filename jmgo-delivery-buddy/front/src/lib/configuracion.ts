const FLAG_OCULTAR_EVIDENCIAS = "ocultar_evidencias_fotograficas";

type Fila = {
  identificador: string;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
};

let filas: Fila[] = [];
let carga: Promise<void> | null = null;

export function evidenciasOcultas() {
  const row = filas.find((item) => item.identificador === FLAG_OCULTAR_EVIDENCIAS);
  // shortcut: si el arranque no trajo la fila, las fotos siguen ocultas para no trabar el check-in
  if (!row) return true;
  return Boolean(row.activo);
}

export function cargarConfiguracion() {
  if (carga) return carga;
  carga = (async () => {
    try {
      const response = await fetch(`${import.meta.env["VITE_API_BASE_URL"]}/api/configuracion`);
      if (!response.ok) return;
      const body = (await response.json()) as { data?: Fila[] };
      if (Array.isArray(body.data)) filas = body.data;
    } catch {
      // se queda el default: evidencias ocultas
    }
  })();
  return carga;
}
