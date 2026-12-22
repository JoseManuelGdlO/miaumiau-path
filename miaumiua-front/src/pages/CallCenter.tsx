import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, ChevronDown, ClipboardCheck, Download, Eye, Headphones, History, Inbox, LifeBuoy, Loader2, LogOut, Package, Phone, Receipt, RefreshCw, Search, Truck, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useNotificationStream } from "@/hooks/useNotificationStream";
import { citiesService, type City } from "@/services/citiesService";
import ValidacionCarga from "@/pages/ValidacionCarga";
import IncidenciasPanel from "@/pages/IncidenciasPanel";
import {
  callCenterService,
  type CargaValidada,
  type PedidoDia,
  type RepartidorOpcion,
  type ActividadDisponible,
  type ComprobantePago,
  type DepositoRuta,
  type Solicitud,
  type VelocidadDia,
} from "@/services/callCenterService";
import { canReassign, keepSelection, shouldRefreshAfter, statusLabel, statusOptions } from "@/lib/call-center-rules.mjs";
import { config } from "@/config/environment";
import { FlujoPasos } from "@/components/FlujoPasos";
import { vistaDeError } from "@/lib/api-error";
import { authService } from "@/services/authService";
import { MAX_PARADAS_DIA, textoCupo } from "@/lib/agenda";
import { textoVentana } from "@/services/ordersService";
import { descargarHoja, hojaDesdeParadas } from "@/lib/hojaRuta";
import { MapaRutaEnVivo } from "@/components/MapaRutaEnVivo";

const TIPO: Record<string, string> = {
  check_in: "Check-in",
  llamada_cliente: "Llamada al cliente",
  soporte: "Soporte",
  cierre_dia: "Cierre de día",
};

function errorStatus(error: unknown) {
  return typeof error === "object" && error && "status" in error ? Number((error as { status: number }).status) : 0;
}

function etiquetaMetodo(metodo?: string | null) {
  if (metodo === "efectivo") return "Efectivo";
  if (metodo === "transferencia") return "Transferencia";
  if (metodo === "mixto") return "Mixto";
  if (metodo === "tarjeta") return "Tarjeta";
  return metodo || "Sin método";
}

function resumenPago(row: { cobros?: { metodo?: string | null }[]; efectivo_cobrado?: number; virtual_cobrado?: number }) {
  const cobros = row.cobros || [];
  if (cobros.length) {
    const counts: Record<string, number> = {};
    for (const cobro of cobros) {
      const key = etiquetaMetodo(cobro.metodo);
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts).map(([nombre, n]) => `${n} ${nombre.toLowerCase()}`).join(" · ");
  }
  const bits = [];
  if (Number(row.efectivo_cobrado) > 0) bits.push(`Efectivo $${formatMoney(Number(row.efectivo_cobrado))}`);
  if (Number(row.virtual_cobrado) > 0) bits.push(`Transferencia $${formatMoney(Number(row.virtual_cobrado))}`);
  return bits.join(" · ") || "Sin cobros";
}

function etiquetaCobro(estado?: string | null) {
  if (estado === "completo") return "Cobro completo";
  if (estado === "falta comprobante") return "Falta comprobante";
  if (estado === "falta cobro") return "Falta cobro";
  return null;
}

function claseCobro(estado?: string | null) {
  if (estado === "completo") return "border-transparent bg-emerald-100 text-emerald-800";
  if (estado === "falta comprobante") return "border-transparent bg-amber-100 text-amber-900";
  if (estado === "falta cobro") return "border-transparent bg-red-100 text-red-800";
  return "border-transparent bg-muted text-muted-foreground";
}

function exportarHoja(paradas: PedidoDia[], nombre: string, modo: "salida" | "corte") {
  const fecha = paradas.find((pedido) => pedido.fecha_ruta)?.fecha_ruta || new Date().toISOString().slice(0, 10);
  const ciudad = paradas.find((pedido) => pedido.ciudad)?.ciudad || "";
  descargarHoja(hojaDesdeParadas({ fecha, repartidor: nombre, ciudad, paradas }), modo);
}

function etiquetaDriver(driver: { nombre_completo: string; es_prueba?: boolean; siniestro_completo?: boolean; paradas?: number }) {
  const bits = [driver.nombre_completo];
  if (driver.es_prueba) bits.push("Prueba");
  if (driver.siniestro_completo === false) bits.push(driver.es_prueba ? "Completar datos de siniestro" : "Sin siniestro");
  if (driver.paradas != null) bits.push(textoCupo(driver.paradas));
  return bits.join(" · ");
}

function errorText(error: unknown) {
  return vistaDeError(error instanceof Error ? error.message : "No se pudo completar la solicitud");
}

function formatMoney(value: number) {
  return value.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const STATUS_CLASS: Record<string, string> = {
  pendiente: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary",
  confirmado: "border-transparent bg-sky-100 text-sky-900 hover:bg-sky-100",
  en_preparacion: "border-transparent bg-amber-100 text-amber-900 hover:bg-amber-100",
  en_camino: "border-transparent bg-blue-100 text-blue-900 hover:bg-blue-100",
  entregado: "border-transparent bg-emerald-100 text-emerald-900 hover:bg-emerald-100",
  no_entregado: "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive",
  cancelado: "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive",
};

function receiptSrc(path: string | null | undefined) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${config.imageBaseUrl}${path.startsWith("/") ? "" : "/"}${path}`;
}

function receiptFilename(nombre: string, url: string) {
  const clean = nombre.replace(/[^\w.-]+/g, "-") || "archivo";
  const match = url.match(/\.([a-z0-9]{2,5})(?:\?|$)/i);
  return `${clean}.${match?.[1] || "jpg"}`;
}

function hoyMexico() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
}

function fechaMexico(delta = 0) {
  const [y, m, d] = hoyMexico().split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function primerDiaMesMexico() {
  return `${hoyMexico().slice(0, 8)}01`;
}

function fechaCorta(iso: string) {
  const [y, m, d] = String(iso).split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function textoCheckIn(row: { fecha?: string | null; hora?: string | null }) {
  const crudo = String(row.fecha || "");
  const iso = crudo.slice(0, 10);
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? fechaCorta(iso) : crudo;
  const hhmm = String(row.hora || "").slice(0, 5);
  if (!dia && !hhmm) return "Sin fecha";
  return [dia, hhmm].filter(Boolean).join(" · ");
}

function agruparCortes(rows: ComprobantePago[]) {
  const grupos = new Map<string, {
    key: string;
    id: number;
    nombre: string;
    ciudad: string | null;
    fecha: string;
    deposito_url: string | null;
    efectivo: number;
    pedidos: ComprobantePago[];
  }>();
  for (const row of rows) {
    const id = Number(row.repartidor_id) || 0;
    const fecha = String(row.fecha || "").slice(0, 10);
    const key = `${id}|${fecha}`;
    const grupo = grupos.get(key) || {
      key,
      id,
      nombre: row.repartidor || "Repartidor",
      ciudad: row.ciudad || null,
      fecha,
      deposito_url: row.deposito_url || null,
      efectivo: Number(row.efectivo_a_depositar) || 0,
      pedidos: [] as ComprobantePago[],
    };
    grupo.pedidos.push(row);
    if (row.deposito_url) grupo.deposito_url = row.deposito_url;
    const efectivo = Number(row.efectivo_a_depositar) || 0;
    if (efectivo) grupo.efectivo = efectivo;
    grupos.set(key, grupo);
  }
  return [...grupos.values()];
}

function OrderStatus({ estado, modificado }: { estado: string; modificado?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant="outline" className={STATUS_CLASS[estado] || "hover:bg-background"}>
        {statusLabel(estado)}
      </Badge>
      {modificado ? (
        <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-50">
          Modificado
        </Badge>
      ) : null}
    </div>
  );
}

const LIVE_TIPOS = new Set(["check_in", "llamada_cliente", "soporte", "cierre_dia"]);

const TAB_ALIAS: Record<string, string> = {
  validacion: "checkin",
  operacion: "despacho",
  checkin: "checkin",
  despacho: "despacho",
  soporte: "soporte",
  checkout: "checkout",
  incidencias: "incidencias",
};

function TabAviso({ n, rojo = false, children }: { n: number; rojo?: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      {children}
      {n > 0 ? <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-semibold text-white ${rojo ? "bg-red-600" : "bg-primary"}`}>{n}</span> : null}
    </span>
  );
}

function puedeAutorizarExcepcion() {
  const data = authService.getUserData();
  const rol = data?.rol?.nombre || data?.role || "";
  return rol === "super_admin" || authService.getUserPermissions().includes("*");
}

function iniciales(nombre: string) {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((parte) => parte[0]?.toUpperCase() || "").join("");
}

const ENTREGA: Record<string, string> = {
  pendiente: "Pendiente",
  en_camino: "En camino",
  entregado: "Entregado",
  fallido: "Fallido",
};

function pideAprobacion(solicitud: Solicitud) {
  return solicitud.ayuda === "codigo" || solicitud.ayuda === "tercero" || solicitud.tipo === "llamada_cliente" || (solicitud.tipo === "soporte" && !solicitud.ayuda);
}

