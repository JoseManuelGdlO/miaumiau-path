import { Camera, Check, ChevronLeft, Send, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";
import { takeReceiptPhoto } from "@/lib/camera";

export type TipoEvidencia = "odometro" | "combustible";

type Estado = "por-enviar" | "esperando" | "validada" | "rechazada" | "revision";

type Foto = {
  dataUrl?: string | undefined;
  url?: string | null;
  estado: Estado;
  motivo?: string | null;
  alertas?: { codigo: string; mensaje: string }[];
  fechaCaptura?: string | null;
  kilometraje?: number | null;
  odometro_tablero?: number | null;
  odometro_ticket?: number | null;
  costo_mxn?: number | null;
  litros?: number | null;
};

export type EvidenciaServidor = {
  estado: "validada" | "rechazada" | "revision";
  motivo: string | null;
  alertas?: { codigo: string; mensaje: string }[];
  fechaCaptura?: string | null;
  fechaRecepcion?: string | null;
  fechaCapturaOrigen?: "cliente" | "recepcion" | null;
  kilometraje: number | null;
  odometro_tablero?: number | null;
  odometro_ticket?: number | null;
  costo_mxn: number | null;
  litros: number | null;
  url: string | null;
};

const clave = (tipo: TipoEvidencia) => `mm-evidencia-${tipo}`;

function leer(tipo: TipoEvidencia): Foto | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(clave(tipo));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Foto>;
    if (typeof parsed.dataUrl !== "string" || parsed.estado !== "por-enviar") return null;
    return {
      dataUrl: parsed.dataUrl,
      estado: "por-enviar",
      fechaCaptura: typeof parsed.fechaCaptura === "string" ? parsed.fechaCaptura : null,
    };
  } catch {
    return null;
  }
}

function desdeServidor(row: EvidenciaServidor | null | undefined, dataUrl?: string): Foto | null {
  if (!row) return null;
  return { ...row, dataUrl };
}

function jpegChico(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1600;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la foto"));
    };
    img.src = url;
  });
}

function srcDe(foto: Foto) {
  if (foto.dataUrl) return foto.dataUrl;
  if (!foto.url) return "";
  if (foto.url.startsWith("http")) return foto.url;
  return `${import.meta.env["VITE_API_BASE_URL"] || ""}${foto.url}`;
}

