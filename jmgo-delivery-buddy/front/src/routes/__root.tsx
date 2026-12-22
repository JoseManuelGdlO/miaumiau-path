import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  redirect,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { AppStateProvider } from "@/context/app-state";
import { LiveRouteProvider, useLiveRouteEvents } from "@/context/live-route";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { apiFetch, getToken } from "../lib/api";
import { cargarConfiguracion } from "../lib/configuracion";
import { pedirPermisoAvisos, mostrarAvisoPush, onTapAvisoPush, registrarPushNativo } from "../lib/aviso-push";
import { avisoPushReaction, siguienteAvisoPush } from "../lib/live-route";
import { useDriverGps } from "../lib/driver-gps";
import { ENTRADA_KEY, entradaRepartidor } from "../lib/entrada.mjs";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, interactive-widget=resizes-content" },
      { title: "Miau Miau Repartidores" },
      { name: "description", content: "Aplicación móvil para repartidores Miau Miau." },
      { name: "author", content: "Miau Miau" },
      { property: "og:title", content: "Miau Miau Repartidores" },
      { property: "og:description", content: "Aplicación móvil para repartidores Miau Miau." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;600;700;800;900&display=swap" },
    ],
  }),
  beforeLoad: async ({ location }) => {
    if (typeof window === "undefined") return;
    await cargarConfiguracion();
    const token = Boolean(getToken());
    const visto = sessionStorage.getItem(ENTRADA_KEY) === "1";
    const destino = entradaRepartidor({ token, visto, path: location.pathname });
    // shortcut: si el proceso sigue vivo, no regresa a la bienvenida; al cerrar la app, sí.
    if (token && (location.pathname === "/" || destino === "/")) sessionStorage.setItem(ENTRADA_KEY, "1");
    if (destino) throw redirect({ href: destino });
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent as never,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function AvisoCallCenter() {
  const vistosIds = useRef(new Set<number>());
  const vistosPedidos = useRef(new Set<number>());
  const seeded = useRef(false);

  const seed = async () => {
    try {
      const rows = await apiFetch("/api/app-repartidor/avisos");
      const avisos = Array.isArray(rows) ? rows : [];
      for (const row of avisos) {
        if (row && typeof row === "object" && "id" in row && row.id != null) vistosIds.current.add(Number(row.id));
        const pedidoId = row && typeof row === "object" && "pedido" in row ? (row.pedido as { id?: number } | null)?.id : undefined;
        if (pedidoId != null) vistosPedidos.current.add(Number(pedidoId));
      }
    } catch {
      // sin avisos previos, el primer evento decide
    }
    seeded.current = true;
  };

  const router = useRouter();
  useEffect(() => {
    onTapAvisoPush((pedidoId) => {
      if (pedidoId) void router.navigate({ to: "/orders/$id", params: { id: String(pedidoId) } });
      else void router.navigate({ to: "/orders" });
    });
    void pedirPermisoAvisos();
    void registrarPushNativo();
    void seed();
  }, [router]);

  useLiveRouteEvents((event) => {
    if (avisoPushReaction(event.type) !== "notify") return;
    void (async () => {
      if (!seeded.current) await seed();
      let avisos: unknown[] = [];
      try {
        const rows = await apiFetch("/api/app-repartidor/avisos");
        avisos = Array.isArray(rows) ? rows : [];
      } catch {
        avisos = [];
      }
      const push = siguienteAvisoPush(event, avisos, vistosIds.current, vistosPedidos.current);
      if (!push) return;
      if ("id" in push && push.id != null) vistosIds.current.add(Number(push.id));
      if (push.pedidoId != null) vistosPedidos.current.add(Number(push.pedidoId));
      await mostrarAvisoPush(push.titulo, push.mensaje);
    })();
  });
  return null;
}

function GpsReporter() {
  useDriverGps();
  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}><AppStateProvider><LiveRouteProvider>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <AvisoCallCenter />
      <GpsReporter />
      <Outlet />
      <Toaster position="top-center" richColors />
    </LiveRouteProvider></AppStateProvider></QueryClientProvider>
  );
}
