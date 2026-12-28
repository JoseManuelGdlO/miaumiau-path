import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CampoSugerido } from "@/components/CampoSugerido";
import type { DireccionPartes } from "@/lib/direccionPedido";
import type { SugerenciaDireccion } from "@/services/mapsService";
import type { PinPedido } from "@/components/AddressPinField";

type Props = {
  partes: DireccionPartes;
  onChange: (partes: DireccionPartes) => void;
  ciudad?: string;
  estado?: string;
  onCodigoPostal?: (value: string) => void;
  onPin?: (pin: PinPedido | null) => void;
  resaltarNumero?: boolean;
  onNumeroEditado?: () => void;
};

const PRECISO = new Set(["ROOFTOP", "RANGE_INTERPOLATED"]);

function pinDeSugerencia(sugerencia: SugerenciaDireccion): PinPedido | null {
  if (sugerencia.lat == null || sugerencia.lng == null) return null;
  if (!PRECISO.has(String(sugerencia.geocode_precision || ""))) return null;
  return {
    lat: sugerencia.lat,
    lng: sugerencia.lng,
    place_id: sugerencia.place_id || null,
    geocode_precision: (sugerencia.geocode_precision as PinPedido["geocode_precision"]) || "ROOFTOP",
    coordenadas_verificadas: false,
  };
}

export function CamposDireccion({ partes, onChange, ciudad, estado, onCodigoPostal, onPin, resaltarNumero, onNumeroEditado }: Props) {
  const [numeroAmarillo, setNumeroAmarillo] = useState(false);
  const set = (campo: keyof DireccionPartes, valor: string) => onChange({ ...partes, [campo]: valor });
  const amarillo = numeroAmarillo || Boolean(resaltarNumero);

  const aplicar = (sugerencia: SugerenciaDireccion, campo: "calle" | "colonia") => {
    onChange({
      ...partes,
      calle: sugerencia.calle || (campo === "calle" ? sugerencia.texto : partes.calle),
      colonia: sugerencia.colonia || (campo === "colonia" ? sugerencia.texto : partes.colonia),
      numero: sugerencia.numero || partes.numero,
    });
    setNumeroAmarillo(true);
    const cp = String(sugerencia.codigo_postal || "").replace(/\D/g, "").slice(0, 5);
    if (cp.length === 5) onCodigoPostal?.(cp);
    const pin = pinDeSugerencia(sugerencia);
    if (pin) onPin?.(pin);
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-[1fr_5.5rem] gap-3">
        <div className="space-y-2">
          <Label htmlFor="direccion_calle">Calle *</Label>
          <CampoSugerido
            id="direccion_calle"
            value={partes.calle}
            placeholder="Flor de Azahar"
            tipo="calle"
            ciudad={ciudad}
            estado={estado}
            onChange={(valor) => set("calle", valor)}
            onElegir={(sugerencia) => aplicar(sugerencia, "calle")}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="direccion_numero">Número *</Label>
          <Input
            id="direccion_numero"
            value={partes.numero}
            onChange={(e) => {
              setNumeroAmarillo(false);
              onNumeroEditado?.();
              set("numero", e.target.value);
            }}
            placeholder="122"
            className={amarillo ? "border-yellow-400 bg-yellow-300 font-semibold text-yellow-950" : undefined}
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="direccion_colonia">Colonia o fraccionamiento *</Label>
        <CampoSugerido
          id="direccion_colonia"
          value={partes.colonia}
          placeholder="Bugambilias III"
          tipo="colonia"
          ciudad={ciudad}
          estado={estado}
          onChange={(valor) => set("colonia", valor)}
          onElegir={(sugerencia) => aplicar(sugerencia, "colonia")}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="direccion_referencias">Otras referencias</Label>
        <Textarea
          id="direccion_referencias"
          value={partes.referencias}
          onChange={(e) => set("referencias", e.target.value)}
          placeholder="Portón blanco, entre calles, color de casa"
          rows={2}
        />
      </div>
    </div>
  );
}
