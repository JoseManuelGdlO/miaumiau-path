import { useEffect, useRef, useState } from "react";

const ROSA = "#E83E8C";
const NARANJA = "#FF6300";
const geoMemo = new Map<string, Punto | null>();

type Punto = { lat: number; lng: number };
type Parada = {
  lat?: number | null;
  lng?: number | null;
  orden_entrega?: number | null;
  numero_pedido?: string | null;
  direccion?: string | null;
};
type Stop = { parada: Parada; punto: Punto; orden: number };
type Overlay = { setMap: (m: unknown) => void };
type LineHandle = Overlay & { setPath?: (p: Punto[]) => void };

type MapsApi = {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
    fitBounds: (b: unknown) => void;
  };
  Marker: new (opts: Record<string, unknown>) => Overlay;
  Polyline: new (opts: Record<string, unknown>) => LineHandle;
  LatLngBounds: new () => { extend: (p: Punto) => void };
  Size: new (w: number, h: number) => unknown;
  Point: new (x: number, y: number) => unknown;
  DirectionsService?: new () => {
    route: (req: Record<string, unknown>, cb: (res: unknown, status: string) => void) => void;
  };
  DirectionsRenderer?: new (opts: Record<string, unknown>) => {
    setMap: (m: unknown) => void;
    setDirections: (d: unknown) => void;
  };
  TravelMode?: { DRIVING: string };
};

type MapsWindow = Window & { google?: { maps: MapsApi }; __MAPS_KEY__?: string };

let mapsPromise: Promise<void> | null = null;

function mapsKey() {
  const runtime = String((window as MapsWindow).__MAPS_KEY__ || "").trim();
  const baked = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();
  return runtime || baked;
}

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

function pin(maps: MapsApi, fill: string, label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><circle cx="14" cy="14" r="12" fill="${fill}" stroke="#111111" stroke-width="2"/><text x="14" y="18" text-anchor="middle" font-size="11" font-family="sans-serif" font-weight="700" fill="#FFFFFF">${label}</text></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new maps.Size(28, 28),
    anchor: new maps.Point(14, 14),
  };
}

