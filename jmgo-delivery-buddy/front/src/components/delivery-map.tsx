import { useEffect, useRef, useState } from "react";
import { Compass, Map, Navigation } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDriverGps } from "@/lib/driver-gps";
import { destPedido, destRecordado, pedirRutaCalles, recordarDest, rutaDeCalles, selloRuta, splitRuta } from "@/lib/ruta-progreso";
import { enlaceSpoke } from "@/lib/spoke";

const NARANJA = "#FF6300";
const TINTA = "#111111";

type MapsApi = {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
    fitBounds: (b: unknown) => void;
    setCenter: (p: { lat: number; lng: number }) => void;
  };
  Marker: new (opts: Record<string, unknown>) => {
    setMap: (m: unknown) => void;
    setPosition?: (p: { lat: number; lng: number }) => void;
    setIcon?: (i: unknown) => void;
  };
  Polyline: new (opts: Record<string, unknown>) => {
    setMap: (m: unknown) => void;
    setPath?: (p: { lat: number; lng: number }[]) => void;
  };
  LatLngBounds: new () => { extend: (p: { lat: number; lng: number }) => void };
  Size: new (w: number, h: number) => unknown;
  Point: new (x: number, y: number) => unknown;
  Geocoder: new () => {
    geocode: (
      req: { address: string },
      cb: (results: Array<{ geometry: { location: { lat: () => number; lng: () => number } } }> | null, status: string) => void,
    ) => void;
  };
};

type MapsWindow = Window & { google?: { maps: MapsApi } };

let mapsPromise: Promise<void> | null = null;

function loadMaps(key: string) {
  const current = window as MapsWindow;
  if (current.google?.maps) return Promise.resolve();
  if (mapsPromise) return mapsPromise;
  mapsPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      mapsPromise = null;
      reject(new Error("No se pudo cargar el mapa"));
    };
    document.head.appendChild(script);
  });
  return mapsPromise;
}

function pinSvg(maps: MapsApi, fill: string, ring: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="36"><path fill="${fill}" stroke="${ring}" stroke-width="2" d="M14 2c6 0 11 5 11 11 0 8-11 21-11 21S3 21 3 13C3 7 8 2 14 2z"/><circle cx="14" cy="13" r="4" fill="#fff"/></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new maps.Size(28, 36),
    anchor: new maps.Point(14, 36),
  };
}

function yoSvg(maps: MapsApi) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><circle cx="11" cy="11" r="9" fill="${NARANJA}" stroke="#fff" stroke-width="3"/></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new maps.Size(22, 22),
    anchor: new maps.Point(11, 11),
  };
}

