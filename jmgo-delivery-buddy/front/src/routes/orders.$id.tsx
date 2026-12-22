import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Banknote, Camera, Check, ChevronDown, Clock3, MapPin, Minus, PencilLine, Plus, Phone, Star, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MobileLayout, StatusBadge, TopHeader } from "@/components/app-ui";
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
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { useLiveConnected, useLiveRouteEvents } from "@/context/live-route";
import { DeliveryMap } from "@/components/delivery-map";
import { useDriverGps } from "@/lib/driver-gps";
import { apiFetch } from "@/lib/api";
import { takeReceiptPhoto } from "@/lib/camera";
import { detailReaction, shouldLeaveDelivery } from "@/lib/live-route";
import {
  asPedidoList,
  coerceId,
  esperaLiberacion,
  callCenterPhoneFromMe,
  errorMessage,
  errorStatus,
  textoFranja,
  initialDeliveryStep,
  isOpen,
  jornadaLines,
  solicitudId,
  toPedido,
  unidadesItem,
  type PedidoItem,
  type PedidoView,
} from "@/lib/pedido";
import product from "@/assets/product-bag.png.asset.json";

export const Route = createFileRoute("/orders/$id")({
  head: ({ params }) => ({ meta: [{ title: `Pedido #${params.id} — Miau Miau` }, { name: "description", content: "Proceso de entrega del pedido." }, { property: "og:title", content: `Pedido #${params.id} — Miau Miau` }, { property: "og:description", content: "Proceso de entrega del pedido." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: OrderDetail,
});

const MAX_FOTOS = 4;

function useFotos(files: File[]) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const next = files.map((file) => URL.createObjectURL(file));
    setUrls(next);
    return () => { for (const url of next) URL.revokeObjectURL(url); };
  }, [files]);
  return urls;
}

function FotosAdjuntas({ urls, onQuitar }: { urls: string[]; onQuitar: (index: number) => void }) {
  if (!urls.length) return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      {urls.map((url, index) => (
        <div key={url} className="relative">
          <img src={url} alt="" className="h-28 w-full rounded-xl object-cover" />
          <button type="button" aria-label="Quitar foto" className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-white/80 text-foreground backdrop-blur-md" onClick={() => onQuitar(index)}>
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

type Step = "arrive" | "client" | "wait" | "code" | "summary" | "review" | "pay" | "calificar" | "done";
type Inventory = Record<string, number>;
type CatalogItem = { name: string; productId?: number; qty: number; price: number };
type MetodoCobro = "efectivo" | "transferencia" | "mixto" | "terminal";

const METODOS_COBRO: { value: MetodoCobro; label: string }[] = [
  { value: "efectivo", label: "Efectivo" },
  { value: "transferencia", label: "Transferencia" },
  { value: "terminal", label: "Pago con terminal física" },
  { value: "mixto", label: "Mixto · fusionar" },
];

function nombreMetodoPedido(method: PedidoView["paymentMethod"]) {
  if (method === "transferencia") return "Transferencia";
  if (method === "tarjeta") return "Tarjeta";
  if (method === "pago_movil") return "Pago móvil";
  if (method === "mixto") return "Mixto";
  return "Efectivo";
}

function nombreMetodoCobro(method: MetodoCobro) {
  return METODOS_COBRO.find((row) => row.value === method)?.label ?? "Efectivo";
}

function OrderDetail() {
  const { id } = Route.useParams();
  const [order, setOrder] = useState<PedidoView | null>(null);
  const [inventory, setInventory] = useState<Inventory>({});
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [callCenterPhone, setCallCenterPhone] = useState<string | undefined>(undefined);
  const [puedeOmitir, setPuedeOmitir] = useState(false);
  const [paradaActual, setParadaActual] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [forbidden, setForbidden] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const activeOrder = useRef<string | undefined>(undefined);
  const retryCause = useRef<"live" | "mount">("mount");
  const navigate = useNavigate();
  const liveConnected = useLiveConnected();
  // Si el socket ya estaba listo al montar, el siguiente ready es una reconexión.
  const seenReady = useRef(liveConnected);

  useLiveRouteEvents((event) => {
    if (event.type === "ruta.actualizada" && event.motivo === "pago") {
      toast.success("Call Center registró el pago por transferencia");
      if (String(event.pedidoId ?? "") !== id) return;
    } else if (event.type === "ruta.actualizada" && String(event.pedidoId ?? "") !== id) {
      toast.success("Call Center te envió un pedido nuevo");
      void navigate({ to: "/orders" });
      return;
    }
    if (detailReaction(event, id) !== "reload") return;
    // ruta.actualizada y cualquier ready posterior al primero (reconexión) pueden
    // sacar al repartidor; el primer ready solo recarga para no rebotar la carga inicial.
    if (event.type === "ready") {
      const reconnect = seenReady.current;
      seenReady.current = true;
      retryCause.current = reconnect ? "live" : "mount";
    } else {
      retryCause.current = "live";
    }
    setRetry((n) => n + 1);
  });

  useEffect(() => {
    let cancelled = false;
    const cause = retryCause.current;
    retryCause.current = "mount";
    void (async () => {
      try {
        const listData = await apiFetch("/api/app-repartidor/pedidos");
        if (cancelled) return;
        const listed = asPedidoList(listData).map(toPedido).filter((item): item is PedidoView => Boolean(item));
        listed.sort((a, b) => a.orden - b.orden);
        const next = listed.find((item) => isOpen(item.estadoEntrega));
        const [detailResult, meResult, jornadaResult, stockResult] = await Promise.allSettled([
          apiFetch(`/api/app-repartidor/pedidos/${id}`),
          apiFetch("/api/app-repartidor/me"),
          apiFetch("/api/app-repartidor/jornada"),
          apiFetch("/api/app-repartidor/inventario"),
        ]);
        if (cancelled) return;
        if (detailResult.status === "rejected") {
          const reason = detailResult.reason;
          if (errorStatus(reason) === 403) {
            if (cause === "live") {
              // Reasignado: el pedido ya no es de esta ruta.
              toast.error("Este pedido salió de tu ruta");
              void navigate({ to: "/orders" });
              return;
            }
            setForbidden(errorMessage(reason));
            setLoadError(null);
            setUnavailable(false);
            return;
          }
          const message = errorMessage(reason);
          toast.error(message);
          if (!listed.find((item) => item.id === id)) {
            setLoadError(message);
            setUnavailable(false);
            return;
          }
        }
        const detail = detailResult.status === "fulfilled" ? toPedido(detailResult.value) : listed.find((item) => item.id === id);
        const puedeOmitirAhora = meResult.status === "fulfilled" && Boolean((meResult.value as { puede_omitir?: boolean }).puede_omitir);
        if (meResult.status === "fulfilled") {
          setCallCenterPhone(callCenterPhoneFromMe(meResult.value));
          setPuedeOmitir(puedeOmitirAhora);
        }
        const inv: Inventory = {};
        const prices = new Map<string, number>();
        if (jornadaResult.status === "fulfilled") {
          for (const line of jornadaLines(jornadaResult.value)) {
            prices.set(line.name, line.price);
          }
        }
        const stockRows = stockResult.status === "fulfilled" && Array.isArray(stockResult.value)
          ? stockResult.value as { nombre?: string; cantidad?: number; fkid_producto?: number }[]
          : [];
        const cat: CatalogItem[] = [];
        if (stockRows.length > 0) {
          for (const row of stockRows) {
            if (!row.nombre) continue;
            const qty = Number(row.cantidad) || 0;
            inv[row.nombre] = qty;
            const productId = coerceId(row.fkid_producto);
            cat.push({ name: row.nombre, qty, price: prices.get(row.nombre) ?? 0, ...(productId != null ? { productId } : {}) });
          }
        } else if (jornadaResult.status === "fulfilled") {
          for (const line of jornadaLines(jornadaResult.value)) {
            inv[line.name] = (inv[line.name] ?? 0) + line.qty;
          }
          for (const item of listed) {
            if (item.id === id || item.estadoEntrega !== "entregado") continue;
            for (const productItem of item.items) {
              inv[productItem.name] = Math.max(0, (inv[productItem.name] ?? 0) - unidadesItem(productItem));
            }
          }
          for (const [name, qty] of Object.entries(inv)) {
            cat.push({ name, qty, price: prices.get(name) ?? 0 });
          }
        }
        setInventory(inv);
        setCatalog(cat);
        const abiertas = listed.filter((item) => isOpen(item.estadoEntrega) && item.id !== id).length;
        setRemaining(esperaLiberacion(listData) ? Math.max(abiertas, 1) : abiertas);
        if (!detail) {
          setUnavailable(true);
          setLoadError(null);
          return;
        }
        if (cause === "live" && shouldLeaveDelivery(detail.estadoEntrega)) {
          toast.error("Este pedido salió de tu ruta");
          void navigate({ to: "/orders" });
          return;
        }
        if (next?.id === id) activeOrder.current = id;
        const puedeEntrar = detail.estadoEntrega === "omitido" || (puedeOmitirAhora && isOpen(detail.estadoEntrega));
        if (next?.id !== detail.id && activeOrder.current !== id && !puedeEntrar) {
          setUnavailable(true);
          setLoadError(null);
          return;
        }
        setParadaActual(next?.id === detail.id);
        setOrder(detail);
        setForbidden(null);
        setUnavailable(false);
        setLoadError(null);
      } catch (error) {
        if (cancelled) return;
        if (errorStatus(error) === 403) {
          setForbidden(errorMessage(error));
          setLoadError(null);
          setUnavailable(false);
          return;
        }
        const message = errorMessage(error);
        toast.error(message);
        setLoadError(message);
        setUnavailable(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, retry]);

  useEffect(() => {
    if (!order) return;
    const timer = window.setInterval(() => {
      void apiFetch(`/api/app-repartidor/pedidos/${id}`).then((raw) => {
        const detail = toPedido(raw);
        if (detail) setOrder(detail);
      }).catch(() => {});
    }, 15000);
    return () => window.clearInterval(timer);
  }, [id, order?.id]);

  if (forbidden) {
    return (
      <MobileLayout soporte>
        <TopHeader title="Pedido no disponible" back="/orders" />
        <div className="space-y-3 p-5">
          <p className="text-sm text-muted-foreground">{forbidden}</p>
          <Link to="/check-in"><Button className="w-full">Ir a check-in</Button></Link>
        </div>
      </MobileLayout>
    );
  }

  if (loadError) {
    return (
      <MobileLayout soporte>
        <TopHeader title={`Pedido #${id}`} back="/orders" />
        <div className="space-y-3 p-5">
          <p className="text-sm text-muted-foreground">{loadError}</p>
          <Button className="w-full" onClick={() => setRetry((n) => n + 1)}>Reintentar</Button>
        </div>
      </MobileLayout>
    );
  }

  if (unavailable) {
    return (
      <MobileLayout soporte>
        <TopHeader title="Pedido no disponible" back="/orders" />
        <p className="p-5 text-sm text-muted-foreground">Continúa con la actividad asignada en tu ruta.</p>
      </MobileLayout>
    );
  }

  if (!order) {
    return (
      <MobileLayout soporte>
        <TopHeader title={`Pedido #${id}`} back="/orders" />
        <p className="p-5 text-sm text-muted-foreground">Cargando pedido...</p>
      </MobileLayout>
    );
  }

  return <OrderFlow key={order.id} order={order} inventory={inventory} catalog={catalog} callCenterPhone={callCenterPhone} remaining={remaining} puedeOmitir={puedeOmitir} paradaActual={paradaActual} onReload={() => setRetry((n) => n + 1)} />;
}

function OrderFlow({
  order,
  inventory,
  catalog,
  callCenterPhone,
  remaining,
  puedeOmitir,
  paradaActual,
  onReload,
}: {
  order: PedidoView;
  inventory: Inventory;
  catalog: CatalogItem[];
  callCenterPhone: string | undefined;
  remaining: number;
  puedeOmitir: boolean;
  paradaActual: boolean;
  onReload: () => void;
}) {
  const navigate = useNavigate();
  const [confirmarOmitir, setConfirmarOmitir] = useState(false);
  const [items, setItems] = useState<PedidoItem[]>(order.items);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const qtyChanged = items.length !== order.items.length || items.some((item, index) => {
    const original = order.items[index];
    return original == null || original.name !== item.name || original.qty !== item.qty;
  });
  const chargeTotal = order.total + items.reduce((sum, item) => {
    const original = order.items.find((row) => row.name === item.name);
    return sum + (item.qty - (original?.qty ?? 0)) * item.price;
  }, 0) - order.items.reduce((sum, original) => (
    items.some((item) => item.name === original.name) ? sum : sum + original.qty * original.price
  ), 0);
  const [paymentMethod, setPaymentMethod] = useState<MetodoCobro>(order.paymentMethod === "tarjeta" ? "terminal" : order.paymentMethod === "pago_movil" ? "transferencia" : order.paymentMethod);
  const [pagoOpen, setPagoOpen] = useState(false);
  const [estrellas, setEstrellas] = useState(0);
  const [comentarioCliente, setComentarioCliente] = useState("");
  const [cashPart, setCashPart] = useState("");
  const [transferPart, setTransferPart] = useState("");
  const mapQuery = [order.address, order.area].filter((part) => part.trim() !== "").join(" ");
  const mapUrl = order.mapLink || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
  const [coords, setCoords] = useState<{
    lat: number | null;
    lng: number | null;
    link_navegacion: string | null;
    polyline: { lat: number; lng: number }[];
  }>({
    lat: null,
    lng: null,
    link_navegacion: null,
    polyline: [],
  });
  const { here } = useDriverGps();
  useEffect(() => {
    let stop = false;
    const qs = here ? `?lat=${here.lat}&lng=${here.lng}` : "";
    void apiFetch(`/api/app-repartidor/pedidos/${order.id}/ubicacion${qs}`).then((data) => {
      if (stop) return;
      const rec = data && typeof data === "object" ? data as {
        lat?: number | null;
        lng?: number | null;
        link_navegacion?: string | null;
        polyline?: { lat: number; lng: number }[];
      } : {};
      const lat = rec.lat == null ? null : Number(rec.lat);
      const lng = rec.lng == null ? null : Number(rec.lng);
      setCoords({
        lat: lat === 0 && lng === 0 ? null : lat,
        lng: lat === 0 && lng === 0 ? null : lng,
        link_navegacion: rec.link_navegacion || null,
        polyline: Array.isArray(rec.polyline) ? rec.polyline : [],
      });
    }).catch(() => {});
    return () => {
      stop = true;
    };
  }, [order.id, order.lat, order.lng, here ? 1 : 0]);
  const modified = qtyChanged || paymentMethod !== order.paymentMethod;
  const paidCovered = order.paid && chargeTotal <= order.total;
  const changeQty = (name: string, delta: number) => {
    setItems((list) => list.flatMap((i) => {
      if (i.name !== name) return [i];
      const qty = i.qty + delta;
      const locked = i.lockedQty ?? 0;
      if (qty < 0) return [i];
      if (delta > 0 && qty + locked > (inventory[name] ?? 0)) { toast.error("No hay suficiente stock en la camioneta"); return [i]; }
      if (qty === 0 && locked === 0) return [];
      return [{ ...i, qty }];
    }));
  };

  const addProduct = (row: CatalogItem) => {
    const current = items.find((item) => item.name === row.name);
    if (current) {
      changeQty(current.name, 1);
      return;
    }
    if ((inventory[row.name] ?? 0) < 1) {
      toast.error("No hay suficiente stock en la camioneta");
      return;
    }
    setItems((list) => [...list, { name: row.name, qty: 1, price: row.price, ...(row.productId != null ? { productId: row.productId } : {}) }]);
  };

  const [step, setStep] = useState<Step>(() => (
    order.esperaDesde && order.llegoEn && !order.codigoValidadoEn ? "wait" : initialDeliveryStep(order)
  ));
  const [code, setCode] = useState("");
  const [received, setReceived] = useState("");
  const [receiptFiles, setReceiptFiles] = useState<File[]>([]);
  const receiptUrls = useFotos(receiptFiles);
  const [esperaDesde, setEsperaDesde] = useState<number | null>(() => {
    const parsed = order.esperaDesde ? Date.parse(order.esperaDesde) : NaN;
    return Number.isFinite(parsed) ? parsed : null;
  });
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState("");

  const [codeSince, setCodeSince] = useState<number | null>(null);
  const [helpAskedAt, setHelpAskedAt] = useState<number | null>(null);
  const [terceroAsked, setTerceroAsked] = useState(false);
  const [ayudaResuelta, setAyudaResuelta] = useState(false);
  const [receptorNombre, setReceptorNombre] = useState("");
  const [lugar, setLugar] = useState("");
  const [receptorFiles, setReceptorFiles] = useState<File[]>([]);
  const receptorUrls = useFotos(receptorFiles);
  const [dejarAsked, setDejarAsked] = useState(false);
  const [otroAbierto, setOtroAbierto] = useState(false);
  const [otroNota, setOtroNota] = useState("");

  useEffect(() => {
    if (step !== "wait" && step !== "code") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  useEffect(() => {
    if (step === "code") setCodeSince((prev) => prev ?? Date.now());
  }, [step]);

  useEffect(() => {
    if (!order.codigoValidadoEn) return;
    setStep((current) => (current === "summary" || current === "review" || current === "pay" || current === "calificar" || current === "done" ? current : "summary"));
  }, [order.codigoValidadoEn]);

  const esperaMs = 5 * 60 * 1000;
  const remainingMs = esperaDesde == null ? esperaMs : Math.max(0, esperaMs - (now - esperaDesde));
  const countdown = `${Math.floor(Math.ceil(remainingMs / 1000) / 60)}:${String(Math.ceil(remainingMs / 1000) % 60).padStart(2, "0")}`;
  const codeHelpReady = codeSince != null && now - codeSince >= 3 * 60 * 1000;
  const skipReady = helpAskedAt != null && now - helpAskedAt >= 15 * 60 * 1000;

  const prepaid = order.paid ? Math.min(chargeTotal, order.total) : 0;
  const due = chargeTotal - prepaid;
  const mixedCash = Number(cashPart) || 0;
  const mixedTransfer = Number(transferPart) || 0;
  const cashDue = paymentMethod === "efectivo" ? due : paymentMethod === "mixto" ? mixedCash : 0;
  const virtualDue = paymentMethod === "mixto" ? mixedTransfer : due - cashDue;
  const needsPhoto = (paymentMethod === "transferencia" || paymentMethod === "mixto") && !order.paid && virtualDue > 0;
  const cashReceived = Number(received) || 0;
  const change = cashReceived - cashDue;
  const mixtoCents = Math.round(mixedCash * 100) + Math.round(mixedTransfer * 100);
  const validSplit = paymentMethod !== "mixto" || due === 0 || (mixedCash > 0 && mixedTransfer > 0 && mixtoCents === Math.round(due * 100));
  const nombreListo = receptorNombre.trim().split(/\s+/).filter(Boolean).length >= 2;
  const listoTercero = !order.entregaTercero || (nombreListo && receptorFiles.length > 0);
  const listoDejar = !order.entregaDejar || (lugar.trim().length >= 3 && receptorFiles.length > 0);
  const canConfirmPay = listoTercero && listoDejar && validSplit && (cashDue === 0 || cashReceived >= cashDue) && (!needsPhoto || receiptFiles.length > 0);

  const markArrival = async () => {
    if (busy) return;
    if (order.llegoEn) {
      setStep("client");
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/api/app-repartidor/pedidos/${order.id}/llegada`, { method: "POST" });
      setStep("client");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const requestClientCall = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const created = await apiFetch(`/api/app-repartidor/pedidos/${order.id}/solicitar-llamada`, { method: "POST" }) as { espera_desde?: string };
      const id = solicitudId(created);
      if (id == null) throw new Error("No se pudo iniciar la llamada");
      const parsed = created.espera_desde ? Date.parse(created.espera_desde) : NaN;
      setEsperaDesde(Number.isFinite(parsed) ? parsed : Date.now());
      setNow(Date.now());
      setStep("wait");
      toast.info("Call Center está marcando al cliente");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const skipAfterHelp = async () => {
    if (!skipReady || busy) return;
    setBusy(true);
    try {
      await apiFetch(`/api/app-repartidor/pedidos/${order.id}/no-entregado`, { method: "POST" });
      toast.info("Pedido saltado. Sigue con la ruta.");
      navigate({ to: remaining > 0 ? "/orders" : "/checkout" });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const markNotDelivered = async (motivo: "nadie" | "reagendar" | "otro", nota?: string) => {
    if (!order.intentoLiberado || busy) return;
    if (motivo === "otro" && (nota || "").trim().length < 3) return;
    setBusy(true);
    try {
      await apiFetch(`/api/app-repartidor/pedidos/${order.id}/no-entregado`, {
        method: "POST",
        body: JSON.stringify({ motivo, ...(nota ? { nota: nota.trim() } : {}) }),
      });
      toast.info("Pedido marcado como no entregado");
      navigate({ to: remaining > 0 ? "/orders" : "/checkout" });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const confirmCode = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await apiFetch(`/api/app-repartidor/pedidos/${order.id}/codigo`, {
        method: "POST",
        body: JSON.stringify({ codigo: code }),
      });
      setStep("summary");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const askCodeHelp = async () => {
    if (!codeHelpReady || busy) return;
    setBusy(true);
    try {
      const created = await apiFetch("/api/app-repartidor/soporte", {
        method: "POST",
        body: JSON.stringify({
          motivo: "ayuda_codigo",
          nota: `Ayuda con el código del pedido ${order.numeroPedido}. El cliente no lo tiene.`,
          pedido_id: order.id,
        }),
      });
      if (solicitudId(created) == null) throw new Error("No se pudo avisar a Call Center");
      toast.success("Call Center recibió la solicitud de ayuda con el código");
      setHelpAskedAt(Date.now());
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const askTercero = async () => {
    if (!codeHelpReady || busy || terceroAsked) return;
    setBusy(true);
    try {
      const created = await apiFetch("/api/app-repartidor/soporte", {
        method: "POST",
        body: JSON.stringify({
          motivo: "ayuda_tercero",
          nota: `Pide entregar el pedido ${order.numeroPedido} a otra persona.`,
          pedido_id: order.id,
        }),
      });
      if (solicitudId(created) == null) throw new Error("No se pudo avisar a Call Center");
      toast.success("Call Center recibió la solicitud para entregar a otra persona");
      setTerceroAsked(true);
      setHelpAskedAt((prev) => prev ?? Date.now());
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const askDejar = async () => {
    if (!codeHelpReady || busy || dejarAsked) return;
    setBusy(true);
    try {
      const created = await apiFetch("/api/app-repartidor/soporte", {
        method: "POST",
        body: JSON.stringify({
          motivo: "ayuda_dejar",
          nota: `Pide dejar el pedido ${order.numeroPedido} en un lugar, con foto.`,
          pedido_id: order.id,
        }),
      });
      if (solicitudId(created) == null) throw new Error("No se pudo avisar a Call Center");
      toast.success("Call Center recibió la solicitud para dejar el paquete");
      setDejarAsked(true);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const reportToCallCenter = async () => {
    const nota = reportNote.trim();
    if (!nota || busy) return;
    setBusy(true);
    try {
      const created = await apiFetch("/api/app-repartidor/soporte", {
        method: "POST",
        body: JSON.stringify({ motivo: "incidencia", nota, pedido_id: order.id }),
      });
      if (solicitudId(created) == null) throw new Error("No se pudo avisar a Call Center");
      toast.success("Call Center recibió la nota");
      setReportNote("");
      setReportOpen(false);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const confirmProducts = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (qtyChanged) {
        await apiFetch(`/api/app-repartidor/pedidos/${order.id}/productos`, {
          method: "PUT",
          body: JSON.stringify({
            items: items.filter((item) => item.qty > 0).map((item) => ({
              nombre: item.name,
              cantidad: item.qty,
              ...(item.productId != null ? { fkid_producto: item.productId } : {}),
            })),
          }),
        });
      }
      setStep("pay");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const sumarFoto = async (origen: "camera" | "gallery", actuales: File[], poner: (files: File[]) => void) => {
    if (actuales.length >= MAX_FOTOS) {
      toast.error("Solo caben 4 fotos");
      return;
    }
    try {
      const file = await takeReceiptPhoto(origen);
      poner([...actuales, file]);
      toast.success("Foto lista");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const confirmDelivery = async () => {
    if (!canConfirmPay || busy) return;
    if (needsPhoto && !receiptFiles.length) return;
    if (order.entregaTercero && (!nombreListo || !receptorFiles.length)) return;
    if (order.entregaDejar && (lugar.trim().length < 3 || !receptorFiles.length)) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("metodo", paymentMethod);
      form.append("monto_efectivo", String(cashDue));
      form.append("monto_transferencia", String(Math.max(0, virtualDue)));
      if (needsPhoto) for (const file of receiptFiles) form.append("comprobante", file);
      if ((order.entregaTercero || order.entregaDejar) && receptorFiles.length) {
        if (order.entregaTercero) form.append("receptor_nombre", receptorNombre.trim());
        if (order.entregaDejar) form.append("lugar", lugar.trim());
        for (const file of receptorFiles) form.append("receptor", file);
      }
      const entregado = await apiFetch(`/api/app-repartidor/pedidos/${order.id}/entregar`, { method: "POST", body: form }) as { calificacion_avisada?: boolean };
      toast.success(modified ? "Call Center notificado: entrega con pedido modificado" : "Call Center notificado: pedido entregado y pagado");
      if (entregado?.calificacion_avisada === false) toast.error("El pedido quedó entregado, pero no se pudo pedir la calificación por WhatsApp");
      setStep("calificar");
    } catch (error) {
      if (errorStatus(error) === 409) {
        const msg = errorMessage(error);
        if (/no entregado/i.test(msg)) {
          toast.error(msg);
          void navigate({ to: "/orders" });
        } else {
          toast.success(modified ? "Call Center notificado: entrega con pedido modificado" : "Call Center notificado: pedido entregado y pagado");
          setStep("calificar");
        }
      } else {
        toast.error(errorMessage(error));
      }
    } finally {
      setBusy(false);
    }
  };

  const seguir = () => {
    if (remaining > 0) setStep("done");
    else void navigate({ to: "/checkout" });
  };

  const enviarCalificacion = async () => {
    if (estrellas < 1) {
      seguir();
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/api/app-repartidor/pedidos/${order.id}/calificar`, {
        method: "POST",
        body: JSON.stringify({ estrellas, comentario: comentarioCliente }),
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
      seguir();
    }
  };

  const leaveAfterDone = () => {
    navigate({ to: remaining > 0 ? "/orders" : "/checkout" });
  };

  const omitirPorAhora = async () => {
    if (!order) return;
    setBusy(true);
    try {
      await apiFetch(`/api/app-repartidor/pedidos/${order.id}/omitir`, { method: "POST" });
      toast.success("Parada omitida. Sigue con la siguiente.");
      void navigate({ to: "/orders" });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const retomarParada = async () => {
    if (!order) return;
    setBusy(true);
    try {
      await apiFetch(`/api/app-repartidor/pedidos/${order.id}/retomar`, { method: "POST" });
      toast.success("Parada retomada");
      onReload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const mostrarEntrega = isOpen(order.estadoEntrega) && (puedeOmitir || paradaActual);

  return (
    <MobileLayout soporte>
      <TopHeader title={`Pedido #${order.numeroPedido}`} back="/orders" />
      <div className="space-y-3 p-4 pb-6">

        <section className="soft-card p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black">Pedido <span className="text-order-blue">#{order.numeroPedido}</span></h2>
            <StatusBadge>{step === "done" ? "Entregado" : "En ruta"}</StatusBadge>
          </div>
          <p className="mt-4 text-[10px] font-black uppercase text-muted-foreground">Cliente</p>
          <p className="mt-1 flex items-center gap-2 text-sm font-bold"><UserRound size={17} className="text-primary" />{order.customer}</p>
          {puedeOmitir && order.estadoEntrega !== "omitido" ? (
            <Button variant="outline" className="mt-3 w-full" disabled={busy} onClick={() => setConfirmarOmitir(true)}>Omitir por ahora</Button>
          ) : null}
          {order.estadoEntrega === "omitido" ? (
            <Button className="mt-3 w-full" disabled={busy} onClick={() => void retomarParada()}>Retomar entrega</Button>
          ) : null}
          {order.minutos ? <p className="mt-3 flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"><Clock3 size={12} className="text-primary" />{order.minutos} min de traslado</p> : null}
          <p className="mt-4 text-[10px] font-black uppercase text-muted-foreground">Dirección</p>
          <div className="mt-1 flex gap-2 text-xs"><MapPin size={17} className="shrink-0 text-primary" /><p>{order.address} {order.area} Durango, Dgo.</p></div>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground"><Clock3 size={12} className="text-primary" />{textoFranja(order.ventana)}</p>
        </section>

        {mostrarEntrega && step !== "done" ? (
          <section className="soft-card space-y-2 p-4">
            <p className="text-sm font-bold">Punto de entrega</p>
            <DeliveryMap
              lat={coords.lat}
              lng={coords.lng}
              fallbackUrl={mapUrl}
              navigateUrl={coords.link_navegacion}
              polyline={coords.polyline}
              address={`${order.address} ${order.area} Durango`.trim()}
            />
          </section>
        ) : null}
        {mostrarEntrega && step === "arrive" && (
          <div className="screen-enter space-y-5">
            {order.notes && <section className="soft-card p-4"><p className="text-[10px] font-black uppercase text-muted-foreground">Notas de entrega</p><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{order.notes}</p></section>}
            <Button className="w-full" disabled={busy} onClick={() => void markArrival()}><MapPin /> Ya estoy en la ubicación</Button>
          </div>
        )}

        {mostrarEntrega && step === "client" && (
          <div className="screen-enter space-y-5">
            <section className="soft-card p-5 text-center">
              <h3 className="text-base font-black">¿El cliente está en el lugar?</h3>
              <p className="mt-1 text-xs text-muted-foreground">Si no está, avisaremos al Call Center para marcarle.</p>
            </section>
            <Button className="w-full" disabled={busy} onClick={() => setStep("code")}>Sí, continuar con la entrega</Button>
            <Button variant="outline" className="w-full" disabled={busy} onClick={() => void requestClientCall()}>No, el cliente no está</Button>
            <Button variant="secondary" className="w-full" disabled={busy} onClick={() => setReportOpen((open) => !open)}><Phone /> Contactar Call Center</Button>
            {reportOpen ? (
              <section className="soft-card space-y-3 p-4">
                <p className="text-[10px] font-black uppercase text-muted-foreground">Nota para Call Center</p>
                <textarea
                  value={reportNote}
                  onChange={(event) => setReportNote(event.target.value.slice(0, 500))}
                  onFocus={(event) => {
                    const campo = event.currentTarget;
                    window.setTimeout(() => campo.scrollIntoView({ block: "center" }), 300);
                  }}
                  placeholder="Qué pasó en la entrega"
                  className="min-h-24 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
                <Button className="w-full" disabled={busy || !reportNote.trim()} onClick={() => void reportToCallCenter()}>Enviar nota</Button>
              </section>
            ) : null}
            {callCenterPhone ? (
              <a href={`tel:${callCenterPhone.replace(/\s/g, "")}`} onClick={() => toast.success("Llamando al Call Center")} className="block"><Button variant="secondary" className="w-full"><Phone /> Contactar Call Center</Button></a>
            ) : null}
          </div>
        )}

        {mostrarEntrega && step === "wait" && (
          <div className="screen-enter space-y-5">
            <section className="soft-card p-6 text-center">
              <p className="text-[10px] font-black uppercase text-muted-foreground">Esperando al cliente</p>
              <p className="mt-3 text-5xl font-black tabular-nums text-primary">{countdown}</p>
              <p className="mt-2 text-sm leading-6">{order.intentoLiberado ? "Call Center liberó este intento. Ya puedes cerrarlo." : "Call Center tiene que liberar el intento para cerrar esta parada."}</p>
            </section>
            <Button variant="secondary" className="w-full" disabled={busy} onClick={() => setStep("client")}>El cliente apareció, reintentar</Button>
            <Button className="w-full" disabled={!order.intentoLiberado || busy} onClick={() => void markNotDelivered("nadie")}>No contestaron / No había nadie</Button>
            <Button variant="outline" className="w-full" disabled={!order.intentoLiberado || busy} onClick={() => void markNotDelivered("reagendar")}>Agendar para otro día</Button>
            <Button variant="secondary" className="w-full" disabled={!order.intentoLiberado || busy} onClick={() => setOtroAbierto((open) => !open)}>Otro</Button>
            {otroAbierto ? (
              <section className="soft-card space-y-3 p-4">
                <textarea
                  value={otroNota}
                  onChange={(event) => setOtroNota(event.target.value.slice(0, 200))}
                  placeholder="Qué pasó en la entrega"
                  className="min-h-24 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
                <Button className="w-full" disabled={!order.intentoLiberado || busy || otroNota.trim().length < 3} onClick={() => void markNotDelivered("otro", otroNota)}>Cerrar con este motivo</Button>
              </section>
            ) : null}
            <Button variant="outline" className="w-full" onClick={() => setStep("code")}>Reintentar esta entrega</Button>
          </div>
        )}

        {mostrarEntrega && step === "code" && (
          <div className="screen-enter space-y-5">
            <section className="soft-card p-5">
              <h3 className="text-base font-black">Código de verificación</h3>
              <p className="mt-1 text-xs text-muted-foreground">Pídele al cliente el código de 6 dígitos en persona para continuar.</p>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                placeholder="••••••"
                className="mt-4 h-14 w-full rounded-2xl border border-border bg-background text-center text-2xl font-black tracking-[0.35em] outline-none focus:border-primary"
              />
            </section>
            <Button className="w-full" onClick={() => void confirmCode()} disabled={code.length < 6 || busy}>Verificar código</Button>
            <Button variant="outline" className="w-full" disabled={busy} onClick={() => setStep("client")}>Atrás</Button>
            {codeHelpReady ? (
              <>
                <Button variant="secondary" className="w-full" disabled={busy || helpAskedAt != null} onClick={() => void askCodeHelp()}>
                  {helpAskedAt ? "Ayuda enviada a Call Center" : "Solicitar ayuda con código"}
                </Button>
                <Button variant="outline" className="w-full" disabled={busy || terceroAsked} onClick={() => void askTercero()}>
                  {terceroAsked ? "Autorización enviada" : "Autorización entrega a terceros"}
                </Button>
                <Button variant="outline" className="w-full" disabled={busy || dejarAsked} onClick={() => void askDejar()}>
                  {dejarAsked ? "Solicitud enviada" : "Dejar el paquete en un lugar"}
                </Button>
              </>
            ) : (
              <p className="text-center text-xs text-muted-foreground">Si el cliente no tiene el código, en 3 minutos puedes pedir ayuda a Call Center. No se reenvía.</p>
            )}
            {skipReady && !ayudaResuelta ? (
              <>
                <Button variant="secondary" className="w-full" disabled={busy} onClick={() => setAyudaResuelta(true)}>Se solucionó</Button>
                <Button variant="outline" className="w-full" disabled={busy} onClick={() => void skipAfterHelp()}>No contestó Call Center - Seguir con siguiente pedido</Button>
              </>
            ) : helpAskedAt && !ayudaResuelta ? (
              <p className="text-center text-sm">Si Call Center no responde en 15 minutos, podrás seguir o saltar este pedido.</p>
            ) : null}
          </div>
        )}

        {mostrarEntrega && step === "summary" && (
          <div className="screen-enter space-y-5">
            <section className="soft-card space-y-3 p-5">
              <p className="text-[10px] font-black uppercase text-muted-foreground">Ficha del pedido</p>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">Total</span>
                <b className="text-lg font-black">${order.total}</b>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">Productos</span>
                <b className="text-sm font-black">{order.items.reduce((sum, item) => sum + unidadesItem(item), 0)}</b>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">Método de pago</span>
                <b className="text-sm font-black">{nombreMetodoPedido(order.paymentMethod)}</b>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">Estado</span>
                <b className={`text-sm font-black ${order.paid ? "text-success" : "text-primary"}`}>{order.paid ? "Pagado" : "No pagado"}</b>
              </div>
              {order.receiptUrl ? <img src={order.receiptUrl} alt="Comprobante de transferencia" className="mt-2 h-36 w-full rounded-xl object-cover" /> : null}
            </section>
            {order.entregaTercero ? (
              <section className="soft-card space-y-3 p-4">
                <label className="block text-sm font-bold" htmlFor="receptor">Nombre y apellido de quien recibe</label>
                <input id="receptor" value={receptorNombre} onChange={(event) => setReceptorNombre(event.target.value.slice(0, 120))} placeholder="Nombre y apellido" className="h-12 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary" />
                <FotosAdjuntas urls={receptorUrls} onQuitar={(index) => setReceptorFiles((list) => list.filter((_, i) => i !== index))} />
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => void sumarFoto("camera", receptorFiles, setReceptorFiles)}><Camera /> {receptorFiles.length ? "Otra foto" : "Tomar foto"}</Button>
                  <Button variant="outline" onClick={() => void sumarFoto("gallery", receptorFiles, setReceptorFiles)}>Galería</Button>
                </div>
              </section>
            ) : null}
            {order.entregaDejar ? (
              <section className="soft-card space-y-3 p-4">
                <label className="block text-sm font-bold" htmlFor="lugar">Dónde se deja el paquete</label>
                <input id="lugar" value={lugar} onChange={(event) => setLugar(event.target.value.slice(0, 200))} placeholder="Recepción, caseta, puerta" className="h-12 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary" />
                <FotosAdjuntas urls={receptorUrls} onQuitar={(index) => setReceptorFiles((list) => list.filter((_, i) => i !== index))} />
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => void sumarFoto("camera", receptorFiles, setReceptorFiles)}><Camera /> {receptorFiles.length ? "Otra foto" : "Tomar foto"}</Button>
                  <Button variant="outline" onClick={() => void sumarFoto("gallery", receptorFiles, setReceptorFiles)}>Galería</Button>
                </div>
              </section>
            ) : null}
            <Button className="w-full" disabled={(Boolean(order.entregaTercero) && (!nombreListo || !receptorFiles.length)) || (Boolean(order.entregaDejar) && (lugar.trim().length < 3 || !receptorFiles.length))} onClick={() => setStep("review")}>Confirmar ficha</Button>
          </div>
        )}

        {mostrarEntrega && step === "review" && (
          <div className="screen-enter space-y-5">
            <section className="soft-card p-4">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-black uppercase text-muted-foreground">Productos</p>
                <Button variant="ghost" size="sm" onClick={() => setEditing((v) => !v)} className="gap-1 text-[11px] font-extrabold text-primary"><PencilLine size={13} />{editing ? "Listo" : "Modificar pedido"}</Button>
              </div>
              {items.map((item) => (
                <div key={item.productId ?? item.name} className="mt-3 grid grid-cols-[54px_1fr_auto] items-center gap-3">
                  <img src={product.url} alt={item.name} className="h-16 w-12 object-contain" />
                  <div>
                    <h3 className="text-xs font-black">{item.name}</h3>
                    <p className="text-[11px] text-muted-foreground">${item.price} c/u · {inventory[item.name] ?? 0} en camioneta</p>
                    {item.packageNote ? <p className="text-[11px] font-bold text-muted-foreground">{item.packageNote}</p> : null}
                  </div>
                  {editing ? (
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="icon" aria-label={`Reducir ${item.name}`} disabled={item.qty <= 0} onClick={() => changeQty(item.name, -1)} className="h-7 w-7 rounded-full"><Minus size={14} /></Button>
                      <b className="w-4 text-center text-xs">{unidadesItem(item)}</b>
                      <Button size="icon" aria-label={`Aumentar ${item.name}`} disabled={unidadesItem(item) >= (inventory[item.name] ?? 0)} onClick={() => changeQty(item.name, 1)} className="h-7 w-7 rounded-full"><Plus size={14} /></Button>
                    </div>
                  ) : <b className="text-xs">× {unidadesItem(item)}</b>}
                </div>
              ))}
              {editing ? (
                <div className="mt-3">
                  <Button variant="ghost" size="sm" onClick={() => setAdding((v) => !v)} className="gap-1 text-[11px] font-extrabold text-primary"><Plus size={13} />Agregar producto</Button>
                  {adding ? (
                    <div className="mt-2 space-y-2">
                      {catalog.filter((row) => row.qty > 0).length === 0 ? (
                        <p className="text-[11px] font-bold text-muted-foreground">No hay más producto en la camioneta</p>
                      ) : catalog.filter((row) => row.qty > 0).map((row) => (
                        <button
                          key={row.productId ?? row.name}
                          type="button"
                          className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-left"
                          onClick={() => addProduct(row)}
                        >
                          <span className="text-xs font-black">{row.name}</span>
                          <span className="text-[11px] font-bold text-muted-foreground">{row.qty} en camioneta</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                <span className="text-xs font-bold text-muted-foreground">Total</span>
                <b className="text-lg font-black">${chargeTotal}</b>
              </div>
              {modified && <p className="mt-2 rounded-xl bg-orange-soft px-3 py-2 text-center text-[11px] font-bold text-primary">Pedido modificado — se reportará a Call Center{order.paid && chargeTotal > order.total ? ` · cobrar diferencia $${chargeTotal - order.total}` : ""}</p>}
            </section>
            <section className="soft-card space-y-3 p-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase text-muted-foreground">Registrado</p>
                  <p className="mt-1 text-sm font-black">{nombreMetodoPedido(order.paymentMethod)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase text-muted-foreground">Estado</p>
                  <p className={`mt-1 text-sm font-extrabold ${paidCovered ? "text-success" : "text-primary"}`}>{paidCovered ? "Pagado" : order.paid ? "Diferencia pendiente" : "No pagado"}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Método de pago"
                aria-haspopup="dialog"
                aria-expanded={pagoOpen}
                className="flex h-12 w-full items-center justify-between rounded-2xl border border-primary bg-background px-4 text-sm font-extrabold text-primary"
                onClick={() => setPagoOpen(true)}
              >
                {nombreMetodoCobro(paymentMethod)}
                <ChevronDown size={18} />
              </button>
              <p className="text-xs text-muted-foreground">Si el cliente paga parte en efectivo y parte por transferencia, elige Mixto.</p>
              {(paymentMethod === "terminal" ? order.paymentMethod !== "tarjeta" : paymentMethod !== order.paymentMethod && !(paymentMethod === "transferencia" && order.paymentMethod === "pago_movil")) ? <p className="text-xs">El pedido está en {nombreMetodoPedido(order.paymentMethod)}. Call Center verá este cambio.</p> : null}
              {order.receiptUrl ? <img src={order.receiptUrl} alt="Comprobante de transferencia" className="h-36 w-full rounded-xl object-cover" /> : null}
            </section>
            <Drawer open={pagoOpen} onOpenChange={setPagoOpen} shouldScaleBackground={false}>
              <DrawerContent className="space-y-3 rounded-t-[32px] border-0 bg-card p-5 pb-8 text-foreground">
                <DrawerTitle className="text-lg font-black">Método de pago</DrawerTitle>
                <div className="space-y-2">
                  {METODOS_COBRO.map((row) => {
                    const activo = paymentMethod === row.value;
                    return (
                      <button
                        key={row.value}
                        type="button"
                        className={cn(
                          "flex w-full items-center justify-between rounded-[22px] px-4 py-4 text-left text-sm font-black",
                          activo ? "bg-orange-soft text-primary" : "bg-muted text-foreground",
                        )}
                        onClick={() => {
                          setPaymentMethod(row.value);
                          setReceived("");
                          setCashPart("");
                          setTransferPart("");
                          setPagoOpen(false);
                        }}
                      >
                        {row.label}
                        {activo ? <Check size={18} /> : null}
                      </button>
                    );
                  })}
                </div>
              </DrawerContent>
            </Drawer>
            <Button className="w-full" disabled={busy} onClick={() => void confirmProducts()}><Check /> Confirmar pedido</Button>
          </div>
        )}

        {mostrarEntrega && step === "pay" && (
          <div className="screen-enter space-y-5">
            <section className="soft-card p-4">
              <p className="flex items-center gap-2 text-[10px] font-black uppercase text-muted-foreground"><Banknote size={14} /> Pago</p>
              <button
                type="button"
                className="mt-2 flex w-full items-center justify-between rounded-2xl border border-primary bg-background px-4 py-3 text-left text-sm font-extrabold text-primary"
                onClick={() => { setStep("review"); setPagoOpen(true); }}
              >
                {nombreMetodoCobro(paymentMethod)}
                Cambiar
              </button>
              <p className="mt-2 text-sm font-extrabold">Total: ${chargeTotal}</p>
              {prepaid > 0 && <p className="mt-1 text-xs font-bold text-success">Ya pagado: ${prepaid} · Pendiente: ${due}</p>}
              {order.receiptUrl ? <img src={order.receiptUrl} alt="Comprobante de transferencia" className="mt-3 h-36 w-full rounded-xl object-cover" /> : null}
              {paymentMethod === "mixto" && due > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="block text-xs font-bold text-muted-foreground">Efectivo
                    <input aria-label="Parte en efectivo" type="number" min="0" max={due} value={cashPart} onChange={(event) => { setCashPart(event.target.value); const cash = Number(event.target.value) || 0; if (cash >= 0 && cash < due) setTransferPart(String(Math.round((due - cash) * 100) / 100)); }} className="mt-1 h-12 w-full rounded-xl border border-border bg-background px-4 text-lg font-black" />
                  </label>
                  <label className="block text-xs font-bold text-muted-foreground">Transferencia
                    <input aria-label="Parte en transferencia" type="number" min="0" max={due} value={transferPart} onChange={(event) => { setTransferPart(event.target.value); const wire = Number(event.target.value) || 0; if (wire >= 0 && wire < due) setCashPart(String(Math.round((due - wire) * 100) / 100)); }} className="mt-1 h-12 w-full rounded-xl border border-border bg-background px-4 text-lg font-black" />
                  </label>
                </div>
              )}
              {due > 0 && <p className="mt-3 text-xs font-bold text-muted-foreground">Efectivo: ${cashDue} · Transferencia: ${Math.max(0, virtualDue)}</p>}
              {!validSplit && <p className="mt-2 text-xs font-bold text-primary">Indica cuánto fue de cada uno. Deben sumar ${due}.</p>}
              {cashDue > 0 && <>
                <label className="mt-3 block text-xs font-bold text-muted-foreground">Cantidad recibida
                  <input aria-label="Cantidad recibida" type="number" min="0" value={received} onChange={(event) => setReceived(event.target.value)} placeholder={`$${cashDue}`} className="mt-1 h-14 w-full rounded-2xl border border-border bg-background px-4 text-lg font-black outline-none focus:border-primary" />
                </label>
                {cashReceived > 0 && <p className={`mt-3 rounded-xl px-3 py-2 text-center text-xs font-extrabold ${change >= 0 ? "bg-success-soft text-success" : "bg-orange-soft text-primary"}`}>{change >= 0 ? `Cambio para el cliente: $${change}` : `Faltan $${-change}`}</p>}
              </>}
              {needsPhoto && <>
                <p className="mt-3 text-xs font-bold text-muted-foreground">Comprobante de transferencia obligatorio{prepaid > 0 ? ", aunque el pedido ya esté pagado" : ""}.</p>
                <div className="mt-3"><FotosAdjuntas urls={receiptUrls} onQuitar={(index) => setReceiptFiles((list) => list.filter((_, i) => i !== index))} /></div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => void sumarFoto("camera", receiptFiles, setReceiptFiles)}><Camera /> {receiptFiles.length ? "Otra foto" : "Tomar foto"}</Button>
                  <Button variant="outline" onClick={() => void sumarFoto("gallery", receiptFiles, setReceiptFiles)}>{receiptFiles.length ? "Otra de galería" : "Galería"}</Button>
                </div>
              </>}
            </section>
            <Button className="w-full" disabled={!canConfirmPay || busy} onClick={() => void confirmDelivery()}><Check /> Confirmar entrega y pago</Button>
            <Button variant="outline" className="w-full" disabled={busy} onClick={() => setStep("review")}>Atrás</Button>
          </div>
        )}

        {mostrarEntrega && step === "calificar" && (
          <div className="screen-enter space-y-5">
            <section className="soft-card space-y-3 p-5">
              <h2 className="text-xl font-black">Califica al cliente</h2>
              <div className="flex justify-center gap-2" role="group" aria-label="Calificación en estrellas">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" aria-label={`${n} ${n === 1 ? "estrella" : "estrellas"}`} aria-pressed={estrellas === n} className="grid h-12 w-12 place-items-center" onClick={() => setEstrellas(n)}>
                    <Star size={32} className={n <= estrellas ? "fill-primary text-primary" : "text-muted-foreground"} />
                  </button>
                ))}
              </div>
              <label className="block text-sm font-bold" htmlFor="nota-cliente">Comentario</label>
              <input id="nota-cliente" value={comentarioCliente} onChange={(event) => setComentarioCliente(event.target.value.slice(0, 200))} className="h-12 w-full rounded-xl border border-border bg-background px-3 text-sm" />
            </section>
            <Button className="w-full" disabled={busy} onClick={() => void enviarCalificacion()}>{estrellas < 1 ? "Omitir" : "Enviar calificación"}</Button>
          </div>
        )}

        {mostrarEntrega && step === "done" && (
          <div className="screen-enter space-y-5 text-center">
            <section className="soft-card p-6">
              <span className="success-pop mx-auto grid h-20 w-20 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={42} strokeWidth={3.5} /></span>
              <h2 className="mt-4 text-xl font-black">¡Entrega finalizada!</h2>
              <p className="mt-1 text-sm text-muted-foreground">Pedido #{order.numeroPedido} · {order.customer}</p>
              <p className="mt-3 rounded-xl bg-success-soft px-3 py-2 text-[11px] font-extrabold text-success">Call Center notificado: entregado y pagado</p>
            </section>
            {remaining > 0 && <Button className="w-full" onClick={leaveAfterDone}>Ver siguiente pedido</Button>}
          </div>
        )}
      </div>
      <AlertDialog open={confirmarOmitir} onOpenChange={setConfirmarOmitir}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Omitir este pedido?</AlertDialogTitle>
          </AlertDialogHeader>
          <p className="text-sm text-muted-foreground">Deja de aparecer para entregarlo. Puedes retomarlo después.</p>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={() => void omitirPorAhora()}>Sí, omitir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MobileLayout>
  );
}