function puntoDe(parada: { lat?: number | null; lng?: number | null }): Punto | null {
  const lat = Number(parada.lat);
  const lng = Number(parada.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  return { lat, lng };
}

async function geocodeDireccion(key: string, query: string, ciudad?: string | null): Promise<Punto | null> {
  const address = `${query}${ciudad ? `, ${ciudad}` : ""}, México`;
  if (geoMemo.has(address)) return geoMemo.get(address) || null;
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${encodeURIComponent(key)}&region=mx`;
  const response = await fetch(url);
  const data = (await response.json()) as {
    status?: string;
    results?: Array<{ geometry?: { location?: { lat: number; lng: number } } }>;
  };
  const loc = data.status === "OK" ? data.results?.[0]?.geometry?.location : null;
  const punto = loc ? puntoDe({ lat: loc.lat, lng: loc.lng }) : null;
  geoMemo.set(address, punto);
  return punto;
}

function staticMapUrl(key: string, stops: Stop[], path: Punto[]) {
  const params = new URLSearchParams({
    size: "640x360",
    scale: "2",
    maptype: "roadmap",
    language: "es",
    key,
  });
  for (const row of stops) {
    params.append("markers", `color:0xE83E8C|label:${row.orden}|${row.punto.lat},${row.punto.lng}`);
  }
  if (path.length > 1) {
    params.append("path", `color:0xFF6300ff|weight:5|${path.map((punto) => `${punto.lat},${punto.lng}`).join("|")}`);
  }
  return `https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`;
}

function textoMinutosRuta(minutos?: number | null) {
  const m = Math.round(Number(minutos) || 0);
  if (m <= 0) return "";
  if (m >= 60) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`;
  return `${m} min`;
}

export function RutaPreview({
  paradas = [],
  polylineEncoded = null,
  tiempoEstimado = null,
  distanciaEstimada = null,
  ciudad = null,
}: {
  paradas?: Parada[];
  polylineEncoded?: string | null;
  tiempoEstimado?: number | null;
  distanciaEstimada?: number | null;
  ciudad?: string | null;
}) {
  const key = mapsKey();
  const node = useRef<HTMLDivElement>(null);
  const mapRef = useRef<{ fitBounds: (b: unknown) => void } | null>(null);
  const rendererRef = useRef<{ setMap: (m: unknown) => void; setDirections: (d: unknown) => void } | null>(null);
  const pinsRef = useRef<Overlay[]>([]);
  const sello = useRef("");
  const [failed, setFailed] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [stops, setStops] = useState<Stop[]>([]);
  const clave = paradas.map((parada) => `${parada.orden_entrega}:${parada.lat},${parada.lng}:${parada.direccion || ""}`).join("|");
  const vista = stops.map((row) => `${row.orden}:${row.punto.lat},${row.punto.lng}`).join("|");

  useEffect(() => {
    if (!paradas.length) {
      setStops([]);
      setBuscando(false);
      return;
    }
    let vivo = true;
    setBuscando(true);
    const ya = paradas
      .map((parada, index) => ({ parada, punto: puntoDe(parada), orden: Number(parada.orden_entrega) || index + 1 }))
      .filter((row): row is Stop => Boolean(row.punto));
    if (ya.length === paradas.length) {
      setStops(ya.sort((a, b) => a.orden - b.orden));
      setBuscando(false);
      return;
    }
    if (!key) {
      setStops(ya);
      setBuscando(false);
      return;
    }
    void (async () => {
      const rows: Stop[] = [];
      for (let index = 0; index < paradas.length; index += 1) {
        const parada = paradas[index];
        const orden = Number(parada.orden_entrega) || index + 1;
        let punto = puntoDe(parada);
        if (!punto && parada.direccion) punto = await geocodeDireccion(key, parada.direccion, ciudad);
        if (punto) rows.push({ parada, punto, orden });
      }
      if (!vivo) return;
      setStops(rows.sort((a, b) => a.orden - b.orden));
      setBuscando(false);
    })().catch(() => {
      if (!vivo) return;
      setStops(ya);
      setBuscando(false);
    });
    return () => {
      vivo = false;
    };
  }, [key, clave, ciudad]);

  useEffect(() => {
    if (!key || stops.length === 0) return;
    let vivo = true;
    void loadMaps(key).then(() => {
      const el = node.current;
      if (!vivo || !el) return;
      const maps = (window as MapsWindow).google?.maps;
      if (!maps) {
        setFailed(true);
        return;
      }
      if (!mapRef.current || el.childElementCount === 0) {
        mapRef.current = new maps.Map(el, {
          center: stops[0].punto,
          zoom: 13,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: "cooperative",
        });
        rendererRef.current = null;
      }
      const map = mapRef.current;
      for (const pinMark of pinsRef.current) pinMark.setMap(null);
      pinsRef.current = stops.map((row) => new maps.Marker({
        map,
        position: row.punto,
        icon: pin(maps, ROSA, String(row.orden)),
        title: `Entrega ${row.orden}`,
        zIndex: row.orden,
      }));
      if (vista !== sello.current) {
        sello.current = vista;
        const bounds = new maps.LatLngBounds();
        for (const row of stops) bounds.extend(row.punto);
        map.fitBounds(bounds);
      }
      if (stops.length < 2 || !maps.DirectionsService || !maps.DirectionsRenderer) {
        rendererRef.current?.setMap(null);
        return;
      }
      if (!rendererRef.current) {
        rendererRef.current = new maps.DirectionsRenderer({
          map,
          suppressMarkers: true,
          preserveViewport: true,
          polylineOptions: { strokeColor: NARANJA, strokeWeight: 5, strokeOpacity: 0.9 },
        });
      } else {
        rendererRef.current.setMap(map);
      }
      const puntos = stops.map((row) => row.punto);
      const svc = new maps.DirectionsService();
      svc.route({
        origin: puntos[0],
        destination: puntos[puntos.length - 1],
        waypoints: puntos.slice(1, -1).map((location) => ({ location, stopover: true })),
        travelMode: maps.TravelMode?.DRIVING || "DRIVING",
        optimizeWaypoints: false,
      }, (result, status) => {
        if (!vivo) return;
        if (status === "OK" && result) rendererRef.current?.setDirections(result);
      });
    }).catch(() => {
      if (vivo) setFailed(true);
    });
    return () => {
      vivo = false;
    };
  }, [key, vista, stops]);

  if (!paradas.length) return null;

  const leyenda = (
    <p className="px-3 pb-2 text-xs font-medium text-muted-foreground">
      Leyenda: el número de cada pin es el orden de entrega. El pin verde B es la bodega. Es solo una referencia del recorrido.
    </p>
  );

  if (buscando && stops.length === 0) {
    return (
      <section className="soft-card mb-4 overflow-hidden p-1">
        <p className="px-3 py-2 text-[10px] font-black uppercase text-muted-foreground">
          Ruta del día · ubicando {paradas.length} paradas
        </p>
        <div className="h-64 w-full rounded-xl bg-muted" />
        {leyenda}
      </section>
    );
  }

  if (stops.length === 0) {
    return (
      <section className="soft-card mb-4 overflow-hidden p-1">
        <p className="px-3 py-2 text-[10px] font-black uppercase text-muted-foreground">Ruta del día</p>
        <div className="mx-2 mb-2 flex h-64 items-end rounded-xl bg-muted p-3">
          <p className="text-sm font-bold text-foreground">
            {!key
              ? "Falta la llave de Maps en esta build de la app."
              : "Esas direcciones no se encontraron en el mapa. Comunícate a soporte para confirmarlas."}
          </p>
        </div>
        {leyenda}
      </section>
    );
  }

  const minutos = textoMinutosRuta(tiempoEstimado);

  return (
    <section className="soft-card mb-4 overflow-hidden p-1">
      <p className="px-3 pt-2 pb-0 text-base text-foreground">
        Tiempo de ruta estimado{minutos ? ` ${minutos}` : ""}
      </p>
      {leyenda}
      {failed || !key ? (
        <img
          src={staticMapUrl(key, stops, [])}
          alt="Ruta del día"
          className="h-64 w-full rounded-xl bg-muted object-cover"
        />
      ) : (
        <div ref={node} className="h-64 w-full rounded-xl bg-muted" />
      )}
    </section>
  );
}
