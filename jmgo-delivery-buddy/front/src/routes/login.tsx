import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, LockKeyhole, PawPrint, UserRound } from "lucide-react";
import { useEffect, useState, type FocusEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BrandMark, MobileLayout } from "@/components/app-ui";
import { apiFetch, getToken, login } from "@/lib/api";
import { ENTRADA_KEY } from "@/lib/entrada.mjs";
import { routeAfterLogin } from "@/lib/live-route";
import { registrarPushNativo } from "@/lib/aviso-push";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Iniciar sesión — Miau Miau" },
      { name: "description", content: "Acceso simulado para repartidores Miau Miau." },
      { property: "og:title", content: "Iniciar sesión — Miau Miau" },
      { property: "og:description", content: "Acceso simulado para repartidores Miau Miau." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const [usuario, setUsuario] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [verContrasena, setVerContrasena] = useState(false);
  const yaTeniaSesion = useState(() => Boolean(getToken()))[0];
  useEffect(() => {
    if (yaTeniaSesion) navigate({ to: "/" });
  }, [navigate, yaTeniaSesion]);

  const showField = (event: FocusEvent<HTMLInputElement>) => {
    const field = event.currentTarget;
    window.setTimeout(() => field.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
  };

  return (
    <MobileLayout>
      <div className="relative flex min-h-dvh flex-col overflow-y-auto bg-card px-7 pb-16 pt-12">
        <PawPrint
          className="absolute left-5 top-44 -rotate-12 text-primary opacity-[.07]"
          size={58}
        />
        <BrandMark className="mx-auto block w-[180px]" />
        <div className="relative z-10 mt-[15px] text-center">
          <h1 className="text-2xl font-black">Bienvenido de nuevo</h1>
          <p className="mt-1 text-sm text-muted-foreground">Inicia sesión para continuar</p>
        </div>
        <form
          className="relative z-10 mt-8 space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (submitting) return;
            setSubmitting(true);
            try {
              await login(usuario, contrasena);
              void registrarPushNativo();
              sessionStorage.setItem(ENTRADA_KEY, "1");
              const jornada = (await apiFetch("/api/app-repartidor/jornada")) as {
                estado?: string;
              } | null;
              navigate({ to: routeAfterLogin(jornada?.estado) });
            } catch (error) {
              toast.error(
                error instanceof Error ? error.message : "No se pudo completar la solicitud",
              );
            } finally {
              setSubmitting(false);
            }
          }}
        >
          <label className="block text-xs font-bold text-muted-foreground">
            Usuario
            <div className="mt-1 flex h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4">
              <UserRound size={18} />
              <input
                className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none"
                value={usuario}
                autoComplete="username"
                onFocus={showField}
                onChange={(event) => setUsuario(event.target.value)}
              />
            </div>
          </label>
          <label className="block text-xs font-bold text-muted-foreground">
            Contraseña
            <div className="mt-1 flex h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4">
              <LockKeyhole size={18} />
              <input
                type={verContrasena ? "text" : "password"}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                value={contrasena}
                autoComplete="current-password"
                onFocus={showField}
                onChange={(event) => setContrasena(event.target.value)}
              />
              <button
                type="button"
                className="grid size-8 place-items-center text-muted-foreground"
                aria-label={verContrasena ? "Ocultar contraseña" : "Mostrar contraseña"}
                onClick={() => setVerContrasena((visible) => !visible)}
              >
                {verContrasena ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" defaultChecked className="accent-primary" /> Recordar mi sesión
          </label>
          <Button className="w-full" type="submit" disabled={submitting}>
            Entrar
          </Button>
        </form>
        <a className="relative z-10 mt-4 text-center text-xs font-bold text-primary">
          ¿Olvidaste tu contraseña?
        </a>
      </div>
    </MobileLayout>
  );
}
