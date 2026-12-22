import { createFileRoute } from "@tanstack/react-router";
import { ChevronRight, CircleAlert, MapPin, MessageCircleQuestion, PawPrint, Phone } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MobileLayout, TopHeader } from "@/components/app-ui";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { callCenterPhoneFromMe, errorMessage, solicitudId } from "@/lib/pedido";
import { pollSolicitud } from "@/lib/poll";
import support from "@/assets/support-agent-new.png";

export const Route = createFileRoute("/support")({ head: () => ({ meta: [{ title: "Soporte — Miau Miau" }, { name: "description", content: "Ayuda para repartidores Miau Miau." }, { property: "og:title", content: "Soporte — Miau Miau" }, { property: "og:description", content: "Ayuda para repartidores Miau Miau." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }), component: Support });

type Motivo = "llamada" | "incidencia" | "no_localizado" | "otro";

function Support() {
  const rows = [[CircleAlert, "Reportar incidencia", "incidencia"], [MapPin, "Cliente no localizado", "no_localizado"], [MessageCircleQuestion, "Otro problema", "otro"]] as const;
  const [waiting, setWaiting] = useState(false);
  const [tel, setTel] = useState("");
  const [conCheckIn, setConCheckIn] = useState<boolean | null>(null);
  const wa = tel.replace(/\D/g, "");
  const waNum = wa.length === 10 ? `52${wa}` : wa;
  const stopPollRef = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    void apiFetch("/api/app-repartidor/me").then((me) => {
      if (vivo) setTel(callCenterPhoneFromMe(me) || "");
    }).catch(() => {});
    void apiFetch("/api/app-repartidor/jornada").then((jornada) => {
      const estado = jornada && typeof jornada === "object" ? String((jornada as { estado?: string }).estado || "") : "";
      const listo = estado === "esperando_call_center" || estado === "validada" || estado === "cerrada";
      if (!vivo) return;
      setConCheckIn(listo);
      if (!listo) toast("Primero debes hacer check-in para acceder al soporte.");
    }).catch(() => {});
    return () => { vivo = false; stopPollRef.current?.(); };
  }, []);

  const [falla, setFalla] = useState<"" | "averia" | "clima">("");
  const [fallaNota, setFallaNota] = useState("");

  const requestSupport = async (motivo: Motivo | "averia" | "clima", nota?: string) => {
    if (waiting) return;
    setWaiting(true);
    try {
      const created = await apiFetch("/api/app-repartidor/soporte", {
        method: "POST",
        body: JSON.stringify({ motivo, ...(nota ? { nota } : {}) }),
      });
      const id = solicitudId(created);
      if (id == null) throw new Error("No se pudo iniciar la solicitud");
      stopPollRef.current?.();
      stopPollRef.current = pollSolicitud(id, () => {
        setWaiting(false);
        toast.success("Solicitud enviada al Call Center");
      }, () => {});
    } catch (error) {
      toast.error(errorMessage(error));
      setWaiting(false);
    }
  };

  return (
    <MobileLayout nav>
      <TopHeader title="Soporte" />
      <div className="relative overflow-hidden px-5 py-7 text-center">
        <PawPrint className="pointer-events-none absolute -left-6 top-6 rotate-[-20deg] text-primary/10" size={72} />
        <PawPrint className="pointer-events-none absolute -right-8 top-40 rotate-[25deg] text-primary/10" size={88} />
        <PawPrint className="pointer-events-none absolute -left-4 bottom-24 rotate-[15deg] text-primary/10" size={64} />
        <img src={support} alt="Agente de Call Center" className="relative mx-auto h-44 w-auto object-contain" />
        <h2 className="mt-2 text-xl font-black">¿Necesitas ayuda?</h2>
        <p className="mx-auto mt-1 max-w-[270px] text-sm text-muted-foreground">Podemos contactarnos con el cliente por ti.</p>
        {tel ? <p className="mt-4 text-center text-2xl font-black">{tel}</p> : null}
        {conCheckIn === false ? <p className="mt-6 text-base">Primero debes hacer check-in para acceder al soporte.</p> : null}
        {conCheckIn && tel ? (
          <div className="mt-6 space-y-3">
            <a href={`tel:${tel.replace(/\s/g, "")}`} className={cn(buttonVariants({ variant: "outline" }), "w-full")}><Phone /> Llamar a Call Center</a>
            <a href={`https://wa.me/${waNum}`} target="_blank" rel="noreferrer" className={cn(buttonVariants(), "w-full")}>Escribir</a>
          </div>
        ) : null}
        {conCheckIn ? (
          <>
            <Button className="mt-6 w-full" disabled={waiting} onClick={() => void requestSupport("llamada")}>
              <Phone />{waiting ? "Esperando al Call Center..." : "Pedir que llamen al cliente"}
            </Button>
            <div className="mt-5 space-y-3 text-left">
              <Button variant="outline" className="w-full" disabled={waiting} onClick={() => setFalla("averia")}>Se descompuso el vehículo</Button>
              <Button variant="outline" className="w-full" disabled={waiting} onClick={() => setFalla("clima")}>No se puede entregar por el clima</Button>
              {falla ? (
                <>
                  <textarea value={fallaNota} onChange={(event) => setFallaNota(event.target.value.slice(0, 500))} placeholder="Qué pasó" className="min-h-24 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
                  <Button className="w-full" disabled={waiting || fallaNota.trim().length < 3} onClick={() => void requestSupport(falla, fallaNota.trim())}>Avisar a Call Center</Button>
                </>
              ) : null}
            </div>
            <div className="mt-5 divide-y divide-border overflow-hidden rounded-2xl bg-card text-left">
              {rows.map(([Icon, label, motivo]) => (
                <button key={label} disabled={waiting} onClick={() => void requestSupport(motivo)} className="grid w-full grid-cols-[28px_1fr_auto] items-center px-4 py-4 text-sm">
                  <Icon size={18} />
                  <span>{label}</span>
                  <ChevronRight size={17} />
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </MobileLayout>
  );
}
