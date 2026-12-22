import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Banknote, Camera, CreditCard, Check, Package, PawPrint, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MobileLayout, TopHeader } from "@/components/app-ui";
import { EvidenciaFoto, type EvidenciaServidor } from "@/components/evidencia-foto";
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
import { useLiveRouteEvents } from "@/context/live-route";
import { apiFetch } from "@/lib/api";
import { evidenciasOcultas } from "@/lib/configuracion";
import { takeReceiptPhoto } from "@/lib/camera";
import {
  asPedidoList,
  asRecord,
  errorMessage,
  errorStatus,
  isDelivered,
  isOpen,
  isSkipped,
  jornadaEstado,
  jornadaLines,
  numberValue,
  toPedido,
  unidadesItem,
  mediaUrl,
  type PedidoView,
} from "@/lib/pedido";
import cat from "@/assets/ill-profile-cat.png";

export const Route = createFileRoute("/checkout")({
  head: () => ({ meta: [{ title: "Cierre de día — Miau Miau" }, { name: "description", content: "Checkout del repartidor: depósito y stock restante." }, { property: "og:title", content: "Cierre de día — Miau Miau" }, { property: "og:description", content: "Checkout del repartidor: depósito y stock restante." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Checkout,
});

type LoadLine = { name: string; qty: number; price: number; leftover: number };

function Checkout() {
  const [pending, setPending] = useState(0);
  const [deliveredCount, setDeliveredCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [cash, setCash] = useState(0);
  const [virtual, setVirtual] = useState(0);
  const [valorCarga, setValorCarga] = useState(0);
  const [load, setLoad] = useState<LoadLine[]>([]);
  const [dayClosed, setDayClosed] = useState(false);
  const [waitingRelease, setWaitingRelease] = useState(false);
  const [receipt, setReceipt] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [forbidden, setForbidden] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(0);
  const [cobros, setCobros] = useState<{ numero_pedido?: string; metodo?: string; monto_efectivo?: number; monto_transferencia?: number; comprobante_url?: string | null }[]>([]);
  const [combustible, setCombustible] = useState<EvidenciaServidor | null>(null);
  const [cargaCombustible, setCargaCombustible] = useState<boolean | null>(null);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const navigate = useNavigate();
  const avisoCierre = useRef(false);

  const marcarDiaCompletado = () => {
    setDayClosed(true);
    setWaitingRelease(false);
    if (avisoCierre.current) return;
    avisoCierre.current = true;
    toast.success("Día Completado");
  };

  useLiveRouteEvents((event) => {
    if (event.type === "jornada.actualizada") {
      void apiFetch("/api/app-repartidor/jornada").then((jornada) => {
        if (jornadaEstado(null, jornada) === "cerrada") marcarDiaCompletado();
      }).catch(() => {});
      return;
    }
    if (event.type !== "ruta.actualizada") return;
    if (event.motivo === "pago") {
      toast.success("Call Center registró el pago por transferencia");
      return;
    }
    toast.success("Call Center te envió un pedido nuevo");
    void navigate({ to: "/orders" });
  });

  const loadedValue = load.reduce((sum, line) => sum + line.qty * line.price, 0);
  const leftoverValue = load.reduce((sum, line) => sum + line.leftover * line.price, 0);
  const expected = loadedValue - leftoverValue;
  const routeFinished = pending === 0;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [pedidos, me, jornada, inventario] = await Promise.all([
          apiFetch("/api/app-repartidor/pedidos"),
          apiFetch("/api/app-repartidor/me").catch(() => null),
          apiFetch("/api/app-repartidor/jornada").catch(() => null),
          apiFetch("/api/app-repartidor/inventario").catch(() => null),
        ]);
        if (cancelled) return;
        const listed = asPedidoList(pedidos).map(toPedido).filter((row): row is PedidoView => Boolean(row));
        setPending(listed.filter((row) => isOpen(row.estadoEntrega)).length);
        setDeliveredCount(listed.filter((row) => isDelivered(row.estadoEntrega)).length);
        setSkippedCount(listed.filter((row) => isSkipped(row.estadoEntrega)).length);
        const meRec = asRecord(me);
        const jornadaRec = asRecord(jornada);
        const efectivoCobrado = numberValue(jornadaRec, "efectivo_cobrado");
        setCash(efectivoCobrado || numberValue(meRec, "efectivo_hoy", "efectivo", "efectivo_a_depositar"));
        setVirtual(numberValue(jornadaRec, "virtual_cobrado"));
        const listedCobros = jornadaRec?.["cobros"];
        setCobros(Array.isArray(listedCobros) ? listedCobros as typeof cobros : []);
        setValorCarga(numberValue(jornadaRec, "valor_carga", "dinero_esperado"));
        const prices = new Map(jornadaLines(jornada).map((line) => [line.name, line.price]));
        const stock = Array.isArray(inventario)
          ? inventario as { nombre?: string; cantidad?: number }[]
          : [];
        if (stock.length > 0) {
          setLoad(stock.filter((row) => row.nombre && (Number(row.cantidad) || 0) > 0).map((row) => {
            const qty = Number(row.cantidad) || 0;
            return { name: String(row.nombre), qty, price: prices.get(String(row.nombre)) ?? 0, leftover: qty };
          }));
        } else {
          const deliveredQty = new Map<string, number>();
          for (const row of listed) {
            if (!isDelivered(row.estadoEntrega)) continue;
            for (const item of row.items) {
              deliveredQty.set(item.name, (deliveredQty.get(item.name) ?? 0) + unidadesItem(item));
            }
          }
          setLoad(jornadaLines(jornada).map((line) => ({
            name: line.name,
            qty: line.qty,
            price: line.price,
            leftover: Math.max(0, line.qty - (deliveredQty.get(line.name) ?? 0)),
          })));
        }
        const estado = jornadaEstado(me, jornada);
        const comprobante = Boolean(asRecord(jornada)?.["comprobante_deposito_path"]);
        const evidencias = asRecord(jornadaRec?.["evidencias"]);
        const fotoCombustible = (evidencias?.["combustible"] as EvidenciaServidor | null | undefined) ?? null;
        setCombustible(fotoCombustible);
        if (fotoCombustible) setCargaCombustible((actual) => actual ?? true);
        setDayClosed(estado === "cerrada");
        setWaitingRelease(estado !== "cerrada" && comprobante);
        setForbidden(null);
        setReady(true);
      } catch (error) {
        if (cancelled) return;
        if (errorStatus(error) === 403) {
          setForbidden(errorMessage(error));
          setReady(true);
          return;
        }
        toast.error(errorMessage(error));
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tick]);

  useEffect(() => {
    if (!waitingRelease || dayClosed) return;
    let stop = false;
    const tick = async () => {
      try {
        const jornada = await apiFetch("/api/app-repartidor/jornada");
        if (stop) return;
        if (jornadaEstado(null, jornada) === "cerrada") marcarDiaCompletado();
      } catch {
        // El siguiente intento vuelve a preguntar.
      }
    };
    const timer = window.setInterval(() => { void tick(); }, 3000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [waitingRelease, dayClosed]);

  const captureDeposit = async () => {
    try {
      const file = await takeReceiptPhoto();
      setReceiptFile(file);
      setReceipt(true);
      toast.success("Comprobante de depósito subido");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const pideCombustible = !evidenciasOcultas();
  const combustibleListo = !pideCombustible
    || cargaCombustible === false
    || (cargaCombustible === true && combustible != null);

  const submitCaja = async () => {
    if (!receiptFile || busy || !combustibleListo) return;
    setConfirmarCierre(false);
    setBusy(true);
    try {
      const form = new FormData();
      form.append("efectivo", String(cash));
      form.append("comprobante", receiptFile);
      const reemplaza = waitingRelease || dayClosed;
      await apiFetch("/api/app-repartidor/caja", { method: "POST", body: form });
      setWaitingRelease(true);
      toast.success(reemplaza
        ? "El comprobante anterior se sustituyó por este"
        : "Depósito enviado. Call Center debe liberar el cierre");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <MobileLayout nav soporte>
      <TopHeader title="Cierre de día" />
      <PullToRefresh onRefresh={() => setTick((value) => value + 1)}>
      <div className="relative overflow-hidden p-5 pb-8">
        <PawPrint className="pointer-events-none absolute -right-6 top-8 rotate-[20deg] text-primary/10" size={80} />

        {!ready ? null : forbidden ? (
          <section className="soft-card p-6 text-center">
            <p className="text-sm text-muted-foreground">{forbidden}</p>
            <Link to="/check-in"><Button className="mt-5 w-full">Ir a check-in</Button></Link>
          </section>
        ) : !routeFinished ? (
          <section className="soft-card p-6 text-center">
            <img src={cat} alt="" width={816} height={816} loading="lazy" className="mx-auto h-28 w-28 object-contain" />
            <h2 className="mt-2 text-lg font-black">Aún tienes ruta pendiente</h2>
            <p className="mx-auto mt-1 max-w-[260px] text-sm text-muted-foreground">Te quedan {pending} pedidos. El cierre se habilita al terminar la ruta.</p>
            <Link to="/orders"><Button className="mt-5 w-full">Volver a mi ruta</Button></Link>
          </section>
        ) : dayClosed ? (
          <section className="soft-card space-y-3 p-6 text-center">
            <h2 className="text-2xl font-black">¡Gracias por tu trabajo!</h2>
            <p className="text-base">Nos vemos mañana para más entregas.</p>
            <p className="text-sm font-semibold">Día completado</p>
          </section>
        ) : (
          <div className="screen-enter space-y-3">
            <p className="flex items-center justify-center gap-2 rounded-2xl bg-success-soft px-4 py-3 text-xs font-extrabold text-success"><ShieldCheck size={16} /> Deposita el efectivo del día. Si Call Center te asigna otro pedido, te avisamos.</p>
            {dayClosed && <p className="flex items-center justify-center gap-2 rounded-2xl bg-success-soft px-4 py-3 text-xs font-extrabold text-success"><ShieldCheck size={16} /> Día Completado</p>}

            <section className="soft-card grid grid-cols-3 gap-2 p-4 text-center">
              <div>
                <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-orange-soft text-primary"><Package size={19} /></span>
                <p className="mt-2 text-lg font-black tabular-nums">${valorCarga || loadedValue}</p>
                <p className="text-[11px] font-bold text-muted-foreground">Valor de la carga</p>
              </div>
              <div>
                <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-orange-soft text-primary"><Banknote size={19} /></span>
                <p className="mt-2 text-lg font-black tabular-nums">${cash}</p>
                <p className="text-[11px] font-bold text-muted-foreground">Efectivo cobrado</p>
              </div>
              <div>
                <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-orange-soft text-primary"><CreditCard size={19} /></span>
                <p className="mt-2 text-lg font-black tabular-nums">${virtual}</p>
                <p className="text-[11px] font-bold text-muted-foreground">Virtual cobrado</p>
              </div>
            </section>

            <section className="soft-card p-4">
              <p className="flex items-center gap-1.5 text-[10px] font-black uppercase text-muted-foreground"><Package size={13} /> Producto sobrante en camioneta</p>
              <div className="mt-2 space-y-1.5 text-xs font-semibold">
                {load.map((t) => <p key={t.name} className="flex justify-between"><span className="text-muted-foreground">{t.name}</span><b>{t.leftover} de {t.qty}</b></p>)}
              </div>
            </section>

            <section className="soft-card p-4">
              <p className="text-[10px] font-black uppercase text-muted-foreground">Resumen</p>
              <div className="mt-2 space-y-1.5 text-xs font-semibold">
                <p className="flex justify-between"><span className="text-muted-foreground">Entregas completadas</span><b>{deliveredCount}</b></p>
                <p className="flex justify-between"><span className="text-muted-foreground">No entregados</span><b>{skippedCount}</b></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Valor cargado</span><b>${valorCarga || loadedValue}</b></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Valor sobrante</span><b>${leftoverValue}</b></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Monto esperado de la carga</span><b>${valorCarga || expected}</b></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Efectivo a depositar</span><b>${cash}</b></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Transferencias</span><b>${virtual}</b></p>
              </div>
            </section>

            {cobros.length > 0 ? (
              <section className="soft-card space-y-3 p-4">
                <p className="text-[10px] font-black uppercase text-muted-foreground">Cobros del día</p>
                {cobros.map((cobro, index) => (
                  <div key={cobro.numero_pedido || index} className="space-y-1 text-xs font-semibold">
                    <p className="flex justify-between"><span>{cobro.numero_pedido || "Pedido"} · {cobro.metodo}</span></p>
                    <p className="flex justify-between text-muted-foreground"><span>Efectivo ${cobro.monto_efectivo || 0}</span><span>Transferencia ${cobro.monto_transferencia || 0}</span></p>
                    {cobro.comprobante_url ? <img src={mediaUrl(cobro.comprobante_url)} alt={`Comprobante ${cobro.numero_pedido || ""}`} className="h-28 w-full rounded-xl object-cover" /> : null}
                  </div>
                ))}
              </section>
            ) : null}

            {pideCombustible ? (
              <section className="soft-card p-4">
                <p className="text-[10px] font-black uppercase text-muted-foreground">Combustible</p>
                <h2 className="mt-1 text-lg font-extrabold leading-tight">¿Cargaste combustible?</h2>
                <p className="mt-2 text-sm leading-snug">Hay que responder para enviar el cierre. Si cargaste, fotografía el ticket y el odómetro.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={cargaCombustible === true ? "default" : "outline"}
                    onClick={() => setCargaCombustible(true)}
                  >
                    Sí
                  </Button>
                  <Button
                    type="button"
                    variant={cargaCombustible === false ? "default" : "outline"}
                    onClick={() => setCargaCombustible(false)}
                  >
                    No
                  </Button>
                </div>
              </section>
            ) : null}
            {pideCombustible && cargaCombustible === true ? (
              <EvidenciaFoto
                tipo="combustible"
                titulo="Ticket de combustible y odómetro"
                texto="Después de cargar combustible, una sola foto con el ticket y el odómetro. Los dos tienen que leerse."
                servidor={combustible}
                onGuardada={setCombustible}
              />
            ) : null}

            <button onClick={() => void captureDeposit()} className="grid w-full place-items-center gap-2 rounded-2xl border-2 border-dashed border-border bg-card py-8 text-xs font-bold text-muted-foreground active:scale-[0.99]">
              {receipt ? <><Check size={26} className="text-success" /> Captura del comprobante subida</> : <><Camera size={26} /> Subir captura del comprobante de depósito</>}
            </button>
            <p className="rounded-2xl bg-orange-soft px-4 py-3 text-center text-xs font-bold text-primary">Si vuelves a subir otra foto o envías el cierre de nuevo, se elimina el comprobante anterior y se sustituye por este.</p>

            {waitingRelease && <p className="rounded-2xl bg-orange-soft px-4 py-3 text-center text-xs font-extrabold text-primary">Esperando liberación de Call Center</p>}
            <Button className="w-full" disabled={!receipt || busy || !combustibleListo} onClick={() => setConfirmarCierre(true)}><Check /> {busy ? "Cerrando…" : waitingRelease || dayClosed ? "Enviar de nuevo" : "Enviar cierre"}</Button>
          </div>
        )}
      </div>
      </PullToRefresh>
      <AlertDialog open={confirmarCierre} onOpenChange={setConfirmarCierre}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Enviar el cierre de jornada a Call Center?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={busy || !combustibleListo} onClick={() => void submitCaja()}>{busy ? "Cerrando…" : "Sí, enviar"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MobileLayout>
  );
}
