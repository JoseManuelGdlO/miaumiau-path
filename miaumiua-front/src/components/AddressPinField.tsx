import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cpDeDireccion, mapsService } from "@/services/mapsService";
import { partesDePlace } from "@/lib/direccionPedido";
import { loadMaps, mapsApi, mapsAuthOk, mapsKey, onMapsAuthFailure } from "@/lib/googleMaps";
import type { GeocodePrecision } from "@/services/ordersService";

export type PinPedido = {
  lat: number;
  lng: number;
  place_id?: string | null;
  geocode_precision?: GeocodePrecision | null;
  coordenadas_verificadas?: boolean;
};

const APROX = new Set(["APPROXIMATE", "GEOMETRIC_CENTER"]);
const PRECISO_PIN = new Set(["ROOFTOP", "RANGE_INTERPOLATED"]);

type CiudadPin = {
  id?: number;
  nombre?: string;
  departamento?: string;
  direccion_operaciones?: string | null;
  codigo_postal_operaciones?: string | null;
};

type Props = {
  direccion: string;
  codigoPostal: string;
  onDireccion: (value: string) => void;
  onCodigoPostal: (value: string) => void;
  pin: PinPedido | null;
  onPin: (pin: PinPedido | null) => void;
  onAvisoCp?: () => void;
  onPartes?: (partes: { calle: string; numero: string; colonia: string }) => void;
  onAuto?: () => void;
  ciudad?: CiudadPin | null;
};

function aplicarCp(texto: string, actual: string, onCodigoPostal: (value: string) => void) {
  const cp = cpDeDireccion(texto);
  if (cp && cp !== actual) onCodigoPostal(cp);
}

