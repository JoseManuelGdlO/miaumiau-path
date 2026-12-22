import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Clock3, MapPin, PackageCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MobileLayout, StatusBadge, TopHeader } from "@/components/app-ui";
import { PullToRefresh } from "@/components/pull-refresh";
import { Button } from "@/components/ui/button";
import { useLiveRouteEvents } from "@/context/live-route";
import { apiFetch } from "@/lib/api";
import { ordersReaction } from "@/lib/live-route";
import {
  asPedidoList,
  asRecord,
  esperaLiberacion,
  depositCoversRoute,
  errorMessage,
  errorStatus,
  textValue,
  isOmitted,
  isOpen,
  jornadaCerradaEn,
  jornadaEstado,
  isSkipped,
  pedidoTotal,
  puedeCheckoutLista,
  textoFranja,
  toPedido,
  pasoLasCinco,
  type PedidoView,
} from "@/lib/pedido";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import truck from "@/assets/ill-truck.png";

export const Route = createFileRoute("/orders/")({
  head: () => ({ meta: [{ title: "Actividades — Miau Miau" }, { name: "description", content: "Actividades y entregas asignadas al repartidor." }, { property: "og:title", content: "Actividades — Miau Miau" }, { property: "og:description", content: "Actividades y entregas asignadas al repartidor." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Orders,
});

function Orders() {
  const [orders, setOrders] = useState<PedidoView[]>([]);
  const [forbidden, setForbidden] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [depositCovers, setDepositCovers] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const [retry, setRetry] = useState(0);
  const [esperandoLiberacion, setEsperandoLiberacion] = useState(false);
  const [diaCerrado, setDiaCerrado] = useState(false);
  const [saludo, setSaludo] = useState("");
  const navigate = useNavigate();
  const seenIds = useRef<Set<string> | null>(null);
  const [reagendar, setReagendar] = useState<{ id: string; fecha: string } | null>(null);
  const [reagendando, setReagendando] = useState(false);
  const [puedeOmitir, setPuedeOmitir] = useState(false);

  const avisarPedidoNuevo = (texto: string) => {
    toast.success(texto);
    if (typeof Notification === "undefined") return;
    if (Notification.permission === "granted") {
      new Notification("Pedido nuevo", { body: texto });
      return;
    }
    if (Notification.permission === "default") void Notification.requestPermission();
  };

  useLiveRouteEvents((event) => {
    if (ordersReaction(event.type) === "reload-pedidos") setRetry((n) => n + 1);
    if (event.type === "ruta.actualizada") {
      avisarPedidoNuevo(event.motivo === "pago"
        ? "Call Center registró el pago por transferencia"
        : "Call Center te envió un pedido nuevo");
    }
  });

  useEffect(() => {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission();
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [data, jornada, me] = await Promise.all([
          apiFetch("/api/app-repartidor/pedidos"),
          apiFetch("/api/app-repartidor/jornada").catch(() => null),
          apiFetch("/api/app-repartidor/me").catch(() => null),
        ]);
        if (cancelled) return;
        const nombre = textValue(asRecord(me), "nombre") ?? "";
        setSaludo(nombre.trim().split(/\s+/)[0] || "");
        setPuedeOmitir(Boolean(asRecord(me)?.puede_omitir));
        const listed = asPedidoList(data).map(toPedido).filter((order): order is PedidoView => Boolean(order));
        listed.sort((a, b) => a.orden - b.orden);
        if (seenIds.current) {
          const nuevos = listed.filter((row) => isOpen(row.estadoEntrega) && !seenIds.current?.has(row.id));
          if (nuevos.length > 0) avisarPedidoNuevo(nuevos.length === 1 ? `Pedido ${nuevos[0].numeroPedido} asignado` : `${nuevos.length} pedidos nuevos asignados`);
        }
        seenIds.current = new Set(listed.map((row) => row.id));
        setOrders(listed);
        setEsperandoLiberacion(esperaLiberacion(data));
        setDiaCerrado(jornadaEstado(me, jornada) === "cerrada");
        setDepositCovers(depositCoversRoute(jornadaCerradaEn(jornada), listed));
        setForbidden(null);
        setLoadError(null);
        setReady(true);
      } catch (error) {
        if (cancelled) return;
        if (errorStatus(error) === 403) {
          setForbidden(errorMessage(error));
          setLoadError(null);
          setOrders([]);
          setEsperandoLiberacion(false);
          setDiaCerrado(false);
          setDepositCovers(null);
          setReady(true);
          return;
        }
        const message = errorMessage(error);
        toast.error(message);
        setForbidden(null);
        setLoadError(message);
        setEsperandoLiberacion(false);
        setDiaCerrado(false);
        setOrders([]);
        setDepositCovers(null);
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [retry]);

  const omitidos = orders.filter((order) => isOmitted(order.estadoEntrega));
  const done = orders.filter((order) => !isOpen(order.estadoEntrega) && !isOmitted(order.estadoEntrega));
  const abiertos = orders.filter((order) => isOpen(order.estadoEntrega));
  const next = abiertos[0];
  const cola = abiertos.slice(1);
  const remaining = abiertos.length;
  const hechos = done.length;
  const entregados = done.filter((order) => !isSkipped(order.estadoEntrega)).length;
  const fallidos = done.filter((order) => isSkipped(order.estadoEntrega)).length;
  const totalDia = orders.length;
  const bannerTitulo = loadError ? "No se pudieron cargar" : forbidden ? "Check-in pendiente" : totalDia === 0 ? "Sin paradas" : `Tienes ${totalDia} ${totalDia === 1 ? "pedido" : "pedidos"} hoy`;
  const bannerAvance = !loadError && !forbidden && totalDia > 0 ? `${hechos} de ${totalDia} entregados` : forbidden ? "Valida la carga para ver las paradas." : loadError ? null : "Esperando una nueva actividad del Call Center.";
  const tardeCierre = pasoLasCinco();
  const routeDone = orders.length > 0 && !esperandoLiberacion && remaining === 0 && omitidos.length === 0;
  const checkoutHecho = routeDone && diaCerrado;
  const mustDeposit = routeDone && !diaCerrado && depositCovers === false;
  const mostrarCheckout = puedeCheckoutLista({
    esperandoLiberacion,
    checkoutHecho,
    hayPedidos: orders.length > 0,
  });

  useEffect(() => {
    if (!ready || forbidden || loadError || !mustDeposit) return;
    void navigate({ to: "/checkout" });
  }, [ready, forbidden, loadError, mustDeposit, navigate]);

  return (
    <MobileLayout nav soporte>
      <TopHeader greeting nombre={saludo} />
      <PullToRefresh onRefresh={() => setRetry((value) => value + 1)}>
      <section className="-mt-1 min-h-[calc(100dvh-132px)] overflow-hidden rounded-t-[22px] bg-background">
        <div className="screen-enter space-y-3 px-3 py-4">
          <section className="relative flex items-center gap-3 overflow-hidden rounded-[22px] bg-primary px-5 py-5 text-primary-foreground">
            <div className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-white/10" />
            <div className="absolute -bottom-10 right-16 h-24 w-24 rounded-full bg-white/10" />
            <div className="relative min-w-0 flex-1">
              <p className="text-[11px] font-bold text-primary-foreground">Ruta de hoy</p>
              <h2 className="mt-1 text-xl font-extrabold leading-tight text-balance">{bannerTitulo}</h2>
              {bannerAvance ? <p className="mt-2 text-sm font-medium leading-snug tabular-nums">{bannerAvance}</p> : null}
              {!loadError && !forbidden && totalDia > 0 ? (
                <span className="mt-3 block h-2 overflow-hidden rounded-full bg-white/20">
                  <span className="block h-full rounded-full bg-primary-foreground" style={{ width: `${Math.round((hechos / totalDia) * 100)}%` }} />
                </span>
              ) : null}
              {remaining > 0 ? <p className="mt-2 text-xs font-medium">{remaining} {remaining === 1 ? "parada restante" : "paradas restantes"}</p> : null}
            </div>
            <img src={truck} alt="" width={816} height={816} loading="lazy" className="relative h-16 w-16 shrink-0 object-contain drop-shadow-sm" />
          </section>

          {ready && !forbidden && !loadError ? (
            <div className="grid grid-cols-3 gap-2 pt-2">
              <div className="soft-card px-2 py-3 text-center">
                <p className="text-xl font-extrabold tabular-nums text-primary">{remaining}</p>
                <p className="mt-1 text-[11px] font-semibold leading-tight text-muted-foreground">Por entregar</p>
              </div>
              <div className="soft-card px-2 py-3 text-center">
                <p className="text-xl font-extrabold tabular-nums text-success">{entregados}</p>
                <p className="mt-1 text-[11px] font-semibold leading-tight text-muted-foreground">Entregados</p>
              </div>
              <div className="soft-card px-2 py-3 text-center">
                <p className="text-xl font-extrabold tabular-nums text-primary">{fallidos}</p>
                <p className="mt-1 text-[11px] font-semibold leading-tight text-muted-foreground">No entregado</p>
              </div>
            </div>
          ) : null}

          {!ready ? null : forbidden ? (
            <section className="soft-card p-6 text-center">
              <p className="text-sm text-muted-foreground">{forbidden}</p>
              <Link to="/check-in"><Button className="mt-4 w-full">Ir a check-in</Button></Link>
            </section>
          ) : loadError ? (
            <section className="soft-card p-6 text-center">
              <p className="text-sm text-muted-foreground">{loadError}</p>
              <Button className="mt-4 w-full" onClick={() => { setReady(false); setRetry((n) => n + 1); }}>Reintentar</Button>
            </section>
          ) : next ? (
            <>
              <p className="pt-1 text-sm font-extrabold">Paradas del día</p>
              <NextCard order={next} index={next.orden || hechos + 1} tardeCierre={tardeCierre} onReagendar={() => setReagendar({ id: next.id, fecha: "" })} />
              {cola.length > 0 ? (
                <div className="space-y-2">
                  {cola.map((order) => {
                    const cuerpo = (
                      <>
                        <div className="grid h-8 w-8 place-items-center rounded-full bg-orange-soft text-xs font-black text-primary">{order.orden || ""}</div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-extrabold text-order-blue">#{order.numeroPedido}</p>
                          <h3 className="truncate text-sm font-extrabold">{order.customer}</h3>
                          <p className="text-[10px] text-muted-foreground">{puedeOmitir ? "Toca para entregar" : textoFranja(order.ventana)}</p>
                        </div>
                      </>
                    );
                    const clase = "soft-card grid grid-cols-[34px_minmax(0,1fr)] items-center gap-3 p-3";
                    return puedeOmitir ? (
                      <Link key={order.id} to="/orders/$id" params={{ id: order.id }} className={clase}>{cuerpo}</Link>
                    ) : (
                      <div key={order.id} className={clase}>{cuerpo}</div>
                    );
                  })}
                </div>
              ) : null}
              {omitidos.map((order) => (
                <Link key={order.id} to="/orders/$id" params={{ id: order.id }} className="soft-card block p-3">
                  <p className="text-[10px] font-extrabold text-order-blue">#{order.numeroPedido}</p>
                  <h3 className="text-sm font-extrabold">{order.customer}</h3>
                  <p className="text-xs text-muted-foreground">Omitida por ahora. Toca para retomarla.</p>
                </Link>
              ))}
            </>
          ) : omitidos.length ? (
            <div className="space-y-2">
              <p className="pt-1 text-sm font-extrabold">Paradas omitidas</p>
              {omitidos.map((order) => (
                <Link key={order.id} to="/orders/$id" params={{ id: order.id }} className="soft-card block p-3">
                  <p className="text-[10px] font-extrabold text-order-blue">#{order.numeroPedido}</p>
                  <h3 className="text-sm font-extrabold">{order.customer}</h3>
                  <p className="text-xs text-muted-foreground">Omitida por ahora. Toca para retomarla.</p>
                </Link>
              ))}
            </div>
          ) : mustDeposit ? null : <section className="py-6 text-center">
            <Clock3 className="mx-auto text-primary" size={32} />
            <h2 className="mt-3 text-lg font-black">{esperandoLiberacion ? "Siguiente pedido en espera" : checkoutHecho ? "Gracias por tu trabajo" : "Esperando actividad"}</h2>
            {checkoutHecho ? null : <p className="mt-2 text-sm text-muted-foreground">{esperandoLiberacion ? "La siguiente parada se abre al terminar la entrega." : orders.length > 0 ? "Puedes depositar el efectivo. Si Call Center te manda otro pedido, aparece aquí." : "El Call Center te avisará cuando tengas una nueva asignación."}</p>}
            {checkoutHecho || mostrarCheckout ? null : <p className="mt-4 text-xs font-bold text-primary">Disponible · Pendiente de asignación</p>}
            {mostrarCheckout ? <Link to="/checkout"><Button className="mt-4 h-12 w-full text-base">Check-out</Button></Link> : null}
          </section>}
          {!loadError && done.length > 0 && <p className="pt-1 text-sm font-extrabold">Actividades realizadas</p>}
          {!loadError && done.map((order) => <DoneCard key={order.id} order={order} skipped={isSkipped(order.estadoEntrega)} />)}
        </div>
      </section>
      </PullToRefresh>
      <AlertDialog open={reagendar != null} onOpenChange={(open) => { if (!open) setReagendar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Reagendar por demanda de pedidos?</AlertDialogTitle>
          </AlertDialogHeader>
          <label className="block text-sm">
            ¿Qué día se puede entregar?
            <input
              type="date"
              className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3"
              value={reagendar?.fecha || ""}
              onChange={(event) => setReagendar((current) => current ? { ...current, fecha: event.target.value } : current)}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir en ruta</AlertDialogCancel>
            <AlertDialogAction
              disabled={!reagendar?.fecha || reagendando}
              onClick={(event) => {
                event.preventDefault();
                if (!reagendar?.fecha || reagendando) return;
                setReagendando(true);
                void apiFetch(`/api/app-repartidor/pedidos/${reagendar.id}/no-entregado`, {
                  method: "POST",
                  body: JSON.stringify({ motivo: "demanda", fecha_sugerida: reagendar.fecha }),
                }).then(() => {
                  toast.success("Se avisó a Call Center y al cliente");
                  setReagendar(null);
                  setRetry((n) => n + 1);
                }).catch((error) => toast.error(errorMessage(error))).finally(() => setReagendando(false));
              }}
            >
              {reagendando ? "Enviando…" : "Enviar a Call Center"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MobileLayout>
  );
}

function NextCard({ order, index, tardeCierre, onReagendar }: { order: PedidoView; index: number; tardeCierre: boolean; onReagendar: () => void }) {
  const place = [order.address, order.area].filter(Boolean).join(" ");
  return (
    <div className="space-y-2">
      <Link to="/orders/$id" params={{ id: order.id }} className="relative block pb-2 transition-transform active:scale-[0.99]">
        <span aria-hidden className="absolute inset-x-3 bottom-0 top-3 rounded-[22px] bg-orange-soft" />
        <span className="soft-card relative block px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0 break-all text-sm font-bold text-order-blue">#{order.numeroPedido}</p>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-sm font-black text-primary-foreground">{index}</span>
          </div>
          <h3 className="mt-2 text-xl font-extrabold leading-tight">{order.customer}</h3>
          <p className="mt-2 flex items-start gap-1.5 text-sm leading-snug text-foreground">
            <MapPin size={16} className="mt-0.5 shrink-0 text-primary" />
            <span>{place}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-soft px-3 py-1.5 text-xs font-bold text-primary">
              <Clock3 size={13} />
              {textoFranja(order.ventana)}
            </span>
            <span className="inline-flex items-center rounded-full bg-muted px-3 py-1.5 text-xs font-bold text-foreground">${pedidoTotal(order)}</span>
            {order.minutos ? <span className="inline-flex items-center rounded-full bg-muted px-3 py-1.5 text-xs font-bold text-foreground">{order.minutos} min</span> : null}
          </div>
          <span className="mt-3 flex items-center justify-end gap-0.5 text-xs font-bold text-primary">Abrir parada <ChevronRight size={16} /></span>
        </span>
      </Link>
      {tardeCierre ? (
        <div className="grid grid-cols-2 gap-2">
          <Link to="/orders/$id" params={{ id: order.id }}><Button className="w-full">Entregar ahora</Button></Link>
          <Button variant="outline" className="w-full" onClick={onReagendar}>Enviar a Call Center</Button>
        </div>
      ) : null}
    </div>
  );
}

function DoneCard({ order, skipped }: { order: PedidoView; skipped: boolean }) {
  return (
    <div className="soft-card grid grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-3 p-3">
      <div className="grid h-8 w-8 place-items-center rounded-full bg-muted"><PackageCheck size={16} /></div>
      <div>
        <p className="text-[10px] font-extrabold text-order-blue">#{order.numeroPedido}</p>
        <h3 className="text-xs font-extrabold">{order.customer}</h3>
        <p className="text-[10px] text-muted-foreground">{textoFranja(order.ventana)}</p>
      </div>
      <StatusBadge green={!skipped}>{skipped ? "No entregado" : "Entregado"}</StatusBadge>
    </div>
  );
}
