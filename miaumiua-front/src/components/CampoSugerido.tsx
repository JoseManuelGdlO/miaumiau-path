import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { mapsService, type SugerenciaDireccion } from "@/services/mapsService";

type Props = {
  id: string;
  value: string;
  placeholder?: string;
  tipo: "calle" | "colonia" | "direccion";
  ciudad?: string;
  estado?: string;
  className?: string;
  onChange: (value: string) => void;
  onElegir: (sugerencia: SugerenciaDireccion) => void;
};

export function CampoSugerido({
  id,
  value,
  placeholder,
  tipo,
  ciudad,
  estado,
  className,
  onChange,
  onElegir,
}: Props) {
  const [abierto, setAbierto] = useState(false);
  const [enfocado, setEnfocado] = useState(false);
  const [opciones, setOpciones] = useState<SugerenciaDireccion[]>([]);
  const caja = useRef<HTMLDivElement | null>(null);
  const elegido = useRef("");

  useEffect(() => {
    const q = value.trim();
    if (!enfocado || q.length < 4 || q === elegido.current) {
      setOpciones([]);
      setAbierto(false);
      return;
    }
    const t = window.setTimeout(() => {
      void mapsService.sugerirDireccion(q, tipo, ciudad, estado).then((rows) => {
        setOpciones(rows);
        setAbierto(rows.length > 0);
      }).catch(() => setOpciones([]));
    }, 350);
    return () => window.clearTimeout(t);
  }, [value, tipo, ciudad, estado, enfocado]);

  useEffect(() => {
    const cerrar = (e: MouseEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", cerrar);
    return () => document.removeEventListener("mousedown", cerrar);
  }, []);

  return (
    <div ref={caja} className="relative">
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
        onChange={(e) => {
          elegido.current = "";
          onChange(e.target.value);
        }}
        onFocus={() => setEnfocado(true)}
        onBlur={() => setEnfocado(false)}
      />
      {abierto && opciones.length ? (
        <ul className="absolute z-20 mt-1 max-h-44 w-full overflow-auto rounded-md border bg-background shadow-md">
          {opciones.map((opcion) => (
            <li key={`${opcion.place_id || opcion.texto}-${opcion.formatted_address}`}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  elegido.current = (tipo === "colonia" ? (opcion.colonia || opcion.texto) : (opcion.calle || opcion.texto)).trim();
                  onElegir(opcion);
                  setAbierto(false);
                }}
              >
                <span className="block font-medium">{opcion.texto}</span>
                {opcion.formatted_address && opcion.formatted_address !== opcion.texto ? (
                  <span className="block text-xs text-muted-foreground">{opcion.formatted_address}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
