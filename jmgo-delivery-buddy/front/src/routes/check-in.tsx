import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Camera, Check, Package, PackagePlus, PawPrint, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MobileLayout, TopHeader } from "@/components/app-ui";
import { PullToRefresh } from "@/components/pull-refresh";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAppState } from "@/context/app-state";
import { useLiveConnected, useLiveRouteEvents } from "@/context/live-route";
import { apiFetch } from "@/lib/api";
import { evidenciasOcultas } from "@/lib/configuracion";
import { afterSolicitudRead, checkInReaction, mustReadSolicitud } from "@/lib/live-route";
import { pollSolicitud } from "@/lib/poll";
import { RutaPreview } from "@/components/ruta-preview";
import truck from "@/assets/ill-truck.png";
import camera from "@/assets/ill-camera.png";

export const Route = createFileRoute("/check-in")({
  head: () => ({
    meta: [
      { title: "Check-in — Miau Miau" },
      { name: "description", content: "Carga de producto y validación del Call Center." },
      { property: "og:title", content: "Check-in — Miau Miau" },
      { property: "og:description", content: "Carga de producto y validación del Call Center." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CheckIn,
});

type LoadItem = { name: string; qty: number; price: number; extra?: boolean };

type JornadaLinea = {
  nombre?: string;
  name?: string;
  cantidad?: number;
  qty?: number;
  precio_unitario?: number;
  price?: number;
  es_extra?: boolean;
  extra?: boolean;
};

type PedidoResumen = {
  id?: number | string;
  numero_pedido?: string;
  cliente?: string;
  direccion?: string;
  lat?: number | null;
  lng?: number | null;
  orden_entrega?: number | null;
  productos?: { nombre?: string; cantidad?: number }[];
  paquetes?: {
    nombre?: string;
    cantidad?: number;
    productos?: { nombre?: string; cantidad?: number }[];
  }[];
};

type PaqueteDisponible = { id: number; nombre: string; precio: number; disponible: number };

type JornadaPayload = {
  estado?: string;
  dinero_esperado?: number | string;
  validado_por_nombre?: string | null;
  fkid_notificacion?: number | string;
  notificacion_id?: number | string;
  notificacion_check_in?: { id?: number | string };
  notificacion?: { id?: number | string };
  cargas?: JornadaLinea[];
  lineas?: JornadaLinea[];
  pedidos?: PedidoResumen[];
  polyline_encoded?: string | null;
  tiempo_estimado?: number | null;
  distancia_estimada?: number | null;
  evidencias?: {
    odometro?: { estado?: string } | null;
    combustible?: { estado?: string } | null;
  } | null;
};

function toItem(linea: JornadaLinea): LoadItem {
  return {
    name: linea.nombre ?? linea.name ?? "",
    qty: Number(linea.cantidad ?? linea.qty ?? 0),
    price: Number(linea.precio_unitario ?? linea.price ?? 0),
    extra: Boolean(linea.es_extra ?? linea.extra),
  };
}

function linesOf(jornada: JornadaPayload | null | undefined): LoadItem[] {
  const raw = jornada?.cargas ?? jornada?.lineas;
  return Array.isArray(raw) ? raw.map(toItem) : [];
}

function moneyOf(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

function coerceNotificationId(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function solicitudId(data: JornadaPayload | null | undefined): number | undefined {
  return (
    coerceNotificationId(data?.fkid_notificacion) ??
    coerceNotificationId(data?.notificacion_id) ??
    coerceNotificationId(data?.notificacion_check_in?.id) ??
    coerceNotificationId(data?.notificacion?.id)
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "No se pudo completar la solicitud";
}

function formatMoney(amount: number) {
  return amount.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function CheckIn() {
  const { checkIn } = useAppState();
  const navigate = useNavigate();
  const [state, setState] = useState<"idle" | "validating" | "validated">("idle");
  const [load, setLoad] = useState<LoadItem[]>([]);
  const [dineroEsperado, setDineroEsperado] = useState(0);
  const [validatorName, setValidatorName] = useState("");
  const [jornadaLoaded, setJornadaLoaded] = useState(false);
  const loadRef = useRef(load);
  const mountedRef = useRef(true);
  const syncGen = useRef(0);
  const stopPollRef = useRef<(() => void) | undefined>(undefined);
  const solicitudIdRef = useRef<number | undefined>(undefined);
  const connectedRef = useRef(false);
  const openingRef = useRef(true);
  const fotoInicioRef = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const [pedidos, setPedidos] = useState<PedidoResumen[]>([]);
  const [ciudadRuta, setCiudadRuta] = useState<string | null>(null);
  const [polylineEncoded, setPolylineEncoded] = useState<string | null>(null);
  const [tiempoEstimado, setTiempoEstimado] = useState<number | null>(null);
  const [distanciaEstimada, setDistanciaEstimada] = useState<number | null>(null);
  const [paquetes, setPaquetes] = useState<PaqueteDisponible[]>([]);
  const [cantidades, setCantidades] = useState<Record<number, number>>({});
  const [addingId, setAddingId] = useState<number | null>(null);
  loadRef.current = load;

  const orderLoad = load.filter((item) => !item.extra);
  const extraLoad = load.filter((item) => item.extra);

  const applyJornada = (jornada: JornadaPayload | null) => {
    const next = linesOf(jornada);
    setLoad(next);
    loadRef.current = next;
    setDineroEsperado(moneyOf(jornada?.dinero_esperado));
    setValidatorName(String(jornada?.validado_por_nombre || "").trim());
    setPedidos(Array.isArray(jornada?.pedidos) ? jornada.pedidos : []);
    setPolylineEncoded(jornada?.polyline_encoded ? String(jornada.polyline_encoded) : null);
    setTiempoEstimado(Number(jornada?.tiempo_estimado) || null);
    setDistanciaEstimada(Number(jornada?.distancia_estimada) || null);
    const odometroOk = evidenciasOcultas() || jornada?.evidencias?.odometro?.estado === "validada";
    fotoInicioRef.current = odometroOk;
    setFotoInicio(odometroOk);
    return next;
  };

  const iniciarJornada = async () => {
    try {
      await apiFetch("/api/app-repartidor/jornada/iniciar", { method: "POST" });
      return true;
    } catch (error) {
      toast.error(errorMessage(error));
      return false;
    }
  };

  const finishCheckIn = async () => {
    if (!(await iniciarJornada())) return;
    checkIn(loadRef.current);
    navigate({ to: "/orders" });
  };

  const syncCheckIn = async () => {
    const gen = ++syncGen.current;
    const current = () => mountedRef.current && syncGen.current === gen;
    try {
      let jornada = (await apiFetch("/api/app-repartidor/jornada")) as JornadaPayload | null;
      if (!current()) return;
      let read: { atendida?: boolean; reenvio?: boolean } = {};
      if (mustReadSolicitud(jornada?.estado)) {
        applyJornada(jornada);
        const id = solicitudId(jornada) ?? solicitudIdRef.current;
        if (id == null) {
          toast.error("No se pudo iniciar la validación");
          setState("idle");
          return;
        }
        solicitudIdRef.current = id;
        read = (await apiFetch(`/api/app-repartidor/solicitudes/${id}`)) as {
          atendida?: boolean;
          reenvio?: boolean;
        };
        if (!current()) return;
        if (read.atendida || read.reenvio) {
          jornada = (await apiFetch("/api/app-repartidor/jornada")) as JornadaPayload | null;
          if (!current()) return;
        }
      }
      const next = applyJornada(jornada);
      const nextState = afterSolicitudRead({
        atendida: Boolean(read.atendida),
        reenvio: Boolean(read.reenvio),
        estado: String(jornada?.estado ?? ""),
      });
      const opening = openingRef.current;
      openingRef.current = false;
      if (nextState === "validated" && opening) {
        checkIn(next);
        stopPollRef.current?.();
        setLeaving(true);
        if (!(await iniciarJornada())) {
          if (current()) setLeaving(false);
          return;
        }
        if (!current()) return;
        navigate({ to: "/orders", replace: true });
        return;
      }
      if (nextState === "validated") {
        checkIn(next);
        stopPollRef.current?.();
        setState("validated");
      } else if (nextState === "idle") {
        if (enviandoRef.current) return;
        stopPollRef.current?.();
        setState("idle");
      } else {
        const id = solicitudId(jornada) ?? solicitudIdRef.current;
        if (id != null) solicitudIdRef.current = id;
        setState("validating");
      }
    } catch (error) {
      if (current()) toast.error(errorMessage(error));
    } finally {
      if (current()) setJornadaLoaded(true);
    }
  };

  const startPoll = (id: number) => {
    solicitudIdRef.current = id;
    stopPollRef.current?.();
    stopPollRef.current = pollSolicitud(
      id,
      () => {
        void syncCheckIn();
      },
      () => {},
      () => {
        void syncCheckIn();
      },
    );
  };

  const connected = useLiveConnected();
  connectedRef.current = connected;
  useLiveRouteEvents((event) => {
    const reaction = checkInReaction(event.type);
    if (reaction === "reload-jornada" || reaction === "open-solicitud") void syncCheckIn();
  });

  useEffect(() => {
    if (state !== "validating") return;
    const timer = window.setInterval(() => {
      void syncCheckIn();
    }, 3000);
    if (connected) {
      stopPollRef.current?.();
    } else {
      const id = solicitudIdRef.current;
      if (id != null) startPoll(id);
    }
    return () => window.clearInterval(timer);
    // La espera también se confirma por tiempo: el aviso en vivo a veces no llega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, connected]);

  useEffect(() => {
    mountedRef.current = true;
    void syncCheckIn();
    void apiFetch("/api/app-repartidor/me").then((me) => {
      const ciudad = me && typeof me === "object" ? (me as { ciudad?: { nombre?: string } }).ciudad : null;
      if (mountedRef.current) setCiudadRuta(String(ciudad?.nombre || "").trim() || null);
    }).catch(() => {});
    return () => {
      mountedRef.current = false;
      stopPollRef.current?.();
    };
    // Mount-only: resume an in-flight check-in. stopPollRef holds the live poll handle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [confirmarEnvio, setConfirmarEnvio] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  const [reenviarDesde, setReenviarDesde] = useState<number | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());

  const [fotoInicio, setFotoInicio] = useState(false);

  const sendValidation = useCallback(async () => {
    if (
      enviando ||
      state === "validated" ||
      !jornadaLoaded ||
      (!fotoInicioRef.current && !evidenciasOcultas()) ||
      loadRef.current.filter((item) => !item.extra).length === 0
    )
      return;
    setConfirmarEnvio(false);
    setEnviando(true);
    enviandoRef.current = true;
    setState("validating");
    try {
      const created = (await apiFetch("/api/app-repartidor/jornada/solicitar-validacion", {
        method: "POST",
      })) as JornadaPayload;
      let id = solicitudId(created);
      if (id == null) {
        const jornada = (await apiFetch("/api/app-repartidor/jornada")) as JornadaPayload | null;
        applyJornada(jornada);
        id = solicitudId(jornada);
      }
      if (id == null) throw new Error("No se pudo iniciar la validación");
      solicitudIdRef.current = id;
      setReenviarDesde(Date.now() + 20000);
      toast.success("Solicitud enviada. En Call Center ábrela en Por validar y pulsa Aprobar.");
      if (!connectedRef.current) startPoll(id);
    } catch (error) {
      toast.error(errorMessage(error));
      setState("idle");
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
    // applyJornada y startPoll viven en el render; load va por loadRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enviando, state, jornadaLoaded]);

  useEffect(() => {
    if (state !== "validating" || reenviarDesde == null) return;
    const timer = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state, reenviarDesde]);

  const segundosParaReenviar =
    reenviarDesde == null ? 0 : Math.max(0, Math.ceil((reenviarDesde - ahora) / 1000));

  useEffect(() => {
    if (state !== "idle") return;
    let cancelled = false;
    void apiFetch("/api/app-repartidor/jornada/paquetes")
      .then((rows) => {
        if (!cancelled) setPaquetes(Array.isArray(rows) ? (rows as PaqueteDisponible[]) : []);
      })
      .catch(() => {
        if (!cancelled) setPaquetes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [state, pedidos]);

  const addPaquete = async (paquete: PaqueteDisponible) => {
    if (state !== "idle" || addingId != null) return;
    const cantidad = Math.min(paquete.disponible, Math.max(1, cantidades[paquete.id] || 1));
    setAddingId(paquete.id);
    try {
      const jornada = (await apiFetch("/api/app-repartidor/jornada/paquetes", {
        method: "POST",
        body: JSON.stringify({ fkid_paquete: paquete.id, cantidad }),
      })) as JornadaPayload;
      applyJornada(jornada);
      toast.success("Paquete agregado a la ruta");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setAddingId(null);
    }
  };

  const removePaquete = async (pedidoId: number | string) => {
    if (state !== "idle" || addingId != null) return;
    setAddingId(Number(pedidoId));
    try {
      const jornada = (await apiFetch(`/api/app-repartidor/jornada/paquetes/${pedidoId}`, {
        method: "DELETE",
      })) as JornadaPayload;
      applyJornada(jornada);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setAddingId(null);
    }
  };

  const validatedLabel = validatorName
    ? `Carga validada por Call Center (${validatorName})`
    : "Carga validada por Call Center";

  if (!jornadaLoaded || leaving) {
    return (
      <MobileLayout soporte>
        <TopHeader title="Check-in de carga" />
      </MobileLayout>
    );
  }

  return (
    <MobileLayout soporte>
      <TopHeader title="Check-in de carga" />
      <PullToRefresh
        onRefresh={() => {
          void syncCheckIn();
        }}
      >
        <div className="relative overflow-hidden p-5 pb-8">
          <PawPrint
            className="pointer-events-none absolute -right-6 top-10 rotate-[20deg] text-primary/10"
            size={80}
          />
          {evidenciasOcultas() ? null : (
          <Link
            to="/check-in/evidencias"
            className="relative mb-4 flex items-center gap-4 overflow-hidden rounded-[22px] border-2 border-primary bg-card px-5 py-5 text-primary"
          >
            <div className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-primary/10" />
            <div className="absolute -bottom-10 right-16 h-24 w-24 rounded-full bg-primary/10" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                <Camera size={14} /> Captura de fotos
              </p>
              <h2 className="mt-2 text-2xl font-extrabold leading-tight text-balance">
                Registro de Evidencias
              </h2>
              <p className="mt-1 text-xs font-medium leading-snug text-balance">
                Captura el odómetro al inicio de la jornada.
              </p>
            </div>
            <img
              src={camera}
              alt="Captura de fotos"
              width={816}
              height={816}
              loading="lazy"
              className="h-20 w-20 shrink-0 origin-center scale-[1.27] object-contain"
            />
          </Link>
          )}

          <section className="relative mb-4 flex items-center gap-3 overflow-hidden rounded-2xl bg-primary p-4 text-primary-foreground">
            <div className="absolute -right-6 -top-8 h-24 w-24 rounded-full bg-white/10" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-primary-foreground">
                Ruta de hoy
              </p>
              <h3 className="mt-1 text-lg font-extrabold leading-tight">Carga de la camioneta</h3>
              <p className="mt-1 text-xs font-medium leading-snug text-primary-foreground">
                Confirma el producto calculado. Call Center valida antes de iniciar.
              </p>
            </div>
            <img
              src={truck}
              alt=""
              width={816}
              height={816}
              loading="lazy"
              className="h-16 w-16 shrink-0 object-contain drop-shadow-sm"
            />
          </section>

          <p className="mb-2 text-[10px] font-black uppercase text-muted-foreground">
            Pedidos del día
          </p>
          <section className="soft-card mb-4 divide-y divide-border p-1">
            {pedidos.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm font-bold text-muted-foreground">
                Aún no hay pedidos en la ruta
              </p>
            ) : (
              pedidos.map((pedido) => (
                <div key={pedido.id ?? pedido.numero_pedido} className="px-3 py-3">
                  <p className="text-sm font-extrabold">
                    {pedido.numero_pedido || "Pedido"} · {pedido.cliente || "Sin cliente"}
                  </p>
                  {pedido.direccion ? (
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      {pedido.direccion}
                    </p>
                  ) : null}
                  {(pedido.productos || []).length > 0 ? (
                    <p className="mt-1 text-[11px] font-bold text-muted-foreground">
                      {(pedido.productos || [])
                        .map((item) => `${item.nombre} ×${item.cantidad}`)
                        .join(" · ")}
                    </p>
                  ) : null}
                  {(pedido.paquetes || []).map((pack, index) => (
                    <p
                      key={`${pack.nombre || "paquete"}-${index}`}
                      className="mt-1 text-[11px] font-bold text-muted-foreground"
                    >
                      Paquete {pack.nombre}
                      {pack.cantidad && pack.cantidad > 1 ? ` ×${pack.cantidad}` : ""}
                      {(pack.productos || []).length > 0
                        ? `: ${(pack.productos || []).map((item) => `${item.nombre} ×${item.cantidad}`).join(" · ")}`
                        : ""}
                    </p>
                  ))}
                  {(pedido.productos || []).length === 0 && (pedido.paquetes || []).length === 0 ? (
                    <p className="mt-1 text-[11px] font-bold text-muted-foreground">
                      Sin productos
                    </p>
                  ) : null}
                  {state === "idle" &&
                    String(pedido.numero_pedido || "").startsWith("EXTRA-") &&
                    pedido.id != null && (
                      <button
                        type="button"
                        className="mt-2 text-xs font-black text-primary"
                        onClick={() => void removePaquete(pedido.id as number)}
                      >
                        Quitar
                      </button>
                    )}
                </div>
              ))
            )}
          </section>
          <RutaPreview
            paradas={pedidos}
            polylineEncoded={polylineEncoded}
            tiempoEstimado={tiempoEstimado}
            distanciaEstimada={distanciaEstimada}
            ciudad={ciudadRuta}
          />

          <p className="mb-2 text-[10px] font-black uppercase text-muted-foreground">
            Carga de pedidos
          </p>
          <section className="soft-card divide-y divide-border p-1">
            {orderLoad.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm font-bold text-muted-foreground">
                Aún no hay ruta del día
              </p>
            ) : (
              orderLoad.map((item) => (
                <div
                  key={item.name}
                  className="grid grid-cols-[40px_1fr_auto] items-center gap-3 px-3 py-3.5"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-soft text-primary">
                    <Package size={19} />
                  </span>
                  <div>
                    <p className="text-sm font-extrabold">{item.name}</p>
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">
                      ${formatMoney(item.price)} c/u
                    </p>
                  </div>
                  <span className="text-sm font-black tabular-nums">{item.qty}</span>
                </div>
              ))
            )}
            <div className="flex items-center justify-between px-3 py-3.5">
              <span className="text-xs font-bold text-muted-foreground">Dinero esperado</span>
              <b className="text-lg font-black tabular-nums">${formatMoney(dineroEsperado)}</b>
            </div>
          </section>

          {extraLoad.length > 0 && (
            <section className="mt-4 space-y-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold">
                <PackagePlus size={17} className="text-primary" /> Carga extra
              </h2>
              <div className="soft-card divide-y divide-border p-1">
                {extraLoad.map((item) => (
                  <div
                    key={item.name}
                    className="grid grid-cols-[40px_1fr_auto] items-center gap-3 px-3 py-3"
                  >
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-soft text-primary">
                      <PackagePlus size={19} />
                    </span>
                    <div>
                      <p className="text-sm font-extrabold">{item.name}</p>
                      <p className="text-[10px] font-bold uppercase text-muted-foreground">
                        ${formatMoney(item.price)} c/u · Extra
                      </p>
                    </div>
                    <span className="text-sm font-black tabular-nums">{item.qty}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {state === "idle" && (
            <section className="mt-4 space-y-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold">
                <PackagePlus size={17} className="text-primary" /> Paquetes disponibles
              </h2>
              {paquetes.length === 0 ? (
                <p className="rounded-2xl bg-card px-3 py-4 text-center text-sm font-bold text-muted-foreground">
                  No hay paquetes con stock para agregar
                </p>
              ) : (
                <div className="soft-card divide-y divide-border p-1">
                  {paquetes.map((paquete) => (
                    <div
                      key={paquete.id}
                      className="flex items-center justify-between gap-3 px-3 py-3"
                    >
                      <div>
                        <p className="text-sm font-extrabold">{paquete.nombre}</p>
                        <p className="text-[10px] font-bold uppercase text-muted-foreground">
                          ${formatMoney(paquete.precio)} · {paquete.disponible} disponibles
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          aria-label={`Cantidad de ${paquete.nombre}`}
                          type="number"
                          min={1}
                          max={paquete.disponible}
                          value={cantidades[paquete.id] ?? 1}
                          onChange={(event) =>
                            setCantidades((current) => ({
                              ...current,
                              [paquete.id]: Number(event.target.value) || 1,
                            }))
                          }
                          className="h-9 w-14 rounded-lg border border-border bg-background text-center text-sm font-black"
                        />
                        <button
                          type="button"
                          disabled={addingId != null}
                          onClick={() => void addPaquete(paquete)}
                          className="text-xs font-black text-primary"
                        >
                          {addingId === paquete.id ? "..." : "Agregar"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {state === "idle" && orderLoad.length === 0 && (
            <p className="mt-4 rounded-2xl bg-orange-soft px-4 py-3 text-sm font-semibold text-foreground">
              Antes se debe contar con un pedido y asignarle una ruta planeada. Sin productos no se
              puede enviar a call-center
            </p>
          )}

          {state !== "validated" && !evidenciasOcultas() && !fotoInicio && (
            <p className="mt-4 rounded-2xl bg-orange-soft px-4 py-3 text-sm font-semibold text-foreground">
              La foto del odómetro tiene que quedar validada para enviar la carga.
            </p>
          )}

          {state === "validating" && (
            <p className="mt-4 rounded-2xl bg-orange-soft px-4 py-3 text-sm font-semibold text-foreground">
              Call Center tiene que abrir Por validar y pulsar Aprobar. Si no aparece, el botón de
              abajo se habilita otra vez para reenviar la solicitud.
            </p>
          )}

          {state === "validated" && (
            <p className="screen-enter mt-4 flex items-center justify-center gap-2 rounded-2xl bg-success-soft px-4 py-3 text-center text-xs font-extrabold text-success">
              <ShieldCheck size={16} /> {validatedLabel}
            </p>
          )}

          <div className="mt-5 space-y-3">
            {state !== "validated" ? (
              <>
                <Button
                  className="w-full"
                  onClick={() => setConfirmarEnvio(true)}
                  disabled={
                    enviando ||
                    !jornadaLoaded ||
                    ( !evidenciasOcultas() && !fotoInicio) ||
                    orderLoad.length === 0 ||
                    (state === "validating" && segundosParaReenviar > 0)
                  }
                >
                  {enviando
                    ? "Enviando a Call Center…"
                    : state === "validating" && segundosParaReenviar > 0
                      ? `Esperando a Call Center… ${segundosParaReenviar}s`
                      : state === "validating"
                        ? "Volver a enviar"
                        : "Enviar a call-center"}
                </Button>
              </>
            ) : (
              <Button className="w-full" onClick={finishCheckIn}>
                <Check /> Iniciar ruta de pedidos
              </Button>
            )}
          </div>
        </div>
      </PullToRefresh>
      <AlertDialog open={confirmarEnvio} onOpenChange={setConfirmarEnvio}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Enviar la carga a Call Center?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={enviando || (!evidenciasOcultas() && !fotoInicio)}
              onClick={() => void sendValidation()}
            >
              {enviando ? "Enviando…" : "Sí, enviar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MobileLayout>
  );
}