export function DeliveryMap({
  lat,
  lng,
  fallbackUrl,
  navigateUrl,
  polyline = [],
  address,
}: {
  lat: number | null;
  lng: number | null;
  fallbackUrl: string;
  navigateUrl?: string | null;
  polyline?: { lat: number; lng: number }[];
  address?: string;
}) {
  const key = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();
  const node = useRef<HTMLDivElement>(null);
  const mapRef = useRef<{ fitBounds: (b: unknown) => void } | null>(null);
  const destMark = useRef<{ setPosition?: (p: { lat: number; lng: number }) => void; setMap: (m: unknown) => void } | null>(null);
  const yoMark = useRef<{ setPosition?: (p: { lat: number; lng: number }) => void; setMap: (m: unknown) => void } | null>(null);
  const hechoLine = useRef<{ setPath?: (p: { lat: number; lng: number }[]) => void; setMap: (m: unknown) => void } | null>(null);
  const faltaLine = useRef<{ setPath?: (p: { lat: number; lng: number }[]) => void; setMap: (m: unknown) => void } | null>(null);
  const fitted = useRef(false);
  const dirStamp = useRef("");
  const dirId = useRef(0);
  const routeFitted = useRef(false);
  const [failed, setFailed] = useState(false);
  const [apagada, setApagada] = useState(false);
  const query = (address || "").trim();
  const [localDest, setLocalDest] = useState<{ lat: number; lng: number } | null>(() => destRecordado(query));
  const [localPath, setLocalPath] = useState<{ lat: number; lng: number }[]>([]);
  const { here, velocidad } = useDriverGps();
  const dest = destPedido(lat, lng, here) || localDest || destRecordado(query);
  const origin = here ? `&origin=${here.lat},${here.lng}` : "";
  const dirUrl = dest
    ? (navigateUrl
      ? `${navigateUrl}${navigateUrl.includes("origin=") ? "" : origin}`
      : `https://www.google.com/maps/dir/?api=1${origin}&destination=${dest.lat},${dest.lng}&travelmode=driving`)
    : (query
      ? `https://www.google.com/maps/dir/?api=1${origin}&destination=${encodeURIComponent(query)}&travelmode=driving`
      : fallbackUrl);
  const verUrl = dest ? `https://www.google.com/maps?q=${dest.lat},${dest.lng}` : fallbackUrl;
  const spokeUrl = enlaceSpoke({
    lat: dest?.lat ?? lat,
    lng: dest?.lng ?? lng,
    address: query,
    ua: typeof navigator === "undefined" ? "" : navigator.userAgent,
  });
  const canEmbed = Boolean(key) && !failed && !apagada && Boolean(dest);
  const ruta = rutaDeCalles(polyline.length > 2 ? polyline : localPath);

  useEffect(() => {
    const base = String(import.meta.env["VITE_API_BASE_URL"] || "").replace(/\/$/, "");
    if (!base) return;
    void fetch(`${base}/api/public/site-settings`)
      .then((res) => res.json())
      .then((json) => setApagada(Boolean(json?.data?.mapsApiApagada)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const api = destPedido(lat, lng, here);
    if (api && query) recordarDest(query, api);
  }, [lat, lng, here?.lat, here?.lng, query]);

  useEffect(() => {
    if (!key || destPedido(lat, lng, here) || destRecordado(query) || !query) return;
    let stop = false;
    void loadMaps(key).then(() => {
      const maps = (window as MapsWindow).google?.maps;
      if (!maps || stop) return;
      new maps.Geocoder().geocode({ address: `${query}, México` }, (results, status) => {
        if (stop || status !== "OK" || !results?.[0]) return;
        const punto = { lat: results[0].geometry.location.lat(), lng: results[0].geometry.location.lng() };
        recordarDest(query, punto);
        setLocalDest(punto);
      });
    }).catch(() => {
      if (!stop) setFailed(true);
    });
    return () => {
      stop = true;
    };
  }, [key, lat, lng, here?.lat, here?.lng, query]);

  useEffect(() => {
    if (!dest || !here) return;
    const deApi = rutaDeCalles(polyline);
    if (deApi.length) {
      setLocalPath(deApi);
      return;
    }
    const stamp = selloRuta(here, dest);
    if (stamp === dirStamp.current) return;
    dirStamp.current = stamp;
    const id = ++dirId.current;
    void pedirRutaCalles(here, dest).then((path) => {
      if (dirId.current === id && path.length > 2) setLocalPath(path);
    }).catch(() => {});
  }, [dest?.lat, dest?.lng, here?.lat, here?.lng, polyline.length]);

  useEffect(() => {
    if (!canEmbed || !node.current || !key || !dest) return;
    let stop = false;
    void loadMaps(key).then(() => {
      if (stop || !node.current) return;
      const maps = (window as MapsWindow).google?.maps;
      if (!maps) {
        setFailed(true);
        return;
      }
      if (!mapRef.current) {
        fitted.current = false;
        mapRef.current = new maps.Map(node.current, {
          center: dest,
          zoom: 15,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: "greedy",
        });
      }
      const map = mapRef.current;
      if (!destMark.current) {
        destMark.current = new maps.Marker({
          map,
          position: dest,
          icon: pinSvg(maps, TINTA, "#fff"),
          title: "Entrega",
          zIndex: 2,
        });
      } else {
        destMark.current.setPosition?.(dest);
      }
      const { hecho, falta } = splitRuta(ruta, here);
      if (!hechoLine.current) {
        hechoLine.current = new maps.Polyline({
          map,
          path: hecho,
          strokeColor: "#C4C4C4",
          strokeWeight: 6,
          strokeOpacity: 1,
        });
      } else {
        hechoLine.current.setPath?.(hecho);
      }
      if (!faltaLine.current) {
        faltaLine.current = new maps.Polyline({
          map,
          path: falta,
          strokeColor: NARANJA,
          strokeWeight: 6,
          strokeOpacity: 1,
        });
      } else {
        faltaLine.current.setPath?.(falta);
      }
      if (here) {
        if (!yoMark.current) {
          yoMark.current = new maps.Marker({
            map,
            position: here,
            icon: yoSvg(maps),
            title: "Tú",
            zIndex: 3,
          });
        } else {
          yoMark.current.setPosition?.(here);
        }
      }
      const debeEncuadrar = !fitted.current || (ruta.length > 2 && !routeFitted.current);
      if (debeEncuadrar) {
        const bounds = new maps.LatLngBounds();
        bounds.extend(dest);
        if (here) bounds.extend(here);
        for (const punto of ruta) bounds.extend(punto);
        map.fitBounds(bounds);
        fitted.current = true;
        if (ruta.length > 2) routeFitted.current = true;
      }
    }).catch(() => {
      if (!stop) setFailed(true);
    });
    return () => {
      stop = true;
    };
  }, [canEmbed, key, dest?.lat, dest?.lng, here?.lat, here?.lng, ruta.length]);

  useEffect(() => {
    if (here) yoMark.current?.setPosition?.(here);
  }, [here?.lat, here?.lng]);

  return (
    <div className="space-y-3">
      {canEmbed ? (
        <div className="relative overflow-hidden rounded-2xl bg-muted">
          <div ref={node} className="h-64 w-full" />
          <p className="pointer-events-none absolute left-3 top-3 bg-background px-3 py-1 text-sm font-bold tabular-nums text-foreground">
            {here == null ? "Buscando GPS" : `${velocidad ?? 0} km/h`}
          </p>
        </div>
      ) : (
        <div className="flex h-64 w-full items-end rounded-2xl bg-muted p-4">
          <p className="text-sm text-foreground">
            {apagada
              ? "El mapa embebido está apagado. Navegar abre la ruta en el teléfono."
              : dest
                ? "Falta la llave de Maps en la app para ver el avance aquí."
                : query
                  ? "Buscando el domicilio en el mapa. Navegar ya usa la dirección del pedido."
                  : "Falta la dirección del pedido."}
          </p>
        </div>
      )}
      <div className="grid gap-2">
        <a href={dirUrl} target="_blank" rel="noreferrer" className="block">
          <Button className="w-full"><Navigation /> Navegar al punto de entrega</Button>
        </a>
        {spokeUrl ? (
          <a href={spokeUrl} target="_blank" rel="noreferrer" className="block">
            <Button variant="outline" className="w-full"><Compass /> Abrir en Spoke</Button>
          </a>
        ) : null}
        <a href={verUrl} target="_blank" rel="noreferrer" className="block">
          <Button variant="outline" className="w-full"><Map /> Ver domicilio</Button>
        </a>
      </div>
    </div>
  );
}
