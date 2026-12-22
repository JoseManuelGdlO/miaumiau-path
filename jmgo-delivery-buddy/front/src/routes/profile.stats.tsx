import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays, PackageCheck, PawPrint, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MobileLayout, StatCard, TopHeader } from "@/components/app-ui";
import { apiFetch } from "@/lib/api";
import { asRecord, errorMessage, numberValue, textValue } from "@/lib/pedido";
import cat from "@/assets/ill-profile-cat.png";

export const Route = createFileRoute("/profile/stats")({
  head: () => ({ meta: [{ title: "Mis estadísticas — Miau Miau" }, { name: "description", content: "Estadísticas de entregas del repartidor." }, { property: "og:title", content: "Mis estadísticas — Miau Miau" }, { property: "og:description", content: "Estadísticas de entregas del repartidor." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: ProfileStats,
});

function textoUltimaEntrega(raw: string | undefined) {
  const dia = String(raw || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return "Sin entregas";
  const [y, m, d] = dia.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

function readMeta(rec: Record<string, unknown> | undefined) {
  if (!rec) return undefined;
  const value = rec["meta"];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function ProfileStats() {
  const [hoy, setHoy] = useState(0);
  const [semana, setSemana] = useState(0);
  const [mes, setMes] = useState(0);
  const [total, setTotal] = useState(0);
  const [ultima, setUltima] = useState("Sin entregas");
  const [calificacion, setCalificacion] = useState("—");
  const [puntos, setPuntos] = useState(0);
  const [meta, setMeta] = useState<number | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await apiFetch("/api/app-repartidor/estadisticas");
        if (cancelled) return;
        const rec = asRecord(data);
        if (!rec) {
          toast.error("No se pudieron cargar los datos");
          return;
        }
        setHoy(numberValue(rec, "hoy"));
        setSemana(numberValue(rec, "semana"));
        setMes(numberValue(rec, "mes"));
        setTotal(numberValue(rec, "total"));
        setUltima(textoUltimaEntrega(textValue(rec, "fecha_ultima_entrega")));
        const n = numberValue(rec, "calificacion_promedio");
        setCalificacion(n > 0 ? n.toFixed(1) : "—");
        setPuntos(numberValue(rec, "puntos"));
        setMeta(readMeta(rec));
      } catch (error) {
        if (cancelled) return;
        toast.error(errorMessage(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const barMeta = meta ?? 0;
  const pct = barMeta > 0 ? Math.min(100, (hoy / barMeta) * 100) : 0;
  const remaining = Math.max(0, barMeta - hoy);

  return (
    <MobileLayout nav>
      <TopHeader title="Mis estadísticas" back="/profile" />
      <div className="relative overflow-hidden px-5 pb-4 pt-4">
        <PawPrint className="pointer-events-none absolute -right-6 top-8 rotate-[20deg] text-primary/10" size={80} />
        <div className="grid grid-cols-2 gap-3">
          <StatCard icon={PackageCheck} value={String(hoy)} label="Entregas de hoy" tone="orange" />
          <StatCard icon={CalendarDays} value={String(semana)} label="Entregas esta semana" tone="blue" />
          <StatCard icon={CalendarDays} value={String(mes)} label="Entregas este mes" tone="green" />
          <StatCard icon={PackageCheck} value={String(total)} label="Entregas totales" tone="blue" />
          <StatCard icon={Star} value={calificacion} label="Calificación" tone="purple" />
          <StatCard icon={CalendarDays} value={ultima} label="Última entrega" tone="green" />
          <StatCard icon={Star} value={String(puntos)} label="Puntos" tone="purple" />
        </div>
        <div className="soft-card mt-3 p-4">
          <p className="text-[10px] font-black uppercase text-muted-foreground">Meta diaria</p>
          <p className="mt-1 text-sm font-extrabold tabular-nums">{hoy} / {barMeta} entregas</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-orange-soft">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          {barMeta > 0 ? (
            remaining > 0 ? (
              <>
                <p className="mt-3 text-sm font-black">¡Vas muy bien!</p>
                <p className="text-xs text-muted-foreground">Te faltan {remaining} entregas para completar tu meta de hoy.</p>
              </>
            ) : (
              <p className="mt-3 text-sm font-black">¡Completaste tu meta de hoy!</p>
            )
          ) : null}
        </div>
        <img src={cat} alt="" loading="lazy" width={816} height={816} className="mx-auto mt-6 h-20 w-20 object-contain" />
      </div>
    </MobileLayout>
  );
}
