import { createFileRoute } from "@tanstack/react-router";
import { Award, Check, Flame, Lock, Star, Trophy, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MobileLayout, TopHeader } from "@/components/app-ui";
import { apiFetch } from "@/lib/api";
import { asRecord, errorMessage, textValue } from "@/lib/pedido";

export const Route = createFileRoute("/profile/achievements")({
  head: () => ({ meta: [{ title: "Mis logros — Miau Miau" }, { name: "description", content: "Logros desbloqueados del repartidor." }, { property: "og:title", content: "Mis logros — Miau Miau" }, { property: "og:description", content: "Logros desbloqueados del repartidor." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: ProfileAchievements,
});

const LOGROS = [
  { codigo: "primera_entrega", title: "Primera entrega", detail: "Completa tu primera entrega.", Icon: Trophy },
  { codigo: "ruta_rapida", title: "Ruta rápida", detail: "Completa 5 entregas en un día.", Icon: Zap },
  { codigo: "cien_puntos", title: "100 puntos", detail: "Alcanza tus primeros 100 puntos.", Icon: Star },
  { codigo: "racha_cinco_dias", title: "Racha de entregas", detail: "Completa entregas durante 5 días consecutivos.", Icon: Flame },
  { codigo: "heroe_cien_entregas", title: "Héroe Miau Miau", detail: "Completa 100 entregas.", Icon: Award },
] as const;

function hasUnlockDate(value: unknown) {
  if (value == null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  return false;
}

function asLogros(data: unknown) {
  const rows = Array.isArray(data) ? data : [];
  const byCode = new Map<string, unknown>();
  for (const row of rows) {
    const rec = asRecord(row);
    const codigo = textValue(rec, "codigo");
    if (!codigo) continue;
    byCode.set(codigo, rec?.["desbloqueado_en"] ?? null);
  }
  return byCode;
}

function ProfileAchievements() {
  const [unlocked, setUnlocked] = useState<Map<string, unknown>>(new Map());

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await apiFetch("/api/app-repartidor/logros");
        if (cancelled) return;
        setUnlocked(asLogros(data));
      } catch (error) {
        if (cancelled) return;
        toast.error(errorMessage(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <MobileLayout nav>
      <TopHeader title="Mis logros" back="/profile" />
      <div className="px-5 pb-4 pt-4">
        <div className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
          {LOGROS.map(({ codigo, title, detail, Icon }) => {
            const open = hasUnlockDate(unlocked.get(codigo));
            return (
              <div key={codigo} className="grid grid-cols-[28px_1fr_auto] items-center px-4 py-4 text-sm">
                <Icon size={18} className="text-primary" />
                <div className="min-w-0 pr-3">
                  <p className="font-semibold">{title}</p>
                  <p className="text-[11px] font-bold text-muted-foreground">{detail}</p>
                </div>
                {open ? <Check size={17} className="text-success" /> : <Lock size={17} className="text-muted-foreground" />}
              </div>
            );
          })}
        </div>
      </div>
    </MobileLayout>
  );
}
