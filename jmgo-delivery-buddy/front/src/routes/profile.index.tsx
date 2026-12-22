import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BarChart3, CalendarDays, ChevronRight, LogOut, PackageCheck, PawPrint, Star, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MobileLayout, StatCard, TopHeader } from "@/components/app-ui";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/context/app-state";
import { apiFetch, clearToken } from "@/lib/api";
import { quitarPushNativo } from "@/lib/aviso-push";
import { asRecord, errorMessage, numberValue, textValue } from "@/lib/pedido";
import avatarDriver from "@/assets/avatar-driver.png.asset.json";
import cat from "@/assets/ill-profile-cat.png";

function textoUltimaEntrega(raw: string | undefined) {
  const dia = String(raw || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return "Sin entregas";
  const [y, m, d] = dia.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

export const Route = createFileRoute("/profile/")({
  head: () => ({ meta: [{ title: "Mi perfil — Miau Miau" }, { name: "description", content: "Perfil y resumen del repartidor." }, { property: "og:title", content: "Mi perfil — Miau Miau" }, { property: "og:description", content: "Perfil y resumen del repartidor." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Profile,
});

function Profile() {
  const { reset } = useAppState();
  const navigate = useNavigate();
  const [nombre, setNombre] = useState("");
  const [entregasHoy, setEntregasHoy] = useState(0);
  const [totalEntregas, setTotalEntregas] = useState(0);
  const [ultimaEntrega, setUltimaEntrega] = useState("Sin entregas");
  const [calificacion, setCalificacion] = useState<string>("—");
  const [efectivoHoy, setEfectivoHoy] = useState(0);
  const [foto, setFoto] = useState("");
  const [subiendo, setSubiendo] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await apiFetch("/api/app-repartidor/me");
        if (cancelled) return;
        const rec = asRecord(data);
        if (!rec) {
          toast.error("No se pudieron cargar los datos");
          return;
        }
        setNombre(textValue(rec, "nombre") ?? "");
        setEntregasHoy(numberValue(rec, "entregas_hoy"));
        setTotalEntregas(numberValue(rec, "total_entregas"));
        setUltimaEntrega(textoUltimaEntrega(textValue(rec, "fecha_ultima_entrega")));
        const n = numberValue(rec, "calificacion_promedio");
        setCalificacion(n > 0 ? n.toFixed(1) : "—");
        setEfectivoHoy(numberValue(rec, "efectivo_hoy"));
        setFoto(textValue(rec, "foto") ?? "");
      } catch (error) {
        if (cancelled) return;
        toast.error(errorMessage(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const rowClass = "grid h-auto w-full grid-cols-[28px_1fr_auto] items-center px-4 py-4 text-left text-sm font-semibold";
  const origen = String(import.meta.env["VITE_API_BASE_URL"] || "").replace(/\/api\/?$/, "").replace(/\/$/, "");
  const fotoSrc = foto ? `${origen}${foto}` : avatarDriver.url;
  const cambiarFoto = async (file: File | undefined) => {
    if (!file || subiendo) return;
    setSubiendo(true);
    try {
      const form = new FormData();
      form.append("foto", file);
      const data = await apiFetch("/api/app-repartidor/me/foto", { method: "POST", body: form });
      setFoto(textValue(asRecord(data), "foto") ?? "");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <MobileLayout nav>
      <TopHeader title="Mi perfil" />
      <div className="relative overflow-hidden rounded-b-[28px] bg-primary px-5 pb-8 pt-4 text-primary-foreground">
        <PawPrint className="pointer-events-none absolute -left-4 bottom-2 rotate-[-18deg] text-primary-foreground/15" size={70} />
        <PawPrint className="pointer-events-none absolute right-24 -top-4 rotate-[20deg] text-primary-foreground/15" size={56} />
        <div className="relative flex items-center gap-4">
          <img src={fotoSrc} alt={nombre || "Repartidor"} className="h-[68px] w-[68px] rounded-full border-4 border-primary-foreground/70 object-cover" />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-black leading-tight">{nombre}</h2>
            <p className="mt-1 text-sm font-semibold text-primary-foreground/85">
              {calificacion === "—" ? "Sin calificación" : `${calificacion} de calificación`}
            </p>
            <label className="mt-2 inline-flex h-9 cursor-pointer items-center rounded-md bg-primary-foreground px-3 text-sm font-bold text-primary">
              {subiendo ? "Subiendo foto" : "Cambiar foto"}
              <input type="file" accept="image/*" className="sr-only" disabled={subiendo} onChange={(event) => { void cambiarFoto(event.target.files?.[0]); event.target.value = ""; }} />
            </label>
          </div>
          <img src={cat} alt="" loading="lazy" width={816} height={816} className="ml-auto h-16 w-16 shrink-0 object-contain" />
        </div>
      </div>
      <div className="px-5 pb-4 pt-4">
        <div className="grid grid-cols-2 gap-3">
          <StatCard icon={PackageCheck} value={String(entregasHoy)} label="Entregas de hoy" tone="orange" />
          <StatCard icon={PackageCheck} value={String(totalEntregas)} label="Entregas totales" tone="blue" />
          <StatCard icon={Star} value={calificacion} label="Calificación" tone="purple" />
          <StatCard icon={CalendarDays} value={ultimaEntrega} label="Última entrega" tone="green" />
        </div>
        <p className="mt-3 text-xs font-semibold text-muted-foreground">Efectivo cobrado hoy: ${efectivoHoy}</p>
        <Button className="mt-4 h-12 w-full text-base" onClick={() => navigate({ to: "/checkout" })}>Check-out</Button>
        <div className="mt-3 divide-y divide-border overflow-hidden rounded-2xl bg-card">
          <Button variant="ghost" onClick={() => navigate({ to: "/profile/stats" })} className={rowClass}><BarChart3 size={18} className="text-primary" /><span>Mis estadísticas</span><ChevronRight size={17} className="text-muted-foreground" /></Button>
          <Button variant="ghost" onClick={() => navigate({ to: "/profile/achievements" })} className={rowClass}><Trophy size={18} className="text-primary" /><span>Mis logros</span><ChevronRight size={17} className="text-muted-foreground" /></Button>
          <Button variant="ghost" onClick={() => { void quitarPushNativo().finally(() => { reset(); clearToken(); navigate({ to: "/login" }); }); }} className={rowClass}><LogOut size={18} className="text-primary" /><span>Cerrar sesión</span><ChevronRight size={17} className="text-muted-foreground" /></Button>
        </div>
      </div>
    </MobileLayout>
  );
}
