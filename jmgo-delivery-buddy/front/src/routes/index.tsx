import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, PawPrint } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { BrandMark, MobileLayout } from "@/components/app-ui";
import { apiFetch, getToken } from "@/lib/api";
import { ENTRADA_KEY } from "@/lib/entrada.mjs";
import { routeAfterLogin } from "@/lib/live-route";
import mascot from "@/assets/prelogin-courier-cat-real.png";

// No head() here: the home route inherits title/description/og/twitter from
// __root.tsx, and ships no og:image so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Bienvenido — Miau Miau Repartidores" }, { name: "description", content: "Juntos llevamos más michis felices." }, { property: "og:title", content: "Miau Miau Repartidores" }, { property: "og:description", content: "Juntos llevamos más michis felices." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Index,
});

// IMPORTANT: Replace this placeholder. See ./README.md for routing conventions.
function Index() {
  const navigate = useNavigate();
  const conSesion = Boolean(getToken());
  const [ocupado, setOcupado] = useState(false);
  const entrar = () => {
    if (ocupado) return;
    setOcupado(true);
    sessionStorage.setItem(ENTRADA_KEY, "1");
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 12000);
    void apiFetch("/api/app-repartidor/jornada", { signal: ctrl.signal })
      .then((jornada) => {
        const estado = jornada && typeof jornada === "object" && "estado" in jornada ? String((jornada as { estado?: string }).estado || "") : "";
        navigate({ to: routeAfterLogin(estado) });
      })
      .catch((error) => {
        if (getToken()) navigate({ to: "/check-in" });
        else toast.error(error instanceof Error ? error.message : "No se pudo entrar");
      })
      .finally(() => {
        window.clearTimeout(timer);
        setOcupado(false);
      });
  };
  const clase = "z-20 grid h-14 grid-cols-[1fr_auto] items-center rounded-2xl bg-card px-5 text-center text-sm font-extrabold text-foreground transition-transform active:scale-[.98] disabled:opacity-70";
  return (
    <MobileLayout>
      <div className="relative flex min-h-dvh flex-col overflow-hidden bg-primary px-6 pb-8 pt-7 text-primary-foreground">
        <PawPrint className="absolute -right-3 top-20 rotate-12 opacity-10" size={82} />
        <PawPrint className="absolute -left-5 top-[44%] -rotate-12 opacity-10" size={76} />
        <div className="relative z-10"><BrandMark inverse /></div>
        <div className="absolute inset-x-0 top-[16%] flex h-[48%] items-end justify-end">
          <span className="absolute bottom-5 right-8 h-40 w-40 rounded-full bg-orange-soft opacity-20" />
          <img src={mascot} alt="Gato repartidor Miau Miau" width={1024} height={1280} className="relative z-10 h-full w-auto max-w-[84%] object-contain object-bottom" />
        </div>
        <div className="z-20 mt-auto mb-5">
          <h1 className="text-[39px] font-black leading-[.92]">¡Hola<br />Repartidor!</h1>
          <p className="mt-4 text-base font-semibold leading-snug">Juntos llevamos más<br />michis felices</p>
        </div>
        {conSesion ? (
          <button type="button" className={clase} disabled={ocupado} onClick={entrar}><span>Entrar</span><ArrowRight size={20} className="text-primary" /></button>
        ) : (
          <Link to="/login" className={clase}><span>Iniciar sesión</span><ArrowRight size={20} className="text-primary" /></Link>
        )}
        <p className="z-20 mt-5 text-center text-xs font-semibold">Miau-Miau siempre contigo</p>
      </div>
    </MobileLayout>
  );
}
