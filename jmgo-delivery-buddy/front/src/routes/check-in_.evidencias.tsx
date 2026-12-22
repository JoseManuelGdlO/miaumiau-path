import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { MobileLayout, TopHeader } from "@/components/app-ui";
import { EvidenciaFoto, type EvidenciaServidor } from "@/components/evidencia-foto";
import { apiFetch } from "@/lib/api";
import { evidenciasOcultas } from "@/lib/configuracion";

export const Route = createFileRoute("/check-in_/evidencias")({
  head: () => ({
    meta: [
      { title: "Evidencias — Miau Miau" },
      { name: "description", content: "Foto del odómetro al inicio de la jornada." },
    ],
  }),
  beforeLoad: () => {
    if (typeof window !== "undefined" && evidenciasOcultas()) throw redirect({ to: "/check-in" });
  },
  component: Evidencias,
});

function Evidencias() {
  const [odometro, setOdometro] = useState<EvidenciaServidor | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    void apiFetch("/api/app-repartidor/jornada")
      .then((data) => {
        const evidencias = (data as { evidencias?: { odometro?: EvidenciaServidor | null } }).evidencias;
        setOdometro(evidencias?.odometro ?? null);
      })
      .catch(() => {})
      .finally(() => setCargando(false));
  }, []);

  return (
    <MobileLayout soporte>
      <TopHeader title="Evidencias" back="/check-in" />
      <div className="space-y-4 px-5 py-5 pb-8">
        <EvidenciaFoto
          tipo="odometro"
          titulo="Odómetro al inicio de la jornada"
          texto="Al empezar la jornada, fotografía el odómetro de la camioneta. El kilometraje tiene que leerse."
          servidor={odometro}
          cargando={cargando}
        />
      </div>
    </MobileLayout>
  );
}
