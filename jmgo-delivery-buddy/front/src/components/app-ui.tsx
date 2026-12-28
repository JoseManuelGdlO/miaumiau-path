import { Link, useRouterState } from "@tanstack/react-router";
import { useLiveRouteEvents } from "@/context/live-route";
import { AlertTriangle, Bell, ChevronLeft, ChevronRight, Clock3, Hand, Headphones, Phone, Route as RouteIcon, StickyNote, Unlock, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { Button, buttonVariants } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { callCenterPhoneFromMe } from "@/lib/pedido";
import { VERSION_APP } from "@/lib/version";
import { cn } from "@/lib/utils";
import logo from "@/assets/miau-miau-logo.png";
import logoWhite from "@/assets/miau-logo-white.png";

const ocultarChrome = createContext<(v: boolean) => void>(() => {});

function digitos(tel: string) {
  const n = tel.replace(/\D/g, "");
  return n.length === 10 ? `52${n}` : n;
}

function SoporteFlotante({ onCubre, sobreMenu }: { onCubre: (abierto: boolean) => void; sobreMenu: boolean }) {
  const [open, setOpen] = useState(false);
  const [tel, setTel] = useState("");
  const [conCheckIn, setConCheckIn] = useState(false);
  const cerrar = () => { setOpen(false); onCubre(false); };
  useEffect(() => {
    let vivo = true;
    void apiFetch("/api/app-repartidor/me").then((me) => {
      if (vivo) setTel(callCenterPhoneFromMe(me) || "");
    }).catch(() => {});
    void apiFetch("/api/app-repartidor/jornada").then((jornada) => {
      const estado = jornada && typeof jornada === "object" ? String((jornada as { estado?: string }).estado || "") : "";
      if (vivo) setConCheckIn(estado === "esperando_call_center" || estado === "validada" || estado === "cerrada");
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  return (
    <>
      {open ? null : (
        <button type="button" className={cn("fixed right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground", sobreMenu ? "bottom-24" : "bottom-6")} aria-label="Soporte" onClick={() => { setOpen(true); onCubre(true); }}>
          <Headphones size={22} />
        </button>
      )}
      <Drawer open={open} onOpenChange={(v) => { setOpen(v); onCubre(v); }} shouldScaleBackground={false}>
        <DrawerContent className="space-y-4 border-0 bg-card p-5 pb-8 text-foreground">
          <DrawerTitle className="text-lg font-black">Soporte</DrawerTitle>
          {tel ? (
            <>
              <p className="text-center text-2xl font-black">{tel}</p>
              <a href={`tel:${tel.replace(/\s/g, "")}`} className={cn(buttonVariants({ variant: "outline" }), "w-full")}><Phone /> Llamar</a>
              <a href={`https://wa.me/${digitos(tel)}`} target="_blank" rel="noreferrer" className={cn(buttonVariants(), "w-full")}>Escribir</a>
            </>
          ) : <p className="text-base leading-6">Sin número asignado. Pide en Call Center que te asignen uno.</p>}
          {conCheckIn ? (
            <Link to="/support" onClick={cerrar}><Button variant="outline" className="w-full">Abrir opciones de soporte</Button></Link>
          ) : (
            <Button variant="outline" className="w-full" onClick={() => toast("Primero debes hacer check-in para acceder al soporte.")}>Abrir opciones de soporte</Button>
          )}
          <Button variant="outline" className="mt-6 w-full" onClick={cerrar}>Cerrar</Button>
        </DrawerContent>
      </Drawer>
    </>
  );
}

export function MobileLayout({ children, nav = false, soporte = false, dark = false }: { children: ReactNode; nav?: boolean; soporte?: boolean; dark?: boolean }) {
  const [cubreMenu, setCubreMenu] = useState(false);
  const burbuja = soporte;
  return (
    <ocultarChrome.Provider value={setCubreMenu}>
      <main className={cn("mobile-shell", dark && "bg-scanner text-primary-foreground")}>
        <div className={cn("min-h-dvh", nav && !cubreMenu && "pb-24")}>{children}</div>
        {burbuja && <SoporteFlotante onCubre={setCubreMenu} sobreMenu={nav} />}
        {nav && !cubreMenu && <BottomNavigation />}
      </main>
    </ocultarChrome.Provider>
  );
}

export function BrandMark({ inverse = false, className }: { inverse?: boolean; className?: string }) {
  return <img src={inverse ? logoWhite : logo} alt="Miau Miau — Arena aglutinante para gato" width={838} height={626} className={cn("h-auto w-[112px] object-contain", className)} />;
}

const tonoAviso = {
  menta: { fondo: "bg-[oklch(0.95_0.08_160)]", icono: "bg-[oklch(0.90_0.12_160)]", ink: "text-[oklch(0.48_0.14_155)]", punto: "bg-[oklch(0.62_0.16_155)]" },
  azul: { fondo: "bg-[oklch(0.95_0.06_245)]", icono: "bg-[oklch(0.90_0.09_245)]", ink: "text-[oklch(0.45_0.14_250)]", punto: "bg-[oklch(0.58_0.16_250)]" },
  crema: { fondo: "bg-[oklch(0.96_0.09_92)]", icono: "bg-[oklch(0.91_0.13_88)]", ink: "text-[oklch(0.55_0.16_70)]", punto: "bg-[oklch(0.72_0.16_70)]" },
  rosa: { fondo: "bg-[oklch(0.95_0.06_15)]", icono: "bg-[oklch(0.90_0.09_15)]", ink: "text-[oklch(0.52_0.18_20)]", punto: "bg-[oklch(0.62_0.18_20)]" },
} as const;

type AvisoCampana = {
  id: number;
  tipo?: string;
  titulo?: string;
  mensaje: string;
  leido?: boolean;
  created_at?: string | null;
  pedido?: { id: number; numero_pedido?: string | null; cliente?: { nombre_completo?: string | null } | null } | null;
};

function vistaDeAviso(tipo?: string) {
  if (tipo === "LIBERACION") return { Icon: Unlock, accion: "Ver entrega", ...tonoAviso.menta };
  if (tipo === "CONTACTO_CLIENTE") return { Icon: Phone, accion: "Ver detalle", ...tonoAviso.azul };
  if (tipo === "INSTRUCCION_ACTUALIZADA") return { Icon: StickyNote, accion: "Ver nota", ...tonoAviso.crema };
  if (tipo === "INCIDENCIA") return { Icon: AlertTriangle, accion: "Ver detalle", ...tonoAviso.rosa };
  return { Icon: Bell, accion: "Ver detalle", ...tonoAviso.crema };
}

function pieDeAviso(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hace = formatDistanceToNow(d, { addSuffix: true, locale: es });
  return `${hace.charAt(0).toUpperCase()}${hace.slice(1)} · ${format(d, "h:mm a")}`;
}

function cabezaDePedido(pedido: AvisoCampana["pedido"]) {
  const numero = pedido?.numero_pedido;
  if (!numero) return "";
  const nombre = pedido.cliente?.nombre_completo?.trim();
  return nombre ? `Pedido #${numero} · ${nombre}` : `Pedido #${numero}`;
}

function Campana() {
  const cubre = useContext(ocultarChrome);
  const [open, setOpen] = useState(false);
  const [avisos, setAvisos] = useState<AvisoCampana[]>([]);
  const cargar = () => {
    void apiFetch("/api/app-repartidor/avisos").then((rows) => {
      setAvisos(Array.isArray(rows) ? rows.filter((row) => row && typeof row.mensaje === "string") : []);
    }).catch(() => {});
  };
  useEffect(() => { cargar(); }, []);
  useLiveRouteEvents((event) => {
    if (event.type === "ruta.actualizada" || event.type === "solicitud.atendida" || event.type === "soporte.mensaje" || event.type === "jornada.actualizada") cargar();
  });
  return (
    <>
      <button type="button" className="absolute right-5 top-7 text-primary" aria-label={avisos.length ? `Avisos, ${avisos.length}` : "Avisos"} onClick={() => { setOpen(true); cubre(true); cargar(); }}>
        <Bell size={21} />
        {avisos.length > 0 ? <span className="absolute -right-2 -top-2 text-xs font-bold">{avisos.length}</span> : null}
      </button>
      <p className="absolute right-5 top-[3.15rem] text-[10px] font-semibold tabular-nums text-muted-foreground">v{VERSION_APP}</p>
      <Drawer open={open} onOpenChange={(v) => { setOpen(v); cubre(v); }} shouldScaleBackground={false}>
        <DrawerContent className="max-h-[78dvh] overflow-hidden rounded-t-[32px] border-0 bg-card pb-8 text-left text-foreground">
          <div className="flex items-start justify-between gap-3 px-5 pt-2">
            <DrawerTitle className="max-w-[11rem] text-[22px] font-black leading-[1.05]">Avisos del Sistema</DrawerTitle>
            {avisos.length ? (
              <p className="grid size-12 shrink-0 place-content-center rounded-full bg-orange-soft text-center text-[11px] font-bold leading-tight text-primary">
                {avisos.length}
                <span className="font-semibold">nuevos</span>
              </p>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pt-4" data-vaul-no-drag="">
            {avisos.length === 0 ? <p className="text-base leading-6">No hay avisos de Call Center.</p> : avisos.map((aviso) => {
              const vista = vistaDeAviso(aviso.tipo);
              const Icon = vista.Icon;
              const pie = pieDeAviso(aviso.created_at);
              const cabeza = cabezaDePedido(aviso.pedido);
              const pedidoId = aviso.pedido?.id != null ? String(aviso.pedido.id) : "";
              return (
                <div key={aviso.id} className={cn("relative rounded-[22px] p-4", vista.fondo)}>
                  <span className={cn("absolute right-4 top-4 size-2.5 rounded-full", vista.punto)} aria-hidden />
                  <div className="flex gap-3">
                    <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl", vista.icono, vista.ink)}>
                      <Icon size={20} aria-hidden />
                    </span>
                    <div className="min-w-0 pr-4">
                      {cabeza ? <p className={cn("text-[11px] font-extrabold leading-tight", vista.ink)}>{cabeza}</p> : null}
                      <p className="mt-0.5 text-[15px] font-extrabold leading-tight">{aviso.titulo}</p>
                      <p className="mt-1 text-sm leading-5 text-foreground/75">{aviso.mensaje}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 text-xs font-bold">
                    {pie ? <p className="flex min-w-0 items-center gap-1 text-muted-foreground"><Clock3 size={13} />{pie}</p> : <span />}
                    {pedidoId ? (
                      <Link to="/orders/$id" params={{ id: pedidoId }} className={cn("inline-flex items-center", vista.ink)} onClick={() => { setOpen(false); cubre(false); }}>
                        {vista.accion} <ChevronRight size={14} />
                      </Link>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="px-5 pt-3">
            <Button variant="outline" className="w-full rounded-full" onClick={() => { setOpen(false); cubre(false); }}>Cerrar</Button>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

export function TopHeader({ title, back, greeting, nombre }: { title?: string; back?: string; greeting?: boolean; nombre?: string }) {
  return (
    <header className={cn("sticky top-0 z-20 px-5", greeting ? "border-b-2 border-primary bg-card pb-6 pt-7 text-foreground" : "flex h-16 items-center justify-center bg-primary text-primary-foreground")}>
      {back && <Link to={back} className={cn("absolute left-4 z-10 grid size-8 place-items-center", greeting ? "top-7" : "top-1/2 -translate-y-1/2")} aria-label="Volver"><ChevronLeft size={22} /></Link>}
      {greeting ? <><div className="flex min-w-0 items-center gap-1 truncate text-xl font-extrabold text-foreground">Hola{nombre ? `, ${nombre}` : ""} <Hand className="shrink-0 text-primary" size={17}/></div><p className="mt-0.5 text-xs font-medium text-primary">Que tengas un gran día</p><Campana /></> : <h1 className={cn("text-[17px] font-extrabold", back && "max-w-[70%] truncate text-center")}>{title}</h1>}
    </header>
  );
}

export function BottomNavigation() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const items = [
    { to: "/orders", label: "Actividades", icon: RouteIcon },
    { to: "/checkout", label: "Caja", icon: Wallet },
    { to: "/support", label: "Soporte", icon: Headphones },
    { to: "/profile", label: "Perfil", icon: UserRound },
  ] as const;
  return (
    <nav className="bottom-nav" aria-label="Secciones">
      {items.map(({ to, label, icon: Icon }) => {
        const active = path.startsWith(to);
        return (
          <Link key={to} to={to} aria-current={active ? "page" : undefined} aria-label={label} className={cn("nav-item", active && "nav-item-active")}>
            <span className="nav-icon">
              <Icon size={18} strokeWidth={active ? 2.3 : 1.8} />
            </span>
            <span className="nav-label">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function StatusBadge({ children, green = false }: { children: ReactNode; green?: boolean }) {
  return <span className={cn("rounded-full px-3 py-1 text-[10px] font-extrabold", green ? "bg-success-soft text-success" : "bg-orange-soft text-primary")}>{children}</span>;
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-lg font-extrabold text-foreground">{children}</h2>;
}

const statTones = {
  orange: { soft: "bg-orange-soft", ink: "text-primary" },
  blue: { soft: "bg-stat-blue-soft", ink: "text-stat-blue" },
  green: { soft: "bg-stat-green-soft", ink: "text-stat-green" },
  purple: { soft: "bg-stat-purple-soft", ink: "text-stat-purple" },
} as const;

export function StatCard({ icon: Icon, value, label, tone }: { icon: LucideIcon; value: string; label: string; tone: keyof typeof statTones }) {
  const colors = statTones[tone];
  return (
    <div className="relative flex h-full pb-2">
      <span aria-hidden className={cn("absolute inset-x-2 bottom-0 top-3 rounded-[20px]", colors.soft)} />
      <div className="soft-card relative flex h-full w-full flex-col px-3.5 pb-3.5 pt-3.5">
        <span className={cn("grid h-8 w-8 place-items-center rounded-lg", colors.soft, colors.ink)}>
          <Icon size={16} aria-hidden />
        </span>
        <p className={cn("mt-3 text-2xl font-extrabold tabular-nums leading-none", colors.ink)}>{value}</p>
        <p className="mt-1.5 text-xs font-semibold leading-snug text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}