export function AddressPinField({
  direccion,
  codigoPostal,
  onDireccion,
  onCodigoPostal,
  pin,
  onPin,
  onAvisoCp,
  onPartes,
  onAuto,
  ciudad,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<{ setPosition?: (p: { lat: number; lng: number }) => void } | null>(null);
  const fromPlaceRef = useRef(false);
  const [mapsOk, setMapsOk] = useState(false);
  const [bodega, setBodega] = useState<{ lat: number; lng: number } | null>(null);
  const key = mapsKey();

  useEffect(() => {
    if (!document.getElementById("pac-z")) {
      const style = document.createElement("style");
      style.id = "pac-z";
      style.textContent = ".pac-container{z-index:10000 !important;}";
      document.head.appendChild(style);
    }
    const keepFocus = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(".pac-container")) e.preventDefault();
    };
    document.addEventListener("mousedown", keepFocus, true);
    return () => document.removeEventListener("mousedown", keepFocus, true);
  }, []);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const offAuth = onMapsAuthFailure(() => {
      if (!cancelled) setMapsOk(false);
    });
    loadMaps(key).then(() => {
      if (!cancelled) setMapsOk(mapsAuthOk());
    }).catch(() => {
      if (!cancelled) setMapsOk(false);
    });
    return () => {
      cancelled = true;
      offAuth();
    };
  }, [key]);

  useEffect(() => {
    const direccionBodega = String(ciudad?.direccion_operaciones || "").trim();
    if (!direccionBodega) {
      setBodega(null);
      return;
    }
    let cancelled = false;
    mapsService.geocodeAddress(
      direccionBodega,
      ciudad?.nombre,
      undefined,
      ciudad?.codigo_postal_operaciones || undefined,
      undefined,
      ciudad?.id,
    ).then((res) => {
      if (cancelled) return;
      const lat = Number(res.data?.lat);
      const lng = Number(res.data?.lng);
      setBodega(Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null);
    }).catch(() => {
      if (!cancelled) setBodega(null);
    });
    return () => {
      cancelled = true;
    };
  }, [ciudad?.id, ciudad?.nombre, ciudad?.direccion_operaciones, ciudad?.codigo_postal_operaciones]);

  useEffect(() => {
    if (!mapsOk || !mapsAuthOk() || !inputRef.current) return;
    const maps = mapsApi() as {
      places?: {
        Autocomplete: new (el: HTMLInputElement, opts: Record<string, unknown>) => {
          addListener: (ev: string, cb: () => void) => void;
          getPlace: () => {
            place_id?: string;
            formatted_address?: string;
            geometry?: { location?: { lat: () => number; lng: () => number }; location_type?: string };
            address_components?: Array<{ types: string[]; long_name: string }>;
          };
        };
      };
      LatLngBounds: new (sw: { lat: number; lng: number }, ne: { lat: number; lng: number }) => unknown;
    } | null;
    if (!maps?.places?.Autocomplete) return;
    const opts: Record<string, unknown> = {
      componentRestrictions: { country: "mx" },
      fields: ["place_id", "formatted_address", "geometry", "address_components"],
    };
    if (bodega) {
      opts.bounds = new maps.LatLngBounds(
        { lat: bodega.lat - 0.25, lng: bodega.lng - 0.25 },
        { lat: bodega.lat + 0.25, lng: bodega.lng + 0.25 },
      );
    }
    const ac = new maps.places.Autocomplete(inputRef.current as HTMLInputElement, opts);
    ac.addListener("place_changed", () => {
      const place = ac.getPlace();
      const loc = place.geometry?.location;
      if (!loc) return;
      const texto = place.formatted_address || direccion;
      fromPlaceRef.current = true;
      onDireccion(texto);
      const cp = place.address_components?.find((c) => c.types.includes("postal_code"))?.long_name
        || cpDeDireccion(texto);
      if (cp) onCodigoPostal(cp.replace(/\D/g, "").slice(0, 5));
      onPartes?.(partesDePlace(place.address_components));
      onAuto?.();
      const precision = (place.geometry?.location_type as GeocodePrecision | undefined) || "ROOFTOP";
      onPin({
        lat: loc.lat(),
        lng: loc.lng(),
        place_id: place.place_id || null,
        geocode_precision: precision,
        coordenadas_verificadas: true,
      });
    });
  }, [mapsOk, bodega?.lat, bodega?.lng]);

  useEffect(() => {
    if (!mapsOk || !mapsAuthOk() || !mapRef.current || !pin) return;
    const maps = mapsApi() as {
      Map: new (el: HTMLElement, opts: Record<string, unknown>) => { setCenter: (p: { lat: number; lng: number }) => void };
      Marker: new (opts: Record<string, unknown>) => {
        setPosition?: (p: { lat: number; lng: number }) => void;
        addListener?: (ev: string, cb: () => void) => void;
        getPosition?: () => { lat: () => number; lng: () => number };
      };
    } | null;
    if (!maps) return;
    const map = new maps.Map(mapRef.current, {
      center: { lat: pin.lat, lng: pin.lng },
      zoom: 17,
      disableDefaultUI: true,
      zoomControl: true,
    });
    const marker = new maps.Marker({
      map,
      position: { lat: pin.lat, lng: pin.lng },
      draggable: true,
    });
    markerRef.current = marker;
    marker.addListener?.("dragend", () => {
      const pos = marker.getPosition?.();
      if (!pos) return;
      onPin({
        lat: pos.lat(),
        lng: pos.lng(),
        place_id: pin.place_id,
        geocode_precision: "ROOFTOP",
        coordenadas_verificadas: true,
      });
    });
  }, [mapsOk, pin?.lat, pin?.lng]);

  const avisoAprox = Boolean(pin && APROX.has(String(pin.geocode_precision || "")) && !pin.coordenadas_verificadas);

  const common = {
    id: "direccion_entrega",
    value: direccion,
    placeholder: "Av. Principal 201, Colonia, Ciudad",
    onChange: (e: { target: { value: string } }) => {
      const value = e.target.value;
      onDireccion(value);
      aplicarCp(value, codigoPostal, onCodigoPostal);
      if (fromPlaceRef.current) {
        fromPlaceRef.current = false;
        return;
      }
      onPin(null);
    },
    onBlur: () => {
      const faltaCp = direccion.trim().length >= 10 && codigoPostal.replace(/\D/g, "").length !== 5 && !cpDeDireccion(direccion);
      const geocoder = mapsApi()?.Geocoder;
      if (!geocoder || direccion.trim().length < 8) {
        if (faltaCp) onAvisoCp?.();
        return;
      }
      new geocoder().geocode({ address: direccion }, (results, status) => {
        const hit = status === "OK" ? results?.[0] : null;
        const cp = hit?.address_components?.find((c) => c.types.includes("postal_code"))?.long_name || "";
        if (cp) onCodigoPostal(cp.replace(/\D/g, "").slice(0, 5));
        else if (faltaCp) onAvisoCp?.();
        const partes = hit ? partesDePlace(hit.address_components) : null;
        if (!partes || (!partes.calle && !partes.colonia && !partes.numero)) return;
        onPartes?.(partes);
        onAuto?.();
        const loc = hit?.geometry?.location;
        if (loc && PRECISO_PIN.has(String(hit?.geometry?.location_type || ""))) {
          onPin({
            lat: loc.lat(),
            lng: loc.lng(),
            place_id: hit?.place_id || null,
            geocode_precision: (hit?.geometry?.location_type as PinPedido["geocode_precision"]) || "ROOFTOP",
            coordenadas_verificadas: false,
          });
        }
      });
    },
    onPaste: (e: React.ClipboardEvent) => {
      const texto = `${e.clipboardData.getData("text") || ""}`;
      window.setTimeout(() => {
        aplicarCp(texto || direccion, codigoPostal, onCodigoPostal);
        if ((texto || direccion).trim().length >= 10 && !cpDeDireccion(texto || direccion) && codigoPostal.replace(/\D/g, "").length !== 5) {
          onAvisoCp?.();
        }
      }, 0);
    },
  };

  return (
    <div className="space-y-2">
      <Input ref={inputRef} {...common} />
      {avisoAprox ? (
        <p className="text-sm text-amber-700">Ajusta el pin; si no, no entra al ruteo.</p>
      ) : null}
      {mapsOk && pin ? <div ref={mapRef} className="h-44 w-full overflow-hidden rounded-md border" /> : null}
    </div>
  );
}