function ActividadExtra({
  driverId,
  ciudadId,
  cities,
  onError,
  onChanged,
}: {
  driverId: number;
  ciudadId: number | null;
  cities: { id: number; nombre: string }[];
  onError: (error: unknown) => void;
  onChanged: () => void;
}) {
  const [ciudad, setCiudad] = useState(ciudadId ? String(ciudadId) : "");
  const [pedido, setPedido] = useState("");
  const [lista, setLista] = useState<ActividadDisponible[]>([]);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!ciudad) return;
    let vivo = true;
    callCenterService.listarActividades(Number(ciudad)).then((rows) => {
      if (vivo) setLista(rows);
    }).catch(onError);
    return () => { vivo = false; };
  }, [ciudad]);

  return (
    <div className="space-y-3 rounded-xl bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold"><Package className="h-5 w-5 text-primary" />Actividad extra</p>
        <p className="text-sm text-muted-foreground">{lista.length} disponibles</p>
      </div>
      <p className="text-sm text-muted-foreground">Asignar pedido a la ruta en curso</p>
      <Select value={ciudad || undefined} onValueChange={(value) => { setCiudad(value); setPedido(""); }}>
        <SelectTrigger aria-label="Ciudad de despacho"><SelectValue placeholder="Ciudad de despacho" /></SelectTrigger>
        <SelectContent>
          {cities.map((city) => <SelectItem key={city.id} value={String(city.id)}>{city.nombre}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={pedido || undefined} onValueChange={setPedido}>
        <SelectTrigger aria-label="Pedido sin ruta"><SelectValue placeholder="Pedido sin ruta" /></SelectTrigger>
        <SelectContent>
          {lista.map((row) => (
            <SelectItem key={row.id} value={String(row.id)}>{row.numero_pedido}{row.cliente ? ` · ${row.cliente}` : ""}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        className="w-full"
        disabled={!pedido || ocupado}
        onClick={() => {
          setOcupado(true);
          void callCenterService.asignarActividad(Number(pedido), driverId)
            .then(() => {
              setPedido("");
              onChanged();
              return callCenterService.listarActividades(Number(ciudad)).then(setLista);
            })
            .catch(onError)
            .finally(() => setOcupado(false));
        }}
      >
        {ocupado ? "Asignando…" : "Asignar a esta ruta"}
      </Button>
    </div>
  );
}

function Cuenta({ desde, minutos }: { desde: string; minutos: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((Date.parse(desde) + minutos * 60 * 1000 - now) / 1000));
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  return (
    <p className="text-center">
      <span className="block text-sm text-muted-foreground">{left === 0 ? "Tiempo de atención cumplido" : "Tiempo de atención"}</span>
      <span className="text-5xl font-black tabular-nums text-primary">{mm}:{ss}</span>
    </p>
  );
}

const CHIP: Record<string, string> = {
  Llamada: "bg-sky-100 text-sky-900",
  Incidencia: "bg-amber-100 text-amber-900",
  Autorización: "bg-emerald-100 text-emerald-900",
  "No completado": "bg-red-100 text-red-800",
  Reagendado: "bg-primary/10 text-primary",
};

function chipDe(solicitud: Solicitud) {
  if (solicitud.ayuda === "tercero" || solicitud.ayuda === "codigo") return "Autorización";
  if (solicitud.tipo === "llamada_cliente") return "Llamada";
  return "Incidencia";
}

function HistorialHoy({ aprobaciones, fallos }: { aprobaciones: Solicitud[]; fallos: PedidoDia[] }) {
  const [abierto, setAbierto] = useState(false);
  const eventos = [
    ...aprobaciones.map((solicitud) => ({
      id: `s-${solicitud.id}`,
      pedido: solicitud.numero_pedido || "",
      cuando: `${solicitud.fecha || ""} ${solicitud.hora || ""}`.trim(),
      chip: chipDe(solicitud),
      texto: solicitud.motivo || solicitud.numero_pedido || "Aviso",
    })),
    ...fallos.map((pedido) => ({
      id: `p-${pedido.id}`,
      pedido: pedido.numero_pedido || "",
      cuando: "Hoy",
      chip: String(pedido.notas || "").includes("Volvió a la cola") ? "Reagendado" : "No completado",
      texto: `${pedido.numero_pedido} · ${pedido.cliente || "Sin cliente"}`,
    })),
  ];
  let tono = 0;
  let anterior = "";
  const filas = eventos.map((evento) => {
    if (evento.pedido !== anterior) {
      if (anterior) tono = 1 - tono;
      anterior = evento.pedido;
    }
    return { ...evento, claro: tono === 0 };
  });
  const hayMas = filas.length > 2;
  const visibles = abierto ? filas : filas.slice(0, 2);
  if (filas.length === 0) return <p>Sin incidencias hoy.</p>;
  return (
    <div className="space-y-2">
      <div className="relative">
        {visibles.map((evento) => (
          <p key={evento.id} className={`flex flex-wrap items-center gap-2 rounded-md px-2 py-2 ${evento.claro ? "bg-background" : "bg-muted"}`}>
            <span className="text-sm text-muted-foreground">{evento.cuando}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${CHIP[evento.chip] || CHIP.Incidencia}`}>{evento.chip}</span>
            <span>{evento.texto}</span>
          </p>
        ))}
        {hayMas && !abierto ? <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white to-transparent" /> : null}
      </div>
      {hayMas ? (
        <button type="button" className="text-sm font-semibold text-primary" onClick={() => setAbierto((valor) => !valor)}>
          {abierto ? "Ver menos" : `Ver las ${filas.length}`}
        </button>
      ) : null}
    </div>
  );
}

function AvisoFalla({ paradas, motivo, repartidorId, onChanged, onError }: { paradas: PedidoDia[]; motivo: "averia" | "clima"; repartidorId?: number; onChanged: () => void; onError: (error: unknown) => void }) {
  const abiertas = paradas.filter((pedido) => pedido.estado !== "entregado" && pedido.estado_entrega !== "entregado" && pedido.estado !== "cancelado");
  const [ids, setIds] = useState<number[]>(() => abiertas.map((pedido) => pedido.id));
  const [enviando, setEnviando] = useState(false);
  if (!abiertas.length) return <p>No quedan paradas abiertas en esta ruta.</p>;
  return (
    <div className="space-y-2">
      <p>{motivo === "clima" ? "Elige a quién avisar que hoy no se entrega por el clima." : "Elige a quién avisar que hoy no se entrega por la avería."}</p>
      {abiertas.map((pedido) => (
        <label key={pedido.id} className="flex items-center gap-2">
          <input type="checkbox" checked={ids.includes(pedido.id)} onChange={() => setIds((prev) => prev.includes(pedido.id) ? prev.filter((id) => id !== pedido.id) : [...prev, pedido.id])} />
          <span>{pedido.numero_pedido} · {pedido.cliente || "Sin cliente"}</span>
        </label>
      ))}
      <Button disabled={enviando || ids.length === 0} onClick={() => {
        setEnviando(true);
        void callCenterService.avisarFalla(motivo, ids, repartidorId).then(() => onChanged()).catch(onError).finally(() => setEnviando(false));
      }}>{enviando ? "Avisando…" : "Avisar a los elegidos"}</Button>
    </div>
  );
}

function MonitorRepartidores({
  pedidos,
  solicitudes,
  historial,
  puede,
  busy,
  codigo,
  codigoDe,
  onAyuda,
  onAtender,
  abiertoId,
  velocidades,
  comprobantes,
  depositos,
  cities,
  onError,
  onChanged,
  onReceipt,
}: {
  pedidos: PedidoDia[];
  solicitudes: Solicitud[];
  historial: CargaValidada[];
  puede: boolean;
  busy: boolean;
  codigo: string;
  codigoDe: number | null;
  onAyuda: (id: number, accion: "ver_codigo" | "aprobar_codigo" | "autorizar_tercero" | "autorizar_dejar") => void;
  onAtender: (id: number) => void;
  abiertoId: number | null;
  velocidades: VelocidadDia[];
  comprobantes: ComprobantePago[];
  depositos: DepositoRuta[];
  cities: { id: number; nombre: string }[];
  onError: (error: unknown) => void;
  onChanged: () => void;
  onReceipt: (url: string, numero: string) => void;
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [ciudad, setCiudad] = useState("all");
  const [elegido, setElegido] = useState<number | null>(abiertoId);
  const [mensaje, setMensaje] = useState("");
  const [nuevaDireccion, setNuevaDireccion] = useState("");
  const [agentes, setAgentes] = useState<{ nombre: string; telefono: string; repartidor_ids: number[]; numeros?: { telefono: string; repartidor_ids: number[] }[] }[]>([]);
  const [codigoPedido, setCodigoPedido] = useState<number | null>(null);
  const [codigoPedidoTexto, setCodigoPedidoTexto] = useState("");
  const [vivo, setVivo] = useState<{
    actual: number;
    promedio: number;
    estado: "en_movimiento" | "detenido";
    alerta: boolean;
    at: number;
  } | null>(null);
  const [gpsPausado, setGpsPausado] = useState(false);
  const [omitirForzado, setOmitirForzado] = useState<{ id: number; valor: boolean } | null>(null);
  const nombres = new Map<number, string>();
  for (const pedido of pedidos) {
    if (pedido.repartidor) nombres.set(pedido.repartidor.id, pedido.repartidor.nombre_completo);
  }
  for (const solicitud of solicitudes) {
    if (solicitud.repartidor) nombres.set(solicitud.repartidor.id, solicitud.repartidor.nombre_completo);
  }
  useEffect(() => {
    if (abiertoId) setElegido(abiertoId);
  }, [abiertoId]);
  useEffect(() => {
    setVivo(null);
    setGpsPausado(false);
  }, [elegido]);
  useEffect(() => {
    if (!vivo) {
      setGpsPausado(false);
      return;
    }
    const restante = 30000 - (Date.now() - vivo.at);
    if (restante <= 0) {
      setGpsPausado(true);
      return;
    }
    setGpsPausado(false);
    const timer = window.setTimeout(() => setGpsPausado(true), restante);
    return () => window.clearTimeout(timer);
  }, [vivo]);
  useEffect(() => {
    let vivo = true;
    callCenterService.listContactos().then((data) => {
      if (vivo) setAgentes(data.personas);
    }).catch(onError);
    return () => { vivo = false; };
  }, []);
  const filtro = q.trim().toLowerCase();
  const lista = [...nombres.entries()]
    .filter(([, nombre]) => nombre.toLowerCase().includes(filtro))
    .filter(([id]) => ciudad === "all" || pedidos.some((pedido) => pedido.repartidor?.id === id && String(pedido.ciudad_id) === ciudad))
    .sort((a, b) => a[1].localeCompare(b[1], "es"));

  const activo = lista.find(([id]) => id === elegido) ?? null;
  const resto = activo ? lista.filter(([id]) => id !== activo[0]) : lista;

  const ficha = (id: number, nombre: string) => {
    const paradas = pedidos.filter((pedido) => pedido.repartidor?.id === id);
    const actual = paradas.find((pedido) => pedido.estado_entrega !== "entregado" && pedido.estado !== "entregado" && pedido.estado !== "no_entregado");
    const checkIn = [...solicitudes.filter((solicitud) => solicitud.tipo === "check_in" && solicitud.repartidor?.id === id), ...historial.filter((row) => row.repartidor?.id === id)].sort((a, b) => b.id - a.id)[0] || null;
    const aprobaciones = solicitudes.filter((solicitud) => solicitud.repartidor?.id === id && (pideAprobacion(solicitud) || solicitud.tipo === "soporte"));
    const velocidad = velocidades.find((row) => row.repartidor_id === id);
    const numeros = new Set(paradas.map((pedido) => pedido.numero_pedido));
    const fotos = comprobantes.filter((row) => numeros.has(row.numero_pedido) || row.repartidor === nombre);
    const cierres = depositos.filter((row) => row.repartidor === nombre && row.comprobante_url);
    const agente = agentes.flatMap((persona) => {
      const lineas = persona.numeros?.length ? persona.numeros : [{ telefono: persona.telefono, repartidor_ids: persona.repartidor_ids }];
      return lineas.filter((linea) => linea.repartidor_ids.includes(id) && linea.telefono).map((linea) => ({ nombre: persona.nombre, telefono: linea.telefono }));
    })[0] || null;
    const telefonoRepartidor = paradas.find((pedido) => pedido.repartidor?.telefono)?.repartidor?.telefono || null;
    const fallos = paradas.filter((pedido) => pedido.estado === "no_entregado" || pedido.estado_entrega === "fallido");
    const enRuta = paradas.some((pedido) => pedido.estado_entrega !== "entregado" && pedido.estado !== "entregado");
    const pideAtencion = solicitudes.some((solicitud) => solicitud.tipo === "soporte" && solicitud.alerta !== false && solicitud.repartidor?.id === id);
    const ciudadNombre = cities.find((city) => city.id === paradas.find((pedido) => pedido.ciudad_id)?.ciudad_id)?.nombre;
    return { paradas, actual, checkIn, aprobaciones, velocidad, fotos, cierres, agente, telefonoRepartidor, fallos, enRuta, pideAtencion, ciudadNombre };
  };

  return (
    <div className="space-y-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Truck className="h-5 w-5 text-primary" />Repartidores de hoy</h2>
      <div className="flex flex-wrap gap-3">
        <input
          aria-label="Filtrar por nombre"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Filtrar por nombre"
          className="h-10 w-56 rounded-md border bg-background px-3 text-sm"
        />
        <Select value={ciudad} onValueChange={setCiudad}>
          <SelectTrigger className="w-56" aria-label="Filtrar por ciudad"><SelectValue placeholder="Filtrar por Ciudad" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las ciudades</SelectItem>
            {cities.map((city) => <SelectItem key={city.id} value={String(city.id)}>{city.nombre}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {activo ? (() => {
        const [id, nombre] = activo;
        const row = ficha(id, nombre);
        return (
          <div data-aviso={row.pideAtencion ? "1" : undefined} className={`overflow-hidden rounded-xl border-t-4 bg-white ${row.pideAtencion ? "aviso-borde border-primary" : "border-primary"}`}>
            <div className="flex items-center justify-between gap-3 px-4 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{iniciales(nombre)}</span>
                <div>
                  <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                    {nombre}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${row.enRuta ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"}`}>{row.enRuta ? "En ruta" : "Sin entregas"}</span>
                    {row.paradas.some((pedido) => pedido.repartidor?.es_prueba) ? <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-900">Prueba</span> : null}
                    {row.paradas.length >= MAX_PARADAS_DIA ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Saturado</span> : null}
                    {row.pideAtencion ? <span className="h-2 w-2 rounded-full bg-red-500" aria-label="Tiene una incidencia" /> : null}
                  </p>
                  <p className="text-sm text-muted-foreground">ID {id}{row.ciudadNombre ? ` · ${row.ciudadNombre}` : ""} · {textoCupo(row.paradas.length)}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {row.paradas.length > 0 ? (
                  <>
                    <Button variant="outline" size="sm" onClick={() => exportarHoja(row.paradas, nombre, "salida")}><Download className="h-4 w-4" /> Hoja de salida</Button>
                    <Button variant="outline" size="sm" onClick={() => exportarHoja(row.paradas, nombre, "corte")}><Download className="h-4 w-4" /> Corte del día</Button>
                  </>
                ) : null}
                <Button variant="outline" onClick={() => setElegido(null)}>Cerrar</Button>
              </div>
            </div>
            {(() => {
              const servidor = [...row.paradas, ...solicitudes.filter((solicitud) => solicitud.repartidor?.id === id)]
                .some((item) => item.repartidor?.puede_omitir);
              const omitir = omitirForzado?.id === id ? omitirForzado.valor : servidor;
              return (
                <div className="flex items-center justify-between gap-4 border-t px-4 py-3">
                  <div>
                    <p className="font-semibold">Omitir paradas</p>
                    <p className={`text-sm font-semibold ${omitir ? "text-emerald-700" : "text-muted-foreground"}`}>{omitir ? "Prendido" : "Apagado"}</p>
                    <p className="text-sm text-muted-foreground">{omitir ? "Puede abrir, entregar u omitir cualquier parada. El orden no cambia." : "Solo abre la parada en curso."}</p>
                  </div>
                  <Switch
                    aria-label="Permitir omitir paradas"
                    checked={omitir}
                    disabled={busy}
                    onCheckedChange={(valor) => {
                      setOmitirForzado({ id, valor });
                      void callCenterService.permitirOmitir(id, valor).then(() => onChanged()).catch((error) => {
                        setOmitirForzado(null);
                        onError(error);
                      });
                    }}
                  />
                </div>
              );
            })()}
            <div className="grid gap-4 bg-muted/40 p-4 lg:grid-cols-2">
              {(() => {
                const rutaId = row.paradas
                  .map((pedido) => Number(pedido.ruta_id))
                  .find((value) => Number.isInteger(value) && value > 0) ?? null;
                return (
                  <div className="space-y-3 lg:col-span-2">
                    <MapaRutaEnVivo
                      key={`${id}`}
                      rutaId={rutaId}
                      repartidorId={id}
                      paradas={row.paradas}
                      ciudad={row.ciudadNombre || null}
                      destinoId={row.actual?.id ?? null}
                      tiempoEstimado={row.paradas.find((pedido) => Number(pedido.ruta_id) === Number(rutaId))?.tiempo_estimado ?? row.paradas[0]?.tiempo_estimado}
                      distanciaEstimada={row.paradas.find((pedido) => Number(pedido.ruta_id) === Number(rutaId))?.distancia_estimada ?? row.paradas[0]?.distancia_estimada}
                      onTelemetria={(data) => {
                        setGpsPausado(false);
                        setVivo({
                          actual: data.velocidadActualKmh,
                          promedio: data.velocidadPromedioKmh,
                          estado: data.estadoMovimiento,
                          alerta: data.alertaGps,
                          at: Date.now(),
                        });
                      }}
                      gps={(() => {
                        const candidatos = [row.velocidad, row.paradas.find((pedido) => pedido.repartidor?.lat != null)?.repartidor];
                        for (const punto of candidatos) {
                          const lat = Number(punto?.lat);
                          const lng = Number(punto?.lng);
                          if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) return { lat, lng };
                        }
                        return null;
                      })()}
                    />
                  </div>
                );
              })()}
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-white p-4">
                    <p className="flex items-center gap-2 text-sm text-muted-foreground"><ClipboardCheck className="h-4 w-4 text-primary" />Último check-in</p>
                    <p className="mt-2 text-lg font-semibold">{row.checkIn ? textoCheckIn(row.checkIn) : "Sin check-in"}</p>
                  </div>
                  <div className="rounded-xl bg-white p-4">
                    <p className="flex items-center gap-2 text-sm text-muted-foreground"><Truck className="h-4 w-4 text-primary" />Velocidad</p>
                    {(() => {
                      const enRuta = vivo?.estado === "en_movimiento";
                      const promedio = vivo?.promedio ?? row.velocidad?.promedio ?? null;
                      const estado = !vivo ? "Sin señal" : enRuta ? `En ruta · ${vivo.actual} km/h` : "Detenido · 0 km/h";
                      return (
                        <>
                          <p className="mt-2 text-lg font-semibold">{estado}</p>
                          <p className="text-sm text-muted-foreground">{promedio != null ? `Prom. trayecto: ${promedio} km/h` : "Sin lecturas"}</p>
                          {vivo?.alerta || gpsPausado ? <p className="mt-1 text-sm text-amber-800">Señal GPS inestable o pausada</p> : null}
                        </>
                      );
                    })()}
                  </div>
                </div>
                <div className="space-y-3 rounded-xl bg-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-2 font-semibold"><Package className="h-5 w-5 text-primary" />Pedido en curso</p>
                    {row.actual ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{ENTREGA[row.actual.estado_entrega] || row.actual.estado}</span> : null}
                  </div>
                  {row.actual ? (
                    <>
                      <p className="text-lg font-semibold">{row.actual.numero_pedido}</p>
                      <p>{row.actual.cliente || "Sin cliente"}</p>
                      {row.actual.telefono ? <a className="inline-flex items-center gap-2 text-primary" href={`tel:${row.actual.telefono}`}><Phone className="h-4 w-4" />{row.actual.telefono}</a> : <p>Sin teléfono</p>}
                      <p>{row.actual.direccion || "Sin dirección"} · {textoVentana(row.actual.ventana, row.actual.horario_preferente)}</p>
                      <div className="flex gap-2">
                        <Input value={nuevaDireccion} onChange={(event) => setNuevaDireccion(event.target.value)} placeholder="Nueva dirección de entrega" />
                        <Button variant="outline" disabled={busy || nuevaDireccion.trim().length < 10} onClick={() => {
                          void callCenterService.cambiarDireccion(row.actual!.id, nuevaDireccion.trim())
                            .then(() => { setNuevaDireccion(""); onChanged(); })
                            .catch(onError);
                        }}>Cambiar</Button>
                      </div>
                      {row.actual.metodo_pago ? <p>Método de pago registrado: {row.actual.metodo_pago}{row.actual.modificado ? ". El cobro en campo no coincide." : ""}</p> : null}
                      {row.actual.total > 0 ? <p>Monto a cobrar en entrega: ${formatMoney(row.actual.total)} MXN</p> : null}
                    </>
                  ) : <p>Sin pedido pendiente. No tiene entregas activas ahora.</p>}
                  {row.paradas.length > 0 ? (
                    <div className="space-y-2">
                      <p className="font-semibold">Ruta de hoy</p>
                      {[...row.paradas].sort((a, b) => (a.orden_entrega ?? 0) - (b.orden_entrega ?? 0)).map((pedido) => {
                        const esActual = row.actual?.id === pedido.id;
                        const entregado = pedido.estado_entrega === "entregado" || pedido.estado === "entregado";
                        const fallido = pedido.estado_entrega === "fallido" || pedido.estado === "no_entregado";
                        const cerrado = entregado || fallido;
                        const siguienteId = [...row.paradas].sort((a, b) => (a.orden_entrega ?? 0) - (b.orden_entrega ?? 0)).find((item) => item.estado_entrega !== "entregado" && item.estado !== "entregado" && item.estado_entrega !== "fallido" && item.estado !== "no_entregado" && item.id !== row.actual?.id)?.id;
                        const siguiente = !cerrado && !esActual && siguienteId === pedido.id;
                        const tono = cerrado ? "bg-gray-100 text-gray-400" : esActual ? "border-2 border-pink-400 bg-pink-100" : siguiente ? "bg-sky-50" : "bg-white";
                        const chip = entregado
                          ? "bg-gray-200 text-gray-700"
                          : fallido
                            ? "bg-red-100 text-red-800"
                            : esActual
                              ? "bg-pink-200 text-pink-950"
                              : siguiente
                                ? "bg-sky-100 text-sky-900"
                                : "bg-muted text-foreground";
                        const etiqueta = entregado
                          ? "Entregado"
                          : fallido
                            ? "Fallido"
                            : esActual
                              ? "En curso"
                              : siguiente
                              ? "Siguiente"
                              : "En la ruta";
                        const verCodigo = puede && pedido.codigo_oculto && codigoPedido !== pedido.id && !entregado;
                        const verChat = Boolean(pedido.conversacion_id);
                        const enviarCodigo = puede && pedido.codigo_oculto && !entregado;
                        const comprobante = puede && !pedido.comprobante_url && !entregado;
                        if (entregado || !esActual) {
                          return (
                            <Collapsible key={pedido.id} className={`group rounded-xl px-4 py-3 ${tono}`}>
                              <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 text-left">
                                <p className="text-lg font-semibold leading-tight">{pedido.numero_pedido}</p>
                                <span className="flex shrink-0 items-center gap-2">
                                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${chip}`}>{etiqueta}</span>
                                  <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" />
                                </span>
                              </CollapsibleTrigger>
                              <CollapsibleContent className="space-y-2 pt-3">
                                <p>{pedido.cliente || "Sin cliente"}</p>
                                {pedido.calificacion_servicio ? <p>El cliente calificó el servicio con {pedido.calificacion_servicio} estrellas.</p> : null}
                                {pedido.calificacion_cliente ? <p>El repartidor calificó al cliente con {pedido.calificacion_cliente} estrellas.</p> : null}
                                {pedido.fecha_propuesta ? <p>Fecha propuesta: {pedido.fecha_propuesta}. Falta confirmarla.</p> : pedido.estado === "no_entregado" ? <p>Sin fecha confirmada.</p> : null}
                                {puede && pedido.codigo_oculto && codigoPedido === pedido.id ? (
                                  <p className="text-2xl font-semibold tracking-widest">{codigoPedidoTexto}</p>
                                ) : null}
                                {!cerrado && (enviarCodigo || verCodigo || verChat || comprobante) ? (
                                  <div className="flex flex-col gap-2">
                                    {enviarCodigo ? (
                                      <Button className="w-full" disabled={busy} onClick={() => {
                                        void callCenterService.enviarCodigo(pedido.id).then(() => onChanged()).catch(onError);
                                      }}>Enviar código al cliente</Button>
                                    ) : null}
                                    {verCodigo || verChat ? (
                                    <div className="grid grid-cols-2 gap-2">
                                      {verCodigo ? (
                                        <Button variant="outline" className={`w-full border-primary ${verChat ? "" : "col-span-2"}`} disabled={busy} onClick={() => {
                                          void callCenterService.verCodigoPedido(pedido.id).then((data) => {
                                            setCodigoPedido(pedido.id);
                                            setCodigoPedidoTexto(data.codigo);
                                          }).catch(onError);
                                        }}>Ver código</Button>
                                      ) : null}
                                      {verChat ? (
                                        <Button variant="outline" className={`w-full ${verCodigo ? "" : "col-span-2"}`} onClick={() => navigate(`/dashboard/conversations/${pedido.conversacion_id}`)}>Abrir chat</Button>
                                      ) : null}
                                    </div>
                                    ) : null}
                                    {comprobante ? (
                                      <Button variant="outline" className="w-full" asChild disabled={busy}>
                                        <label htmlFor={`comp-${pedido.id}`}>
                                          {pedido.metodo_pago === "transferencia" || pedido.metodo_pago === "mixto" ? "Subir comprobante" : "Pasar a transferencia"}
                                          <input
                                            id={`comp-${pedido.id}`}
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            disabled={busy}
                                            onChange={(event) => {
                                              const file = event.target.files?.[0];
                                              event.target.value = "";
                                              if (!file) return;
                                              void callCenterService.subirComprobante(pedido.id, file).then(() => onChanged()).catch(onError);
                                            }}
                                          />
                                        </label>
                                      </Button>
                                    ) : null}
                                  </div>
                                ) : null}
                              </CollapsibleContent>
                            </Collapsible>
                          );
                        }
                        return (
                        <div key={pedido.id} className={`flex flex-col gap-3 rounded-xl px-4 py-4 ${tono}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-lg font-semibold leading-tight">{pedido.numero_pedido}</p>
                              <p className="mt-1">{pedido.cliente || "Sin cliente"}</p>
                            </div>
                            <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${chip}`}>{etiqueta}</span>
                          </div>
                          {pedido.calificacion_servicio ? <p>El cliente calificó el servicio con {pedido.calificacion_servicio} estrellas.</p> : null}
                          {pedido.calificacion_cliente ? <p>El repartidor calificó al cliente con {pedido.calificacion_cliente} estrellas.</p> : null}
                          {pedido.fecha_propuesta ? <p>Fecha propuesta: {pedido.fecha_propuesta}. Falta confirmarla.</p> : pedido.estado === "no_entregado" ? <p>Sin fecha confirmada.</p> : null}
                          {puede && pedido.codigo_oculto && codigoPedido === pedido.id ? (
                            <p className="text-2xl font-semibold tracking-widest">{codigoPedidoTexto}</p>
                          ) : null}
                          {enviarCodigo || verCodigo || verChat || comprobante ? (
                          <div className="flex flex-col gap-2">
                            {enviarCodigo ? (
                              <Button className="w-full" disabled={busy} onClick={() => {
                                void callCenterService.enviarCodigo(pedido.id).then(() => onChanged()).catch(onError);
                              }}>Enviar código al cliente</Button>
                            ) : null}
                            {verCodigo || verChat ? (
                            <div className="grid grid-cols-2 gap-2">
                              {verCodigo ? (
                                <Button variant="outline" className={`w-full border-primary ${verChat ? "" : "col-span-2"}`} disabled={busy} onClick={() => {
                                  void callCenterService.verCodigoPedido(pedido.id).then((data) => {
                                    setCodigoPedido(pedido.id);
                                    setCodigoPedidoTexto(data.codigo);
                                  }).catch(onError);
                                }}>Ver código</Button>
                              ) : null}
                              {verChat ? (
                                <Button variant="outline" className={`w-full ${verCodigo ? "" : "col-span-2"}`} onClick={() => navigate(`/dashboard/conversations/${pedido.conversacion_id}`)}>Abrir chat</Button>
                              ) : null}
                            </div>
                            ) : null}
                            {comprobante ? (
                              <Button variant="outline" className="w-full" asChild disabled={busy}>
                                <label htmlFor={`comp-${pedido.id}`}>
                                  {pedido.metodo_pago === "transferencia" || pedido.metodo_pago === "mixto" ? "Subir comprobante" : "Pasar a transferencia"}
                                  <input
                                    id={`comp-${pedido.id}`}
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    disabled={busy}
                                    onChange={(event) => {
                                      const file = event.target.files?.[0];
                                      event.target.value = "";
                                      if (!file) return;
                                      void callCenterService.subirComprobante(pedido.id, file).then(() => onChanged()).catch(onError);
                                    }}
                                  />
                                </label>
                              </Button>
                            ) : null}
                          </div>
                          ) : null}
                        </div>
                        );
                      })}
                    </div>
                  ) : null}
                  {row.aprobaciones.map((solicitud) => (
                    <div key={solicitud.id} className="space-y-2 rounded-xl bg-pink-50 p-3">
                      <p className="font-semibold">
                        {solicitud.ayuda === "dejar" ? "Dejar el paquete" : solicitud.ayuda === "tercero" ? "Entrega a otra persona" : solicitud.ayuda === "codigo" ? "Ayuda con el código" : solicitud.motivo === "averia" ? "Avería" : solicitud.motivo === "clima" ? "Clima" : solicitud.motivo === "propuesta" ? "Fecha propuesta" : solicitud.motivo === "no_puedo" ? "Cliente no puede recibir" : solicitud.tipo === "llamada_cliente" ? "Llamada al cliente" : "Incidencia"}
                        {solicitud.numero_pedido ? ` · ${solicitud.numero_pedido}` : ""}
                      </p>
                      {solicitud.nota ? <p>{solicitud.nota}</p> : solicitud.motivo && solicitud.motivo !== "averia" && solicitud.motivo !== "clima" && solicitud.motivo !== "propuesta" ? <p>{solicitud.motivo}</p> : null}
                      {(solicitud.motivo === "averia" || solicitud.motivo === "clima") && puede ? (
                        <AvisoFalla paradas={row.paradas} motivo={solicitud.motivo} repartidorId={row.paradas[0]?.repartidor?.id} onChanged={onChanged} onError={onError} />
                      ) : null}
                      {(solicitud.motivo === "averia" || solicitud.motivo === "clima") && !puede ? <p>Solo un super admin puede avisar a los clientes.</p> : null}
                      {solicitud.motivo === "propuesta" && solicitud.fecha_propuesta && solicitud.pedido_id && puede ? (
                        <Button disabled={busy} onClick={() => {
                          void callCenterService.reagendar(solicitud.pedido_id as number, solicitud.fecha_propuesta as string, "Cliente por WhatsApp").then(() => callCenterService.atender(solicitud.id)).then(() => onChanged()).catch(onError);
                        }}>Confirmar {solicitud.fecha_propuesta}</Button>
                      ) : null}
                      {solicitud.espera_desde ? <Cuenta desde={solicitud.espera_desde} minutos={solicitud.ayuda ? 15 : 5} /> : null}
                      {solicitud.ayuda === "codigo" ? (
                        codigoDe === solicitud.id && codigo ? <p className="text-2xl font-semibold tracking-widest">{codigo}</p> : (
                          <Button variant="outline" className="border-primary" disabled={busy} onClick={() => onAyuda(solicitud.id, "ver_codigo")}>Ver código</Button>
                        )
                      ) : null}
                      {solicitud.ayuda === "codigo" && puede ? (
                        <Button disabled={busy} onClick={() => onAyuda(solicitud.id, "aprobar_codigo")}>Aprobar entrega sin código</Button>
                      ) : null}
                      {solicitud.ayuda === "codigo" && !puede ? <p>Solo un super admin puede aprobar la entrega sin código.</p> : null}
                      {solicitud.ayuda === "tercero" && puede ? (
                        <Button disabled={busy} onClick={() => onAyuda(solicitud.id, "autorizar_tercero")}>Autorizar terceros</Button>
                      ) : null}
                      {solicitud.ayuda === "tercero" && !puede ? <p>Solo un super admin puede autorizar la entrega a otra persona.</p> : null}
                      {solicitud.ayuda === "dejar" && puede ? (
                        <Button disabled={busy} onClick={() => onAyuda(solicitud.id, "autorizar_dejar")}>Autorizar dejar el paquete</Button>
                      ) : null}
                      {solicitud.ayuda === "dejar" && !puede ? <p>Solo un super admin puede autorizar dejar el paquete.</p> : null}
                      {solicitud.tipo === "llamada_cliente" ? (
                        solicitud.llamada_atendida ? (
                          <Button disabled={busy} onClick={() => { void callCenterService.liberarIntento(solicitud.id).then(() => onChanged()).catch(onError); }}>Liberar intento</Button>
                        ) : (
                          <Button disabled={busy} onClick={() => onAtender(solicitud.id)}>Ya llamé al cliente</Button>
                        )
                      ) : !solicitud.ayuda && solicitud.motivo !== "averia" && solicitud.motivo !== "clima" && solicitud.motivo !== "propuesta" ? (
                        <Button disabled={busy} onClick={() => onAtender(solicitud.id)}>Atendido</Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-4">
                <div className="space-y-3 rounded-xl bg-white p-4">
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-2 font-semibold"><Receipt className="h-5 w-5 text-primary" />Comprobantes de hoy</p>
                    <p className="text-sm text-muted-foreground">{row.fotos.length + row.cierres.length} recibos</p>
                  </div>
                  {row.fotos.length === 0 && row.cierres.length === 0 ? <p>No hay comprobantes de hoy.</p> : null}
                  {row.fotos.map((foto) => (
                    <div key={foto.pedido_id} className="flex items-center justify-between gap-3">
                      <p>{foto.numero_pedido} · {foto.metodo}</p>
                      {foto.comprobante_url ? (
                        <button type="button" onClick={() => onReceipt(receiptSrc(foto.comprobante_url), foto.numero_pedido)} aria-label={`Ver comprobante ${foto.numero_pedido}`}>
                          <img src={receiptSrc(foto.comprobante_url)} alt="" className="h-12 w-12 rounded-md object-cover" />
                        </button>
                      ) : <p className="text-sm text-muted-foreground">Sin foto</p>}
                    </div>
                  ))}
                  {row.cierres.map((cierre) => (
                    <button key={cierre.jornada_id} type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={() => cierre.comprobante_url && onReceipt(receiptSrc(cierre.comprobante_url), nombre)}>
                      <span>Depósito ${formatMoney(cierre.efectivo_a_depositar)}</span>
                      <img src={receiptSrc(cierre.comprobante_url)} alt={`Depósito de ${nombre}`} className="h-12 w-12 rounded-md object-cover" />
                    </button>
                  ))}
                </div>
                <div className="space-y-3 rounded-xl bg-white p-4">
                  <p className="flex items-center gap-2 font-semibold"><Phone className="h-5 w-5 text-primary" />Teléfonos</p>
                  <p>Repartidor</p>
                  {row.telefonoRepartidor ? (
                    <button type="button" className="text-left text-lg font-semibold" onClick={() => void navigator.clipboard.writeText(row.telefonoRepartidor || "")}>{row.telefonoRepartidor}</button>
                  ) : <p>Sin teléfono del repartidor</p>}
                  <p>Soporte asignado{row.agente ? ` · ${row.agente.nombre}` : ""}</p>
                  {row.agente ? (
                    <button type="button" className="text-left text-lg font-semibold text-primary" onClick={() => void navigator.clipboard.writeText(row.agente?.telefono || "")}>{row.agente.telefono}</button>
                  ) : <p>Sin agente. La app usa el teléfono de la ciudad.</p>}
                  <p className="text-sm text-muted-foreground">Toca un número para copiarlo.</p>
                </div>
                <div className="space-y-2 rounded-xl bg-white p-4">
                  <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-5 w-5 text-primary" />Incidencias del repartidor</p>
                  <HistorialHoy aprobaciones={row.aprobaciones} fallos={row.fallos} />
                </div>
                <div className="space-y-2 rounded-xl bg-white p-4">
                  <label className="block font-semibold" htmlFor={`respuesta-${id}`}>Escribir al repartidor</label>
                  <Textarea id={`respuesta-${id}`} value={mensaje} onChange={(event) => setMensaje(event.target.value)} placeholder="NIP, autorización o una indicación" />
                  <Button disabled={busy || mensaje.trim().length < 2} onClick={() => {
                    const texto = mensaje.trim();
                    void callCenterService.responder(id, texto).then(() => setMensaje("")).catch(onError);
                  }}>Enviar</Button>
                  <p className="text-sm text-muted-foreground">Llega si la app del repartidor está abierta.</p>
                </div>
                <ActividadExtra
                  driverId={id}
                  ciudadId={row.paradas.find((pedido) => pedido.ciudad_id)?.ciudad_id ?? null}
                  cities={cities}
                  onError={onError}
                  onChanged={onChanged}
                />
              </div>
            </div>
          </div>
        );
      })() : null}
      {resto.length === 0 && !activo ? <p>Nadie en ruta hoy.</p> : resto.length > 0 ? (
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Users className="h-5 w-5 text-primary" />{activo ? "Otros repartidores" : "En turno hoy"}</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {resto.map(([id, nombre]) => {
              const row = ficha(id, nombre);
              return (
                <button
                  key={id}
                  type="button"
                  data-aviso={row.pideAtencion ? "1" : undefined}
                  onClick={() => setElegido(id)}
                  className={`flex items-center justify-between gap-3 rounded-xl px-3 py-3 text-left ${row.pideAtencion ? "aviso-borde bg-white" : "bg-muted/40"}`}
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{iniciales(nombre)}</span>
                    <span>
                      <span className="block font-semibold">{nombre}{row.paradas.some((pedido) => pedido.repartidor?.es_prueba) ? " · Prueba" : ""}</span>
                      <span className="block text-sm text-muted-foreground">{textoCupo(row.paradas.length)}{row.paradas.length >= MAX_PARADAS_DIA ? " · Saturado" : ""}</span>
                    </span>
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${row.cierres.length > 0 ? "bg-zinc-200 text-zinc-600" : row.enRuta ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>{row.cierres.length > 0 ? "Terminó" : row.enRuta ? "En ruta" : "Libre"}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CheckoutDia({
  pedidos,
  solicitudes,
  depositos,
  cities,
  busy,
  puede,
  onCerrar,
  onAprobar,
}: {
  pedidos: PedidoDia[];
  solicitudes: Solicitud[];
  depositos: DepositoRuta[];
  cities: { id: number; nombre: string }[];
  busy: boolean;
  puede: boolean;
  onCerrar: (id: number) => void;
  onAprobar: (id: number) => void;
}) {
  const [q, setQ] = useState("");
  const [ciudad, setCiudad] = useState("all");
  const [elegido, setElegido] = useState<number | null>(null);
  const [confirmar, setConfirmar] = useState<number | null>(null);
  const [extra, setExtra] = useState<{ id: number; nombre_completo: string }[]>([]);
  useEffect(() => {
    if (ciudad === "all") {
      setExtra([]);
      return;
    }
    let vivo = true;
    callCenterService.listRepartidores(Number(ciudad)).then((rows) => {
      if (vivo) setExtra(rows);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [ciudad]);
  const nombres = new Map<number, string>();
  for (const driver of extra) nombres.set(driver.id, driver.nombre_completo);
  for (const pedido of pedidos) {
    if (pedido.repartidor) nombres.set(pedido.repartidor.id, pedido.repartidor.nombre_completo);
  }
  for (const solicitud of solicitudes) {
    if (solicitud.repartidor) nombres.set(solicitud.repartidor.id, solicitud.repartidor.nombre_completo);
  }
  const filtro = q.trim().toLowerCase();
  const lista = [...nombres.entries()]
    .filter(([, nombre]) => nombre.toLowerCase().includes(filtro))
    .filter(([id]) => ciudad === "all" || extra.some((driver) => driver.id === id) || pedidos.some((pedido) => pedido.repartidor?.id === id && String(pedido.ciudad_id) === ciudad))
    .sort((a, b) => a[1].localeCompare(b[1], "es"));
  const activo = lista.find(([id]) => id === elegido) ?? null;
  const resto = activo ? lista.filter(([id]) => id !== activo[0]) : lista;
  const cierresDe = (id: number) => solicitudes.filter((row) => row.tipo === "cierre_dia" && row.repartidor?.id === id);

  return (
    <div className="space-y-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><LogOut className="h-5 w-5 text-primary" />Check-out</h2>
      <div className="flex flex-wrap gap-3">
        <input
          aria-label="Filtrar por nombre"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Filtrar por nombre"
          className="h-10 w-56 rounded-md border bg-background px-3 text-sm"
        />
        <Select value={ciudad} onValueChange={setCiudad}>
          <SelectTrigger className="w-56" aria-label="Filtrar por ciudad"><SelectValue placeholder="Filtrar por Ciudad" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las ciudades</SelectItem>
            {cities.map((city) => <SelectItem key={city.id} value={String(city.id)}>{city.nombre}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {activo ? (() => {
        const [id, nombre] = activo;
        const cierres = cierresDe(id);
        const enviado = depositos.find((row) => row.repartidor_id === id || row.repartidor === nombre);
        const jornadaCerrada = enviado?.estado === "cerrada" || (Boolean(enviado) && cierres.length === 0);
        return (
          <div className="space-y-4 overflow-hidden rounded-xl border-t-4 border-primary bg-white">
            <div className="flex items-center justify-between gap-3 px-4 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{iniciales(nombre)}</span>
                <p className="text-lg font-semibold">{nombre}</p>
              </div>
              <Button variant="outline" onClick={() => setElegido(null)}>Cerrar</Button>
            </div>
            <div className="space-y-3 bg-muted/40 p-4">
              {cierres.length === 0 && enviado ? (
                <div className="space-y-3 rounded-xl bg-white p-4">
                  <p className="font-semibold">{jornadaCerrada ? "El cierre ya se envió y la jornada está cerrada." : "El cierre ya se envió."}</p>
                  <p>Efectivo a depositar ${formatMoney(enviado.efectivo_a_depositar || 0)}</p>
                  {enviado.comprobante_url ? (
                    <img src={receiptSrc(enviado.comprobante_url)} alt={`Comprobante de ${nombre}`} className="max-h-64 w-full rounded-md object-contain" />
                  ) : null}
                </div>
              ) : cierres.length === 0 ? <p>Este repartidor no ha enviado el cierre de hoy.</p> : cierres.map((row) => (
                <div key={row.id} data-aviso="1" className="aviso-rojo space-y-3 rounded-xl bg-white p-4">
                  <p><span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">Check-out pendiente</span></p>
                  <p className="font-semibold">Efectivo a depositar ${formatMoney(row.efectivo_a_depositar || 0)}</p>
                  {row.comprobante_url ? (
                    <img src={receiptSrc(row.comprobante_url)} alt={`Comprobante de ${nombre}`} className="max-h-64 w-full rounded-md object-contain" />
                  ) : <p>Este cierre no trae comprobante.</p>}
                  {puede ? (
                    <Button size="lg" className="h-12 px-8" disabled={busy || !row.comprobante_url} onClick={() => onAprobar(row.id)}>
                      {busy ? "Aprobando…" : "Aprobar Check-out"}
                    </Button>
                  ) : <p>Solo un super admin puede aprobar el check-out.</p>}
                </div>
              ))}
              {puede && !jornadaCerrada ? (
                <Button disabled={busy} onClick={() => setConfirmar(id)}>Cerrar jornada</Button>
              ) : !jornadaCerrada ? <p>Solo un super admin puede cerrar la jornada sin el cierre del repartidor.</p> : null}
            </div>
          </div>
        );
      })() : null}
      {resto.length === 0 && !activo ? <p>Nadie en ruta hoy.</p> : resto.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {resto.map(([id, nombre]) => {
            const pendiente = cierresDe(id).length > 0;
            return (
              <button
                key={id}
                type="button"
                data-aviso={pendiente ? "1" : undefined}
                onClick={() => setElegido(id)}
                className={`flex items-center justify-between gap-3 rounded-xl px-3 py-3 text-left ${pendiente ? "aviso-rojo bg-white" : "bg-muted/40"}`}
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{iniciales(nombre)}</span>
                  <span className="block font-semibold">{nombre}</span>
                </span>
                {pendiente ? <span className="h-2 w-2 rounded-full bg-red-500" aria-label="Cierre por aprobar" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
      <AlertDialog open={confirmar != null} onOpenChange={(open) => { if (!open) setConfirmar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro de que deseas cerrar la jornada de este repartidor?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              const id = confirmar;
              setConfirmar(null);
              if (id != null) onCerrar(id);
            }}>Cerrar jornada</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MapaTab({ titulo, texto, icono: Icono }: { titulo: string; texto: string; icono: typeof Package }) {
  return (
    <div className="mb-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
        <Icono className="h-5 w-5 text-primary" />
        {titulo}
      </h2>
      <p className="mt-1 text-muted-foreground">{texto}</p>
    </div>
  );
}

const CallCenter = () => {
  const { toast } = useToast();
  const stream = useNotificationStream();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab = TAB_ALIAS[tabParam || ""] || "soporte";
  const cargaPanel = useRef<HTMLDivElement>(null);
  const solicitudParam = Number(searchParams.get("solicitud"));
  const cargaId = Number.isFinite(solicitudParam) && solicitudParam > 0 ? solicitudParam : null;
  const avisoParam = Number(searchParams.get("aviso"));
  const avisoId = Number.isFinite(avisoParam) && avisoParam > 0 ? avisoParam : null;
  const avisosCola = stream?.avisos ?? [];
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [pedidos, setPedidos] = useState<PedidoDia[]>([]);
  const [velocidades, setVelocidades] = useState<VelocidadDia[]>([]);
  const [comprobantes, setComprobantes] = useState<ComprobantePago[]>([]);
  const [desdeHistorico, setDesdeHistorico] = useState(hoyMexico);
  const [hastaHistorico, setHastaHistorico] = useState(hoyMexico);
  const [filasHistorico, setFilasHistorico] = useState<ComprobantePago[] | null>(null);
  const [cargandoHistorico, setCargandoHistorico] = useState(false);
  const [corteAbierto, setCorteAbierto] = useState<string | null>(null);
  const [filtroPago, setFiltroPago] = useState("all");
  const [filtroEstadoCobro, setFiltroEstadoCobro] = useState("all");
  const [filtroCobro, setFiltroCobro] = useState("");
  const [notaCobro, setNotaCobro] = useState<Record<number, string>>({});
  const [depositos, setDepositos] = useState<DepositoRuta[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [ciudadId, setCiudadId] = useState<string>("all");
  const [repartidorId, setRepartidorId] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Solicitud | null>(null);
  const [codigoAyuda, setCodigoAyuda] = useState("");
  const [codigoDe, setCodigoDe] = useState<number | null>(null);
  const [nota, setNota] = useState("");
  const [busy, setBusy] = useState(false);
  const [trabajando, setTrabajando] = useState("");
  const [reassignFor, setReassignFor] = useState<PedidoDia | null>(null);
  const [drivers, setDrivers] = useState<RepartidorOpcion[]>([]);
  const [expediente, setExpediente] = useState<RepartidorOpcion[]>([]);
  const [targetDriver, setTargetDriver] = useState<string>("");
  const [nuevoEstado, setNuevoEstado] = useState<string>("");
  const [motivoCierre, setMotivoCierre] = useState("");
  const [estadoBusyIds, setEstadoBusyIds] = useState<number[]>([]);
  const [historial, setHistorial] = useState<CargaValidada[]>([]);
  const [historialId, setHistorialId] = useState<number | null>(null);
  const [historialTick, setHistorialTick] = useState(0);
  const [receipt, setReceipt] = useState<{ url: string; nombre: string; titulo: string } | null>(null);
  const [flujoAbierto, setFlujoAbierto] = useState(false);
  const listGeneration = useRef(0);
  const latestFilters = useRef({ ciudadId, repartidorId });
  const detailRequest = useRef(0);
  const reassignRequest = useRef(0);
  const reassignPedidoId = useRef<number | null>(null);
  const estadoPending = useRef(new Set<number>());
  latestFilters.current = { ciudadId, repartidorId };

  const notify = (error: unknown) => {
    toast({ title: "Call Center", description: errorText(error), variant: "destructive" });
  };

  const rangoEsHoy = (desde: string, hasta: string) => {
    const hoy = hoyMexico();
    return desde === hoy && hasta === hoy;
  };

  const cargarHistorico = (desde: string, hasta: string) => {
    setDesdeHistorico(desde);
    setHastaHistorico(hasta);
    setCorteAbierto(null);
    if (rangoEsHoy(desde, hasta)) {
      setFilasHistorico(null);
      setCargandoHistorico(false);
      return;
    }
    setCargandoHistorico(true);
    void callCenterService.listarComprobantes({ desde, hasta })
      .then(setFilasHistorico)
      .catch(notify)
      .finally(() => setCargandoHistorico(false));
  };

  const hoy = hoyMexico();
  const periodosHistorico = [
    { etiqueta: "Solo hoy", desde: hoy, hasta: hoy },
    { etiqueta: "Ayer", desde: fechaMexico(-1), hasta: fechaMexico(-1) },
    { etiqueta: "Últimos 7 días", desde: fechaMexico(-6), hasta: hoy },
    { etiqueta: "Mes actual", desde: primerDiaMesMexico(), hasta: hoy },
  ];

  const moverParada = async (id: number, direccion: "subir" | "bajar") => {
    try {
      await callCenterService.moverParada(id, direccion);
      await loadLists();
    } catch (error) {
      notify(error);
    }
  };

  const liberarSiguiente = async (id: number) => {
    if (trabajando) return;
    setTrabajando(`liberar:${id}`);
    try {
      await callCenterService.liberarSiguiente(id);
      toast({ title: "Siguiente pedido liberado", description: "El repartidor ya puede ver esa parada en la app." });
      await loadLists();
    } catch (error) {
      notify(error);
    } finally {
      setTrabajando("");
    }
  };

  const loadLists = useCallback(async () => {
    const requestedCiudad = ciudadId;
    const requestedRepartidor = repartidorId;
    const filtersStillMatch = () =>
      latestFilters.current.ciudadId === requestedCiudad && latestFilters.current.repartidorId === requestedRepartidor;
    if (!filtersStillMatch()) return;
    const generation = ++listGeneration.current;
    const filters = {
      ciudadId: ciudadId === "all" ? undefined : Number(ciudadId),
      repartidorId: repartidorId === "all" ? undefined : Number(repartidorId),
    };
    const stillCurrent = () => generation === listGeneration.current && filtersStillMatch();
    try {
      const [nextSolicitudes, nextPedidos, nextVelocidad, nextComprobantes, nextDepositos, nextExpediente] = await Promise.all([
        callCenterService.listSolicitudes(),
        callCenterService.listPedidos(filters),
        callCenterService.listarVelocidad().catch(() => [] as VelocidadDia[]),
        callCenterService.listarComprobantes().catch(() => [] as ComprobantePago[]),
        callCenterService.listarDepositos().catch(() => [] as DepositoRuta[]),
        filters.ciudadId
          ? callCenterService.listRepartidores(filters.ciudadId).catch(() => [] as RepartidorOpcion[])
          : Promise.resolve([] as RepartidorOpcion[]),
      ]);
      if (!stillCurrent()) return;
      setSolicitudes(nextSolicitudes);
      setPedidos(nextPedidos);
      setVelocidades(nextVelocidad);
      setComprobantes(nextComprobantes);
      setDepositos(nextDepositos);
      setExpediente(nextExpediente);
      setSelectedId((current) => keepSelection(current));
    } catch (error) {
      if (!stillCurrent()) return;
      throw error;
    }
  }, [ciudadId, repartidorId]);

  const openValidacion = (id: number) => {
    setSearchParams({ tab: "checkin", solicitud: String(id) });
  };

  useEffect(() => {
    if (!cargaId || tab !== "checkin") return;
    cargaPanel.current?.scrollIntoView({ block: "nearest" });
  }, [cargaId, tab]);

  const closeValidacion = () => {
    setSearchParams({ tab: "checkin" });
  };

  const onTab = (value: string) => {
    setSearchParams({ tab: value });
  };

  useEffect(() => {
    void citiesService.getActiveCities().then((response) => setCities(response.data.cities)).catch(notify);
  }, []);

  useEffect(() => {
    if (tab !== "checkin" && tab !== "soporte") return;
    let stop = false;
    void callCenterService.listCargasValidadas().then((rows) => {
      if (!stop) setHistorial(rows);
    }).catch((error) => {
      if (!stop) toast({ title: "Call Center", description: errorText(error), variant: "destructive" });
    });
    return () => {
      stop = true;
    };
  }, [tab, historialTick, toast]);

  useEffect(() => {
    let stop = false;
    let inFlight = false;
    let failureNotified = false;
    const run = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        await loadLists();
        failureNotified = false;
      } catch (error) {
        if (!stop && !failureNotified) {
          failureNotified = true;
          notify(error);
        }
      } finally {
        inFlight = false;
      }
    };
    void run();
    const timer = setInterval(run, 5000);
    const unsubscribe = stream?.subscribe((event) => {
      if (event.type === "reconnect") {
        void run();
        return;
      }
      const tipo = event.payload?.datos?.tipo;
      if (typeof tipo === "string" && LIVE_TIPOS.has(tipo)) void run();
    });
    return () => {
      stop = true;
      listGeneration.current += 1;
      clearInterval(timer);
      unsubscribe?.();
    };
  }, [loadLists, stream]);

  const dismissDetail = () => {
    detailRequest.current += 1;
    setDetail(null);
    setCodigoAyuda("");
    setCodigoDe(null);
    setSelectedId(null);
  };

  const openSolicitud = async (id: number) => {
    const requestId = ++detailRequest.current;
    try {
      const next = await callCenterService.getSolicitud(id);
      if (requestId !== detailRequest.current) return;
      setSelectedId(id);
      setDetail(next);
      setNota("");
    } catch (error) {
      if (requestId !== detailRequest.current) return;
      notify(error);
    }
  };

  const openedAviso = useRef<number | null>(null);
  useEffect(() => {
    if (!avisoId || (tab !== "despacho" && tab !== "soporte") || openedAviso.current === avisoId) return;
    openedAviso.current = avisoId;
    stream?.dismissAviso(String(avisoId));
    if (tab === "despacho") void openSolicitud(avisoId);
  }, [avisoId, tab, stream]);

  const marcas = tab === "checkin"
    ? solicitudes.filter((row) => row.tipo === "check_in").length
    : tab === "despacho"
      ? solicitudes.filter((row) => row.tipo === "llamada_cliente").length
      : tab === "soporte"
        ? solicitudes.filter((row) => row.tipo === "soporte").length
        : tab === "checkout"
          ? solicitudes.filter((row) => row.tipo === "cierre_dia").length
          : pedidos.filter((row) => (row.estado === "no_entregado" || row.estado_entrega === "fallido") && !row.incidencia && String(row.fecha_incidencia || row.fecha_ruta || "").slice(0, 10) >= "2026-11-12").length;
  useEffect(() => {
    if (!marcas) return;
    document.querySelector("[data-aviso='1']")?.scrollIntoView({ block: "nearest" });
  }, [tab, marcas]);

  const afterAction = async (error?: unknown) => {
    if (error) {
      notify(error);
      if (shouldRefreshAfter(errorStatus(error))) {
        try { await loadLists(); } catch (refreshError) { notify(refreshError); }
      }
      return;
    }
    try { await loadLists(); } catch (refreshError) { notify(refreshError); }
  };

  const aprobarCierre = async (id: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await callCenterService.liberarCierre(id);
      toast({ title: "Día completado", description: result.cerrado_por_nombre || undefined });
      setSolicitudes((rows) => rows.filter((row) => row.id !== id && !(row.tipo === "cierre_dia" && row.repartidor?.id === solicitudes.find((item) => item.id === id)?.repartidor?.id)));
      stream?.dismissAviso(String(id));
      if (detail?.id === id) dismissDetail();
      await afterAction();
    } catch (error) {
      await afterAction(error);
    } finally {
      setBusy(false);
    }
  };

  const cerrarDirecto = async (id: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await callCenterService.cierreDirecto(id);
      toast({ title: "Jornada cerrada", description: result.cerrado_por_nombre || undefined });
      await afterAction();
    } catch (error) {
      await afterAction(error);
    } finally {
      setBusy(false);
    }
  };

  const atender = async (id = detail?.id) => {
    if (!id || busy) return;
    setBusy(true);
    try {
      await callCenterService.atender(id, nota.trim() || undefined);
      toast({ title: "Solicitud atendida" });
      dismissDetail();
      await afterAction();
    } catch (error) {
      await afterAction(error);
    } finally {
      setBusy(false);
    }
  };

  const closeReassign = () => {
    reassignRequest.current += 1;
    reassignPedidoId.current = null;
    setReassignFor(null);
    setNuevoEstado("");
    setMotivoCierre("");
  };

  const openCambios = async (pedido: PedidoDia) => {
    const requestId = ++reassignRequest.current;
    reassignPedidoId.current = pedido.id;
    setReassignFor(pedido);
    setDrivers([]);
    setTargetDriver("");
    setNuevoEstado("");
    setMotivoCierre("");
    if (!pedido.ciudad_id || !canReassign(pedido.estado)) return;
    try {
      const next = await callCenterService.listRepartidores(pedido.ciudad_id);
      if (requestId !== reassignRequest.current || reassignPedidoId.current !== pedido.id) return;
      setDrivers(next);
    } catch (error) {
      if (requestId !== reassignRequest.current || reassignPedidoId.current !== pedido.id) return;
      setDrivers([]);
      notify(error);
    }
  };

  const aplicarEstado = async () => {
    if (!reassignFor || !nuevoEstado || estadoPending.current.has(reassignFor.id)) return;
    const pedido = reassignFor;
    const estado = nuevoEstado;
    estadoPending.current.add(pedido.id);
    setEstadoBusyIds([...estadoPending.current]);
    try {
      await callCenterService.cambiarEstado(pedido.id, estado);
      toast({ title: "Estado actualizado" });
      closeReassign();
      await loadLists();
    } catch (error) {
      await afterAction(error);
    } finally {
      estadoPending.current.delete(pedido.id);
      setEstadoBusyIds([...estadoPending.current]);
    }
  };

  const resolverAyuda = async (id: number, accion: "ver_codigo" | "aprobar_codigo" | "autorizar_tercero" | "autorizar_dejar") => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await callCenterService.resolverAyuda(id, accion);
      if (accion === "ver_codigo") {
        setCodigoAyuda(result.codigo || "");
        setCodigoDe(id);
      } else {
        toast({ title: accion === "aprobar_codigo" ? "Entrega aprobada sin código" : accion === "autorizar_dejar" ? "Ya puede dejar el paquete" : "Entrega a otra persona autorizada" });
        if (detail?.id === id) dismissDetail();
        await loadLists();
      }
    } catch (error) {
      notify(error);
    } finally {
      setBusy(false);
    }
  };

  const aCola = async (id: number) => {
    const manana = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const fecha = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(manana);
    try {
      await callCenterService.reagendar(id, fecha, "A la cola de planeación");
      toast({ title: "Pedido en la cola de planeación" });
      await loadLists();
    } catch (error) {
      notify(error);
    }
  };

  const cerrarSinCodigo = async () => {
    if (!reassignFor || busy || motivoCierre.trim().length < 5) return;
    setBusy(true);
    try {
      await callCenterService.cerrarSinCodigo(reassignFor.id, motivoCierre.trim());
      toast({ title: "Pedido cerrado sin código", description: "Quedó como no entregado y el motivo se guardó en el historial." });
      closeReassign();
      await loadLists();
    } catch (error) {
      notify(error);
    } finally {
      setBusy(false);
    }
  };

  const confirmReassign = async () => {
    if (!reassignFor || !targetDriver || busy) return;
    setBusy(true);
    try {
      await callCenterService.reasignar(reassignFor.id, Number(targetDriver));
      toast({ title: "Pedido reasignado" });
      closeReassign();
      await loadLists();
    } catch (error) {
      await afterAction(error);
    } finally {
      setBusy(false);
    }
  };

  const driverOptions = Array.from(
    new Map(pedidos.filter((row) => row.repartidor).map((row) => [row.repartidor!.id, row.repartidor!])).values()
  );

  const pendientes = solicitudes.filter((row) => row.tipo === "check_in");
  return (
    <div className="min-h-full bg-slate-50">
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Headphones className="h-8 w-8 text-primary" />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Call Center</h1>
          <p className="text-muted-foreground">
            Gestión de solicitudes, despacho y validación en tiempo real
          </p>
        </div>
      </div>
      {expediente.some((driver) => !driver.es_prueba && driver.siniestro_completo === false) ? (
        <div className="rounded-lg bg-amber-100 px-4 py-3 text-sm text-amber-950">
          Hay repartidores sin el expediente de siniestro completo. No se les pueden asignar pedidos hasta completar vigencia y foto de la licencia, INE, seguro social, tipo de sangre y el comprobante. Los de prueba sí se pueden asignar, pero conviene completarlos.
        </div>
      ) : null}
      <Collapsible open={flujoAbierto} onOpenChange={setFlujoAbierto} className="rounded-lg bg-primary/10">
        <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-primary">
          <span className="inline-flex items-center gap-2"><Headphones className="h-4 w-4" />Cómo funciona Call Center</span>
          <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${flujoAbierto ? "rotate-180" : ""}`} />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <FlujoPasos
            columnas={2}
            className="px-4 pb-4"
            numeroClassName="bg-background text-primary"
            textoClassName="text-foreground/80"
            pasos={[
              { titulo: "Cola", texto: "El repartidor llega al pedir la validación, una llamada, soporte o el cierre. El aviso del menú abre la pestaña que toca." },
              { titulo: "Validación de carga", texto: "En Por validar pulsa Aprobar y después Aprobar carga. Con eso el repartidor puede iniciar la ruta." },
              { titulo: "Soporte en ruta", texto: "El perfil muestra el teléfono del repartidor y el de soporte, para copiar. Solo un super admin autoriza sin código, a terceros o cambia contactos." },
              { titulo: "Cierre e incidencias", texto: "Solo un super admin aprueba el check-out o cierra la jornada directo. Si nadie recibió el pedido, pasa al día siguiente y el cliente recibe WhatsApp para reprogramar." },
            ]}
          />
        </CollapsibleContent>
      </Collapsible>
      <Tabs value={tab} onValueChange={onTab}>
        <div className="overflow-hidden rounded-xl bg-white shadow-sm">
          <TabsList className="flex h-auto w-full justify-start gap-0 overflow-x-auto rounded-none border-b bg-transparent p-0">
            <TabsTrigger value="checkin" className="rounded-none border-b-4 border-transparent bg-transparent px-4 py-3 shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"><TabAviso rojo n={solicitudes.filter((row) => row.tipo === "check_in").length}><ClipboardCheck className="h-4 w-4" /> Validación de cargas</TabAviso></TabsTrigger>
            <TabsTrigger value="despacho" className="rounded-none border-b-4 border-transparent bg-transparent px-4 py-3 shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"><TabAviso n={solicitudes.filter((row) => row.tipo === "llamada_cliente").length}><Package className="h-4 w-4" /> Operación</TabAviso></TabsTrigger>
            <TabsTrigger value="soporte" className="rounded-none border-b-4 border-transparent bg-transparent px-4 py-3 shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"><TabAviso n={solicitudes.filter((row) => row.tipo === "soporte").length}><LifeBuoy className="h-4 w-4" /> Soporte en Ruta</TabAviso></TabsTrigger>
            <TabsTrigger value="checkout" className="rounded-none border-b-4 border-transparent bg-transparent px-4 py-3 shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"><TabAviso rojo n={solicitudes.filter((row) => row.tipo === "cierre_dia").length}><LogOut className="h-4 w-4" /> Check-out (Cierres)</TabAviso></TabsTrigger>
            <TabsTrigger value="incidencias" className="rounded-none border-b-4 border-transparent bg-transparent px-4 py-3 shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"><TabAviso n={solicitudes.filter((row) => row.tipo === "soporte" || row.tipo === "llamada_cliente").length + pedidos.filter((row) => (row.estado === "no_entregado" || row.estado_entrega === "fallido") && !row.incidencia && String(row.fecha_incidencia || row.fecha_ruta || "").slice(0, 10) >= "2026-11-12").length}><AlertTriangle className="h-4 w-4" /> Incidencias</TabAviso></TabsTrigger>
          </TabsList>
        </div>
        <div className="rounded-xl bg-white p-6 shadow-sm">
        <TabsContent value="despacho" className="mt-0 space-y-6">
          <MapaTab icono={Package} titulo="Operación" texto="Pedidos del día, comprobantes y el botón Liberar siguiente." />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Inbox className="h-5 w-5 text-primary" />Cola</CardTitle>
          <CardDescription>Solicitudes que esperan atención</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tipo</TableHead>
                <TableHead>Repartidor</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Pedido</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {solicitudes.filter((row) => row.tipo !== "cierre_dia").length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    No hay solicitudes en la cola
                  </TableCell>
                </TableRow>
              ) : solicitudes.filter((row) => row.tipo !== "cierre_dia").map((row) => {
                const fresco = avisosCola.some((aviso) => aviso.id === String(row.id));
                const historico = row.alerta === false && (row.tipo === "llamada_cliente" || row.tipo === "soporte");
                const rojo = row.tipo === "check_in";
                const alerta = !historico && (fresco || row.tipo === "soporte" || row.tipo === "llamada_cliente");
                return (
                <TableRow
                  key={row.id}
                  data-aviso={rojo || alerta ? "1" : undefined}
                  onClick={() => {
                    stream?.dismissAviso(String(row.id));
                    if (row.tipo === "check_in") {
                      openValidacion(row.id);
                      return;
                    }
                    void openSolicitud(row.id);
                  }}
                  className={`cursor-pointer ${rojo ? "aviso-rojo" : alerta ? "aviso-borde" : ""}`}
                >
                  <TableCell>
                    <span className="inline-flex items-center gap-2">
                      {row.tipo === "check_in" ? <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">Pendiente</span> : null}
                      {TIPO[row.tipo] || row.tipo}
                    </span>
                  </TableCell>
                  <TableCell>{row.repartidor?.nombre_completo || "—"}</TableCell>
                  <TableCell>{row.fecha} · {row.hora}</TableCell>
                  <TableCell>{row.numero_pedido || "—"}</TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Package className="h-5 w-5 text-primary" />Pedidos del día</CardTitle>
          <CardDescription>Pedidos asignados para hoy</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex items-center space-x-2">
            <Select value={ciudadId} onValueChange={(value) => { setCiudadId(value); setRepartidorId("all"); }}>
              <SelectTrigger className="w-56"><SelectValue placeholder="Ciudad" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las ciudades</SelectItem>
                {cities.map((city) => <SelectItem key={city.id} value={String(city.id)}>{city.nombre}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={repartidorId} onValueChange={setRepartidorId}>
              <SelectTrigger className="w-56"><SelectValue placeholder="Repartidor" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los repartidores</SelectItem>
                {driverOptions.map((driver) => <SelectItem key={driver.id} value={String(driver.id)}>{etiquetaDriver(driver)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <FlujoPasos
            className="mb-4 rounded-lg bg-muted p-4"
            pasos={[
              { titulo: "Ventana", texto: "La ventana es la que eligió el cliente: mañana, tarde o cualquier hora." },
              { titulo: "Orden", texto: "Subir y Bajar cambian el lugar de la parada en la ruta." },
              { titulo: "Liberar", texto: "Al cerrar una entrega, la app abre sola la siguiente parada. Liberar siguiente sigue disponible si hay que adelantarla." },
              { titulo: "Cambiar", texto: "Cambiar sirve para el estado del pedido o para pasarlo a otro repartidor." },
            ]}
          />
          <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pedido</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Teléfono</TableHead>
                <TableHead>Dirección</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Ventana</TableHead>
                <TableHead>Comprobante</TableHead>
                <TableHead>Repartidor</TableHead>
                <TableHead>Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pedidos.filter((row) => row.estado !== "entregado" && row.estado_entrega !== "entregado").length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                    No hay pedidos para los filtros seleccionados
                  </TableCell>
                </TableRow>
              ) : pedidos.filter((row) => row.estado !== "entregado" && row.estado_entrega !== "entregado").map((row) => (
                <TableRow key={row.ruta_pedido_id}>
                  <TableCell>{row.numero_pedido}</TableCell>
                  <TableCell>{row.cliente || "—"}</TableCell>
                  <TableCell>{row.telefono ? <a href={`tel:${row.telefono}`}>{row.telefono}</a> : "—"}</TableCell>
                  <TableCell>{row.direccion || "—"}</TableCell>
                  <TableCell>
                    {row.estado_entrega === "fallido" ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Reagendado</span> : <OrderStatus estado={row.estado} modificado={row.modificado} />}
                    {row.metodo_pago ? <p>Registrado: {row.metodo_pago}{row.modificado ? ". Cobro distinto." : ""}</p> : null}
                  </TableCell>
                  <TableCell>
                    <p className="text-sm">{textoVentana(row.ventana, row.horario_preferente)}</p>
                  </TableCell>
                  <TableCell>
                    {row.comprobante_url ? (
                      <button
                        type="button"
                        className="overflow-hidden rounded-md border bg-muted"
                        onClick={() => setReceipt({ url: receiptSrc(row.comprobante_url), nombre: `comprobante-${row.numero_pedido}`, titulo: `Comprobante ${row.numero_pedido}` })}
                        aria-label={`Ver comprobante del pedido ${row.numero_pedido}`}
                      >
                        <img
                          src={receiptSrc(row.comprobante_url)}
                          alt={`Comprobante del pedido ${row.numero_pedido}`}
                          className="h-12 w-12 object-cover"
                        />
                      </button>
                    ) : "—"}
                  </TableCell>
                  <TableCell>{row.repartidor?.nombre_completo || "—"}</TableCell>
                  <TableCell>
                    <div className="flex w-44 flex-col gap-1.5">
                      <div className="flex gap-1">
                        <Button variant="outline" size="sm" className="flex-1" onClick={() => void moverParada(row.id, "subir")}>Subir</Button>
                        <Button variant="outline" size="sm" className="flex-1" onClick={() => void moverParada(row.id, "bajar")}>Bajar</Button>
                      </div>
                      <Button size="sm" disabled={trabajando !== ""} onClick={() => void liberarSiguiente(row.id)}>
                        {trabajando === `liberar:${row.id}` ? <Loader2 className="animate-spin" /> : null}
                        {trabajando === `liberar:${row.id}` ? "Liberando…" : "Liberar siguiente"}
                      </Button>
                      {row.estado_entrega === "fallido" ? <Button variant="outline" size="sm" onClick={() => void aCola(row.id)}>A la cola</Button> : null}
                      {statusOptions(row.estado).length > 0 || canReassign(row.estado) ? (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={estadoBusyIds.includes(row.id)}
                          onClick={() => void openCambios(row)}
                        >
                          {estadoBusyIds.includes(row.id) ? "Cambiando…" : "Cambiar"}
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Receipt className="h-5 w-5 text-primary" />Histórico de evidencias</CardTitle>
          <CardDescription>Pago, foto de entrega y depósito. Un corte por repartidor y día.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Periodo</span>
              {periodosHistorico.map((periodo) => {
                const activo = periodo.desde === desdeHistorico && periodo.hasta === hastaHistorico;
                return (
                  <Button
                    key={periodo.etiqueta}
                    size="sm"
                    variant={activo ? "default" : "outline"}
                    onClick={() => cargarHistorico(periodo.desde, periodo.hasta)}
                  >
                    {periodo.etiqueta}
                  </Button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 text-sm">
                <span className="block">Desde</span>
                <DateField
                  className="w-44"
                  value={desdeHistorico}
                  onChange={(desde) => {
                    if (!desde || !hastaHistorico) {
                      setDesdeHistorico(desde);
                      return;
                    }
                    cargarHistorico(desde, hastaHistorico);
                  }}
                />
              </label>
              <span className="hidden pb-2 text-muted-foreground sm:inline">→</span>
              <label className="space-y-1 text-sm">
                <span className="block">Hasta</span>
                <DateField
                  className="w-44"
                  value={hastaHistorico}
                  onChange={(hasta) => {
                    if (!desdeHistorico || !hasta) {
                      setHastaHistorico(hasta);
                      return;
                    }
                    cargarHistorico(desdeHistorico, hasta);
                  }}
                />
              </label>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={filtroCobro}
                onChange={(event) => setFiltroCobro(event.target.value)}
                placeholder="Buscar por repartidor o ciudad"
                className="pl-9"
              />
            </div>
            <Select value={filtroPago} onValueChange={setFiltroPago}>
              <SelectTrigger className="w-full sm:w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los métodos</SelectItem>
                <SelectItem value="efectivo">Efectivo</SelectItem>
                <SelectItem value="transferencia">Transferencia</SelectItem>
                <SelectItem value="mixto">Mixto</SelectItem>
                <SelectItem value="tarjeta">Tarjeta</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filtroEstadoCobro} onValueChange={setFiltroEstadoCobro}>
              <SelectTrigger className="w-full sm:w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todo el cobro</SelectItem>
                <SelectItem value="completo">Cobro completo</SelectItem>
                <SelectItem value="falta cobro">Falta cobro</SelectItem>
                <SelectItem value="falta comprobante">Falta comprobante</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              aria-label="Actualizar evidencias"
              disabled={cargandoHistorico}
              onClick={() => {
                if (rangoEsHoy(desdeHistorico, hastaHistorico)) {
                  void loadLists().catch(notify);
                  return;
                }
                cargarHistorico(desdeHistorico, hastaHistorico);
              }}
            >
              <RefreshCw className={cargandoHistorico ? "animate-spin" : ""} />
            </Button>
          </div>
          {cargandoHistorico ? <p className="text-sm">Cargando comprobantes…</p> : (() => {
            const fuente = rangoEsHoy(desdeHistorico, hastaHistorico) ? comprobantes : (filasHistorico || []);
            const q = filtroCobro.trim().toLowerCase();
            const visibles = fuente.filter((row) => {
              if (filtroPago !== "all" && row.metodo !== filtroPago) return false;
              if (filtroEstadoCobro !== "all" && row.estado_cobro !== filtroEstadoCobro) return false;
              if (!q) return true;
              return `${row.repartidor || ""} ${row.ciudad || ""}`.toLowerCase().includes(q);
            });
            const grupos = agruparCortes(visibles);
            const abrir = (url: string | null | undefined, nombre: string, titulo: string) => {
              if (!url) return;
              setReceipt({ url: receiptSrc(url), nombre, titulo });
            };
            const refrescarFilas = () => {
              if (rangoEsHoy(desdeHistorico, hastaHistorico)) return loadLists();
              return callCenterService.listarComprobantes({ desde: desdeHistorico, hasta: hastaHistorico }).then(setFilasHistorico);
            };
            return (
            <div className="space-y-3">
              <p className="text-sm">
                <span className="mr-2 inline-block h-2 w-2 rounded-full bg-emerald-500 align-middle" />
                Mostrando {grupos.length} {grupos.length === 1 ? "corte" : "cortes"} del {fechaCorta(desdeHistorico)} al {fechaCorta(hastaHistorico)}
              </p>
              <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-left">Fecha corte</TableHead>
                    <TableHead className="text-left">Repartidor y ciudad</TableHead>
                    <TableHead className="text-left">Método cobro</TableHead>
                    <TableHead className="text-left">Recaudado</TableHead>
                    <TableHead className="text-left">Evidencias</TableHead>
                    <TableHead className="text-left">Estado depósito</TableHead>
                    <TableHead className="text-left">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {grupos.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No hay comprobantes con ese filtro.</TableCell>
                    </TableRow>
                  ) : grupos.map((grupo) => {
                    const abierto = corteAbierto === grupo.key;
                    const recaudado = grupo.pedidos.reduce((sum, row) => sum + (Number(row.monto) || 0), 0);
                    const metodos = [...new Set(grupo.pedidos.map((row) => etiquetaMetodo(row.metodo || row.metodo_pedido)))].join(" · ");
                    const pagos = grupo.pedidos.filter((row) => row.comprobante_url).length;
                    const entregas = grupo.pedidos.filter((row) => row.evidencia_url).length;
                    const completos = grupo.pedidos.filter((row) => row.estado_cobro === "completo").length;
                    const depositoEtiqueta = grupo.deposito_url ? "Liquidado" : grupo.efectivo > 0 ? "Pendiente" : "Sin depósito";
                    return (
                      <Fragment key={grupo.key}>
                        <TableRow data-state={abierto ? "selected" : undefined}>
                          <TableCell className="text-left">
                            <p className="font-semibold">{fechaCorta(grupo.fecha)}</p>
                          </TableCell>
                          <TableCell className="text-left">
                            <p className="font-semibold">{grupo.nombre}</p>
                            <p className="text-sm text-muted-foreground">{grupo.ciudad || "Sin ciudad"}</p>
                          </TableCell>
                          <TableCell className="text-left">{metodos || "Sin método"}</TableCell>
                          <TableCell className="text-left">
                            <p className="font-semibold">${formatMoney(recaudado)}</p>
                            <p className={`text-sm ${completos === grupo.pedidos.length ? "text-emerald-700" : "text-amber-800"}`}>
                              {grupo.pedidos.length === 0 ? "" : completos === grupo.pedidos.length ? "Comprobado 100%" : `${completos} de ${grupo.pedidos.length} completos`}
                            </p>
                          </TableCell>
                          <TableCell className="text-left">
                            <div className="flex flex-wrap gap-1">
                              {pagos ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{pagos} {pagos === 1 ? "pago" : "pagos"}</span> : null}
                              {entregas ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">{entregas} {entregas === 1 ? "entrega" : "entregas"}</span> : null}
                              {grupo.deposito_url ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Depósito</span> : null}
                              {!pagos && !entregas && !grupo.deposito_url ? <span className="text-sm text-muted-foreground">Sin fotos</span> : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-left">
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${grupo.deposito_url ? "bg-emerald-100 text-emerald-800" : grupo.efectivo > 0 ? "bg-amber-100 text-amber-900" : "bg-muted text-muted-foreground"}`}>
                              {depositoEtiqueta}
                            </span>
                          </TableCell>
                          <TableCell className="text-left">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={abierto ? `Cerrar corte de ${grupo.nombre}` : `Ver corte de ${grupo.nombre}`}
                              aria-expanded={abierto}
                              onClick={() => setCorteAbierto(abierto ? null : grupo.key)}
                            >
                              <Eye />
                            </Button>
                          </TableCell>
                        </TableRow>
                        {abierto ? (
                          <TableRow>
                            <TableCell colSpan={7} className="bg-muted/40 text-left">
                              <div className="space-y-4 p-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  {grupo.deposito_url ? (
                                    <button type="button" className="flex items-center gap-3 text-left" onClick={() => abrir(grupo.deposito_url, `deposito-${grupo.nombre}`, `Depósito de ${grupo.nombre}`)}>
                                      <img src={receiptSrc(grupo.deposito_url)} alt={`Depósito de ${grupo.nombre}`} className="h-12 w-12 rounded-md object-cover" />
                                      <span>Depósito{grupo.efectivo ? ` $${formatMoney(grupo.efectivo)}` : ""}</span>
                                    </button>
                                  ) : <span className="text-sm text-muted-foreground">Sin foto de depósito</span>}
                                  {grupo.id && grupo.fecha ? (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => {
                                        void callCenterService.corte(grupo.id, grupo.fecha)
                                          .then((data) => descargarHoja(hojaDesdeParadas({
                                            fecha: data.fecha,
                                            repartidor: data.repartidor.nombre_completo,
                                            ciudad: data.ciudad || "",
                                            km_esperados: data.km_esperados,
                                            paradas: data.paradas,
                                          }), "corte"))
                                          .catch(notify);
                                      }}
                                    >
                                      <Download className="h-4 w-4" /> Exportar corte
                                    </Button>
                                  ) : null}
                                </div>
                                {grupo.pedidos.map((row) => (
                                  <div key={row.pedido_id} className="space-y-2 text-sm">
                                    <div className="flex items-start justify-between gap-3">
                                      <div>
                                        <p className="font-medium">{row.numero_pedido}</p>
                                        <p>
                                          Pedido: {row.metodo_pedido || "sin método"}
                                          {row.metodo && row.metodo !== row.metodo_pedido ? ` · cobrado: ${row.metodo}` : ""}
                                          {row.monto ? ` · total $${formatMoney(row.monto)}` : ""}
                                        </p>
                                        {(row.monto_efectivo || row.monto_transferencia) ? (
                                          <p>
                                            {row.monto_efectivo ? `Efectivo $${formatMoney(row.monto_efectivo)}` : ""}
                                            {row.monto_efectivo && row.monto_transferencia ? " · " : ""}
                                            {row.monto_transferencia ? `Transferencia $${formatMoney(row.monto_transferencia)}` : ""}
                                          </p>
                                        ) : null}
                                        {row.receptor_nombre ? <p>Recibió {row.receptor_nombre}</p> : null}
                                        {row.dejar_lugar ? <p>Dejado en {row.dejar_lugar}</p> : null}
                                        {etiquetaCobro(row.estado_cobro) ? <Badge className={`mt-1 ${claseCobro(row.estado_cobro)}`}>{etiquetaCobro(row.estado_cobro)}</Badge> : null}
                                        {row.nota ? <p>{row.nota}</p> : null}
                                      </div>
                                      <div className="flex flex-wrap gap-2">
                                        {(row.comprobante_urls?.length ? row.comprobante_urls : row.comprobante_url ? [row.comprobante_url] : []).map((url) => (
                                          <button key={url} type="button" className="overflow-hidden rounded-md border bg-muted" onClick={() => abrir(url, `comprobante-${row.numero_pedido}`, `Comprobante ${row.numero_pedido}`)} aria-label={`Ver comprobante ${row.numero_pedido}`}>
                                            <img src={receiptSrc(url)} alt="" className="h-12 w-12 object-cover" />
                                          </button>
                                        ))}
                                        {!row.comprobante_url && row.puede_subir ? (
                                          <label className="cursor-pointer text-sm font-medium text-primary">
                                            Subir foto
                                            <input
                                              type="file"
                                              accept="image/*"
                                              className="hidden"
                                              onChange={(event) => {
                                                const file = event.target.files?.[0];
                                                event.target.value = "";
                                                if (!file) return;
                                                void callCenterService.subirComprobante(row.pedido_id, file)
                                                  .then(() => refrescarFilas())
                                                  .catch(notify);
                                              }}
                                            />
                                          </label>
                                        ) : null}
                                        {(row.evidencia_urls?.length ? row.evidencia_urls : row.evidencia_url ? [row.evidencia_url] : []).map((url) => (
                                          <button key={url} type="button" className="overflow-hidden rounded-md border bg-muted" onClick={() => abrir(url, `evidencia-${row.numero_pedido}`, `Evidencia ${row.numero_pedido}`)} aria-label={`Ver evidencia ${row.numero_pedido}`}>
                                            <img src={receiptSrc(url)} alt="" className="h-12 w-12 object-cover" />
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                    <div className="flex gap-2">
                                      <Input
                                        value={notaCobro[row.pedido_id] || ""}
                                        onChange={(event) => setNotaCobro((prev) => ({ ...prev, [row.pedido_id]: event.target.value }))}
                                        placeholder="Comentario de este comprobante"
                                      />
                                      <Button variant="outline" onClick={() => {
                                        const texto = (notaCobro[row.pedido_id] || "").trim();
                                        if (texto.length < 2) return;
                                        void callCenterService.anotarComprobante(row.pedido_id, texto)
                                          .then(() => refrescarFilas())
                                          .catch(notify);
                                      }}>Guardar</Button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
              </div>
            </div>
            );
          })()}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Wallet className="h-5 w-5 text-primary" />Depósitos del día</CardTitle>
          <CardDescription>Siguen visibles después de liberar el cierre</CardDescription>
        </CardHeader>
        <CardContent>
          {depositos.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay depósitos de hoy.</p>
          ) : (
            <div className="space-y-3">
              {depositos.map((row) => (
                <div key={row.jornada_id} className="flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium">{row.repartidor || "Repartidor"}</p>
                    <p className="text-muted-foreground">Efectivo ${formatMoney(row.efectivo_a_depositar)}</p>
                  </div>
                  {row.comprobante_url ? (
                    <button
                      type="button"
                      className="overflow-hidden rounded-md border bg-muted"
                      onClick={() => setReceipt({ url: receiptSrc(row.comprobante_url), nombre: `deposito-${row.repartidor || "repartidor"}`, titulo: `Depósito de ${row.repartidor || "repartidor"}` })}
                      aria-label={`Ver depósito de ${row.repartidor || "repartidor"}`}
                    >
                      <img src={receiptSrc(row.comprobante_url)} alt="" className="h-12 w-12 object-cover" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={detail != null} onOpenChange={(open) => { if (!open) dismissDetail(); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{detail ? TIPO[detail.tipo] : ""}</DialogTitle></DialogHeader>
          {detail && detail.tipo === "cierre_dia" && (
            <div className="space-y-3">
              <p>{detail.repartidor?.nombre_completo || "Repartidor"}</p>
              <p>Efectivo a depositar ${formatMoney(detail.efectivo_a_depositar || 0)}</p>
              {detail.comprobante_url ? (
                <button
                  type="button"
                  className="block overflow-hidden rounded-md border"
                  onClick={() => setReceipt({
                    url: receiptSrc(detail.comprobante_url),
                    nombre: `deposito-${detail.repartidor?.nombre_completo || "repartidor"}`,
                    titulo: `Depósito de ${detail.repartidor?.nombre_completo || "repartidor"}`,
                  })}
                >
                  <img
                    src={receiptSrc(detail.comprobante_url)}
                    alt="Comprobante del depósito"
                    className="max-h-64 w-full object-contain"
                  />
                </button>
              ) : null}
              {puedeAutorizarExcepcion() ? (
                <Button size="lg" className="h-12 px-8" disabled={busy} onClick={() => detail && void aprobarCierre(detail.id)}>
                  {busy ? <Loader2 className="animate-spin" /> : null}
                  {busy ? "Aprobando…" : "Aprobar Check-out"}
                </Button>
              ) : <p>Solo un super admin puede aprobar el check-out.</p>}
            </div>
          )}
          {detail && detail.tipo !== "check_in" && detail.tipo !== "cierre_dia" && (
            <div className="space-y-3">
              <p>{detail.repartidor?.nombre_completo}</p>
              <p>Pedido {detail.numero_pedido || "—"}</p>
              <p>{detail.cliente}</p>
              {detail.telefono && <a href={`tel:${detail.telefono}`}>{detail.telefono}</a>}
              <p>{detail.direccion}</p>
              <p>{detail.motivo}</p>
              {detail.ayuda === "codigo" && (
                <div className="space-y-2 rounded-md bg-primary/10 p-3">
                  <p className="text-sm">El repartidor no tiene el código del cliente.</p>
                  {codigoAyuda ? <p className="text-2xl font-semibold tracking-widest">{codigoAyuda}</p> : (
                    <Button variant="outline" className="border-primary" disabled={busy} onClick={() => void resolverAyuda(detail.id, "ver_codigo")}>Ver código</Button>
                  )}
                  {puedeAutorizarExcepcion() ? (
                    <Button disabled={busy} onClick={() => void resolverAyuda(detail.id, "aprobar_codigo")}>Aprobar entrega sin código</Button>
                  ) : (
                    <p className="text-sm">Solo un super admin puede aprobar la entrega sin código.</p>
                  )}
                </div>
              )}
              {detail.ayuda === "tercero" && (
                puedeAutorizarExcepcion() ? (
                  <div className="space-y-2 rounded-md bg-primary/10 p-3">
                    <p className="text-sm">El repartidor escribe nombre y apellido y toma la foto.</p>
                    <Button disabled={busy} onClick={() => void resolverAyuda(detail.id, "autorizar_tercero")}>Autorizar entrega a otra persona</Button>
                  </div>
                ) : (
                  <p className="text-sm">Solo un super admin puede autorizar la entrega a otra persona.</p>
                )
              )}
              {detail.ayuda === "dejar" && (
                puedeAutorizarExcepcion() ? (
                  <Button disabled={busy} onClick={() => void resolverAyuda(detail.id, "autorizar_dejar")}>Autorizar dejar el paquete</Button>
                ) : (
                  <p className="text-sm">Solo un super admin puede autorizar dejar el paquete.</p>
                )
              )}
              <Textarea value={nota} onChange={(event) => setNota(event.target.value)} placeholder="Nota opcional" />
              <Button disabled={busy} onClick={() => void atender()}>
                {busy ? <Loader2 className="animate-spin" /> : null}
                {busy ? "Marcando atendido…" : "Atendido"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={reassignFor != null} onOpenChange={(open) => { if (!open) closeReassign(); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cambiar pedido {reassignFor?.numero_pedido}</DialogTitle></DialogHeader>
          {reassignFor && (
            <div className="space-y-4">
              <OrderStatus estado={reassignFor.estado} modificado={reassignFor.modificado} />
              {statusOptions(reassignFor.estado).length > 0 && (
                <div className="space-y-2">
                  <Select value={nuevoEstado} onValueChange={setNuevoEstado}>
                    <SelectTrigger><SelectValue placeholder="Nuevo estado" /></SelectTrigger>
                    <SelectContent>
                      {statusOptions(reassignFor.estado).map((estado) => (
                        <SelectItem key={estado} value={estado}>{statusLabel(estado)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    disabled={!nuevoEstado || estadoBusyIds.includes(reassignFor.id)}
                    onClick={() => void aplicarEstado()}
                  >
                    Actualizar estado
                  </Button>
                </div>
              )}
              {!["entregado", "cancelado", "no_entregado"].includes(reassignFor.estado) && (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Si el cliente no recibió el paquete, ciérralo aquí. No hace falta el código de la app. El motivo queda en el historial.</p>
                  <Textarea value={motivoCierre} onChange={(event) => setMotivoCierre(event.target.value)} placeholder="Por qué se cierra sin código" />
                  <Button
                    variant="outline"
                    disabled={busy || motivoCierre.trim().length < 5}
                    onClick={() => void cerrarSinCodigo()}
                  >
                    {busy ? "Cerrando…" : "Cerrar sin código"}
                  </Button>
                </div>
              )}
              {canReassign(reassignFor.estado) && (
                <div className="space-y-2">
                  <Select value={targetDriver} onValueChange={setTargetDriver}>
                    <SelectTrigger><SelectValue placeholder="Reasignar repartidor" /></SelectTrigger>
                    <SelectContent>
                      {drivers.filter((driver) => driver.id !== reassignFor.repartidor?.id).map((driver) => (
                        <SelectItem
                          key={driver.id}
                          value={String(driver.id)}
                          disabled={!driver.es_prueba && driver.siniestro_completo === false}
                        >
                          {etiquetaDriver(driver)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button disabled={busy || !targetDriver} onClick={() => void confirmReassign()}>Reasignar</Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
        </TabsContent>
        <TabsContent value="soporte" className="mt-0">
          <MonitorRepartidores
            pedidos={pedidos}
            solicitudes={solicitudes}
            historial={historial}
            puede={puedeAutorizarExcepcion()}
            busy={busy}
            codigo={codigoAyuda}
            codigoDe={codigoDe}
            onAyuda={(id, accion) => void resolverAyuda(id, accion)}
            onAtender={(id) => void atender(id)}
            abiertoId={solicitudes.find((row) => row.id === avisoId)?.repartidor?.id ?? (Number(searchParams.get("repartidor")) || null)}
            velocidades={velocidades}
            comprobantes={comprobantes}
            depositos={depositos}
            cities={cities}
            onError={notify}
            onChanged={() => { void loadLists().catch(notify); }}
            onReceipt={(url, numero) => setReceipt({ url, nombre: `comprobante-${numero}`, titulo: `Comprobante ${numero}` })}
          />
        </TabsContent>
        <TabsContent value="checkout" className="mt-0">
          <CheckoutDia
            pedidos={pedidos}
            solicitudes={solicitudes}
            depositos={depositos}
            cities={cities}
            busy={busy}
            puede={puedeAutorizarExcepcion()}
            onCerrar={(id) => void cerrarDirecto(id)}
            onAprobar={(id) => void aprobarCierre(id)}
          />
        </TabsContent>
        <TabsContent value="incidencias" className="mt-0 space-y-6">
          <IncidenciasPanel
            pedidos={pedidos}
            solicitudes={solicitudes}
            superAdmin={puedeAutorizarExcepcion()}
            onChanged={() => { void loadLists().catch(notify); }}
            onError={notify}
            onAbrir={(repartidorId) => setSearchParams({ tab: "soporte", repartidor: String(repartidorId) })}
          />
        </TabsContent>
        <TabsContent value="checkin" className="mt-0 space-y-6">
          <MapaTab icono={ClipboardCheck} titulo="Validación de cargas" texto="Aquí se aprueban las cargas antes de que el repartidor salga." />
          {!cargaId && (
            <div className="rounded-lg bg-primary/10 px-4 py-3 text-sm text-foreground">
              <p className="font-semibold">Aquí se aprueba la carga antes de que el repartidor salga.</p>
              <p className="mt-1 text-muted-foreground">El repartidor la envía desde la app, en Check-in, con Enviar a call-center. Cuando llegue, ábrela en la tabla y pulsa Aprobar carga. Si ya se aprobó, queda en el histórico.</p>
            </div>
          )}
          <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5 text-primary" />Por validar</CardTitle>
                <CardDescription>Cargas de check-in pendientes</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Repartidor</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Hora</TableHead>
                      <TableHead className="text-right">Acción</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendientes.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                          No hay cargas esperando validación. Cuando el repartidor pulse Enviar a call-center, aparece aquí.
                        </TableCell>
                      </TableRow>
                    ) : pendientes.map((row) => (
                      <TableRow key={row.id} data-aviso="1" className="aviso-rojo">
                        <TableCell>
                          <span className="inline-flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden />
                            {row.repartidor?.nombre_completo || "—"}
                          </span>
                        </TableCell>
                        <TableCell>{row.fecha}</TableCell>
                        <TableCell>{row.hora}</TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" onClick={() => openValidacion(row.id)}>
                            {cargaId === row.id ? "Abierta" : "Aprobar"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                </div>
              </CardContent>
            </Card>
          {cargaId ? (
            <div ref={cargaPanel} className="rounded-xl border border-primary/30 bg-pink-50 p-4">
              <ValidacionCarga
                key={cargaId}
                solicitudId={cargaId}
                embedded
                onBack={closeValidacion}
                onApproved={() => {
                  closeValidacion();
                  setHistorialTick((current) => current + 1);
                  void loadLists().catch(notify);
                }}
              />
            </div>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><History className="h-5 w-5 text-primary" />Histórico</CardTitle>
              <CardDescription>Cargas validadas y cómo se cobró cada pedido</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Repartidor</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Hora</TableHead>
                    <TableHead>Dinero esperado</TableHead>
                    <TableHead>Pago</TableHead>
                    <TableHead>Validó</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {historial.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                        Aún no hay cargas validadas
                      </TableCell>
                    </TableRow>
                  ) : historial.map((row) => {
                    const abierto = historialId === row.id;
                    const total = (row.cargas || []).reduce((sum, linea) => sum + (Number(linea.cantidad) || 0) * (Number(linea.precio_unitario) || 0), 0);
                    return (
                    <Fragment key={row.id}>
                    <TableRow
                      onClick={() => setHistorialId((current) => current === row.id ? null : row.id)}
                      className={abierto ? "cursor-pointer shadow-[inset_4px_0_0_hsl(var(--primary))]" : "cursor-pointer"}
                    >
                      <TableCell>{row.repartidor?.nombre_completo || "—"}</TableCell>
                      <TableCell>{row.fecha}</TableCell>
                      <TableCell>{row.hora}</TableCell>
                      <TableCell>${formatMoney(Number(row.dinero_esperado) || 0)}</TableCell>
                      <TableCell>{resumenPago(row)}</TableCell>
                      <TableCell>{row.validado_por_nombre || "—"}</TableCell>
                    </TableRow>
                    {abierto ? (
                      <TableRow className="bg-pink-100 shadow-[inset_4px_0_0_hsl(var(--primary))] hover:bg-pink-100">
                        <TableCell colSpan={6} className="bg-pink-100">
                          {(row.cobros || []).length > 0 ? (
                            <div className="mb-4 grid grid-cols-[1fr_1fr_1fr_1fr] gap-x-3 gap-y-2 text-sm text-foreground">
                              <p className="font-medium">Pedido</p>
                              <p className="font-medium">Método</p>
                              <p className="font-medium">Monto</p>
                              <p className="font-medium">Cobro</p>
                              {(row.cobros || []).map((cobro, index) => (
                                <Fragment key={`${cobro.numero_pedido || "pedido"}-${index}`}>
                                  <p>{cobro.numero_pedido || "—"}</p>
                                  <p>{etiquetaMetodo(cobro.metodo)}</p>
                                  <p>${formatMoney(Number(cobro.monto) || 0)}</p>
                                  <p>{etiquetaCobro(cobro.estado_cobro) || "—"}</p>
                                </Fragment>
                              ))}
                            </div>
                          ) : null}
                          <div className="grid grid-cols-[1.4fr_0.6fr_0.6fr_0.6fr] gap-x-3 gap-y-2 text-sm text-foreground">
                            <p className="font-medium">Producto</p>
                            <p className="font-medium">Cantidad</p>
                            <p className="font-medium">Precio</p>
                            <p className="font-medium">Tipo</p>
                            {(row.cargas || []).map((linea) => (
                              <Fragment key={`${linea.fkid_producto ?? linea.nombre}-${linea.es_extra}`}>
                                <p>{linea.nombre}</p>
                                <p>{linea.cantidad}</p>
                                <p>${formatMoney(Number(linea.precio_unitario) || 0)}</p>
                                <p>{linea.es_extra ? "extra" : ""}</p>
                              </Fragment>
                            ))}
                          </div>
                          <p className="mt-3 text-base font-semibold text-foreground">Total de la carga ${formatMoney(total)}</p>
                        </TableCell>
                      </TableRow>
                    ) : null}
                    </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        </div>
      </Tabs>
      <Dialog open={receipt != null} onOpenChange={(open) => { if (!open) setReceipt(null); }}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{receipt?.titulo}</DialogTitle>
          </DialogHeader>
          {receipt && (
            <div className="space-y-4">
              <img
                src={receipt.url}
                alt={receipt.titulo}
                className="max-h-[70vh] w-full rounded-md object-contain"
              />
              <Button asChild>
                <a href={receipt.url} download={receiptFilename(receipt.nombre, receipt.url)} rel="noopener" target="_blank">
                  <Download className="mr-2 h-4 w-4" />
                  Descargar
                </a>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
    </div>
  );
};

export default CallCenter;