export function EvidenciaFoto({
  tipo,
  titulo,
  texto,
  servidor,
  cargando = false,
  onGuardada,
}: {
  tipo: TipoEvidencia;
  titulo: string;
  texto: string;
  servidor?: EvidenciaServidor | null;
  cargando?: boolean;
  onGuardada?: (foto: EvidenciaServidor | null) => void;
}) {
  const [foto, setFoto] = useState<Foto | null>(() => leer(tipo));
  const [revisando, setRevisando] = useState(false);
  const [avisoHorario, setAvisoHorario] = useState("");
  const src = foto ? srcDe(foto) : "";
  const [srcLista, setSrcLista] = useState("");
  const imgLista = src !== "" && srcLista === src;

  useEffect(() => {
    if (tipo !== "combustible") return;
    let vivo = true;
    fetch(`${import.meta.env["VITE_API_BASE_URL"]}/api/configuracion/horario-carga`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { data?: { hora_inicio?: string; hora_fin?: string } } | null) => {
        const inicio = body?.data?.hora_inicio;
        const fin = body?.data?.hora_fin;
        if (vivo && inicio && fin) {
          setAvisoHorario(`Fuera de ${inicio} a ${fin} la carga queda marcada.`);
        }
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [tipo]);

  useEffect(() => {
    if (!servidor) return;
    setFoto((actual) => {
      if (actual?.estado === "esperando") return actual;
      return desdeServidor(servidor, actual?.dataUrl);
    });
  }, [servidor]);

  const tomar = async () => {
    try {
      const file = await takeReceiptPhoto("camera");
      const dataUrl = await jpegChico(file);
      const nueva: Foto = { dataUrl, estado: "por-enviar", fechaCaptura: new Date().toISOString() };
      try {
        localStorage.setItem(clave(tipo), JSON.stringify(nueva));
      } catch {
        toast.error("No se pudo guardar la foto en el teléfono");
      }
      setFoto(nueva);
      setRevisando(true);
    } catch (error) {
      if (error instanceof Error && error.message === "No se eligió foto") return;
      toast.error(error instanceof Error ? error.message : "No se pudo tomar la foto");
    }
  };

  const quitar = () => {
    const actual = foto;
    try {
      localStorage.removeItem(clave(tipo));
    } catch {
      toast.error("No se pudo eliminar la foto");
    }
    setFoto(null);
    setRevisando(false);
    onGuardada?.(null);
    if (actual?.estado === "validada" || actual?.estado === "rechazada" || actual?.estado === "revision") {
      void apiFetch(`/api/app-repartidor/jornada/evidencias/${tipo}`, { method: "DELETE" }).catch((error) => {
        toast.error(error instanceof Error ? error.message : "No se pudo quitar la foto");
      });
    }
  };

  const enviar = async () => {
    const dataUrl = foto?.dataUrl;
    if (!dataUrl || foto.estado === "esperando") return;
    const actual = foto;
    setFoto({ ...actual, estado: "esperando" });
    setRevisando(false);
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const form = new FormData();
      form.append("tipo", tipo);
      form.append("origen", "app_repartidor");
      if (actual.fechaCaptura) form.append("fechaCaptura", actual.fechaCaptura);
      form.append("foto", blob, "evidencia.jpg");
      const data = (await apiFetch("/api/app-repartidor/jornada/evidencias", {
        method: "POST",
        body: form,
      })) as EvidenciaServidor;
      try {
        localStorage.removeItem(clave(tipo));
      } catch {
        // La copia en servidor manda cuando ya se guardó.
      }
      const guardada = desdeServidor(data, actual.dataUrl);
      setFoto(guardada);
      onGuardada?.(data);
      if (guardada?.estado === "rechazada") toast.error(guardada.motivo || "Vuelve a tomar la foto");
      if (guardada?.estado === "revision") toast(guardada.motivo || "La foto quedó en revisión");
    } catch (error) {
      setFoto({ ...actual, estado: "por-enviar" });
      toast.error(error instanceof Error ? error.message : "No se pudo enviar la foto");
    }
  };

  const esperando = foto?.estado === "esperando";
  const validada = foto?.estado === "validada";
  const rechazada = foto?.estado === "rechazada";
  const revision = foto?.estado === "revision";

  if (cargando && !foto) {
    return (
      <section className="soft-card p-4" aria-busy="true" aria-label="Cargando evidencia">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="mt-3 h-3 w-full" />
        <Skeleton className="mt-2 h-3 w-4/5" />
        <Skeleton className="mt-3 h-44 w-full rounded-xl" />
      </section>
    );
  }

  return (
    <>
      <section className="soft-card p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-extrabold leading-tight">{titulo}</h2>
          {validada ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-extrabold text-success">
              <Check size={14} /> Validada
            </span>
          ) : esperando ? (
            <span className="shrink-0 rounded-full bg-orange-soft px-2.5 py-1 text-xs font-extrabold text-primary">
              Esperando validación
            </span>
          ) : rechazada ? (
            <span className="shrink-0 rounded-full bg-orange-soft px-2.5 py-1 text-xs font-extrabold text-primary">
              Vuelve a tomarla
            </span>
          ) : revision ? (
            <span className="shrink-0 rounded-full bg-orange-soft px-2.5 py-1 text-xs font-extrabold text-primary">
              En revisión
            </span>
          ) : foto ? (
            <span className="shrink-0 rounded-full bg-orange-soft px-2.5 py-1 text-xs font-extrabold text-primary">
              Por enviar
            </span>
          ) : null}
        </div>
        <p className="mt-2 text-sm leading-snug">{texto}</p>
        {avisoHorario ? <p className="mt-2 text-sm font-semibold">{avisoHorario}</p> : null}
        {foto && src ? (
          <div className="relative mt-3 h-44 overflow-hidden rounded-xl">
            {imgLista ? null : <Skeleton className="absolute inset-0 h-full w-full rounded-xl" />}
            <img
              src={src}
              alt={titulo}
              onLoad={() => setSrcLista(src)}
              onError={() => setSrcLista(src)}
              className={`h-44 w-full object-cover ${imgLista ? "" : "opacity-0"}`}
            />
            {imgLista ? (
              <button
                type="button"
                aria-label={`Quitar foto de ${titulo}`}
                className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-card text-foreground"
                onClick={quitar}
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
        ) : null}
        {validada && foto ? (
          <ul className="mt-3 space-y-1 text-sm font-semibold">
            {foto.kilometraje != null ? (
              <li>Kilometraje: {foto.kilometraje.toLocaleString("es-MX")} km</li>
            ) : null}
            {foto.costo_mxn != null ? (
              <li>
                Costo: $
                {foto.costo_mxn.toLocaleString("es-MX", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{" "}
                MXN
              </li>
            ) : null}
            {foto.litros != null ? <li>Litros: {foto.litros} L</li> : null}
          </ul>
        ) : null}
        {(rechazada || revision) && foto?.motivo ? (
          <p className="mt-2 text-sm font-semibold text-primary">{foto.motivo}</p>
        ) : null}
        {esperando || validada ? null : foto ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => void tomar()}>
              <Camera /> Otra
            </Button>
            {rechazada || revision ? null : (
              <Button onClick={() => void enviar()}>
                <Send /> Enviar
              </Button>
            )}
          </div>
        ) : (
          <Button variant="outline" className="mt-3 w-full" onClick={() => void tomar()}>
            <Camera /> Tomar foto
          </Button>
        )}
      </section>
      {revisando && foto && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-[80] flex flex-col bg-neutral-900">
              <div className="flex items-center gap-2 px-3 py-3 text-white">
                <button
                  type="button"
                  className="grid size-10 place-items-center"
                  aria-label="Volver"
                  onClick={() => setRevisando(false)}
                >
                  <ChevronLeft size={26} />
                </button>
                <p className="min-w-0 truncate text-sm font-bold">{titulo}</p>
              </div>
              <img src={src} alt={titulo} className="min-h-0 w-full flex-1 object-contain" />
              <div className="flex justify-end px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  aria-label="Enviar foto"
                  className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground"
                  onClick={() => void enviar()}
                >
                  <Send size={22} />
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
