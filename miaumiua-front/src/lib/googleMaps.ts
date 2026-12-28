import { vigilarAvisoMaps } from "./maps-auth.mjs";
import { pedirRutaCallesVarias } from "./rutaCalles";
import { esTrazoCalle } from "./trazo-calles.mjs";

type MapsWindow = Window & {
  __MAPS_KEY__?: string;
  gm_authFailure?: () => void;
  google?: {
    maps: {
      importLibrary?: (name: string) => Promise<unknown>;
      Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
        fitBounds: (b: unknown) => void;
        setCenter: (p: { lat: number; lng: number }) => void;
      };
      Marker: new (opts: Record<string, unknown>) => {
        setMap: (m: unknown) => void;
        setPosition?: (p: { lat: number; lng: number }) => void;
      };
      Polyline: new (opts: Record<string, unknown>) => {
        setMap: (m: unknown) => void;
        setPath?: (p: { lat: number; lng: number }[]) => void;
      };
      LatLngBounds: new () => { extend: (p: { lat: number; lng: number }) => void };
      Size: new (w: number, h: number) => unknown;
      Point: new (x: number, y: number) => unknown;
      Geocoder?: new () => {
        geocode: (
          req: { address: string },
          cb: (
            results: Array<{
              place_id?: string;
              formatted_address?: string;
              address_components?: Array<{ types: string[]; long_name: string }>;
              geometry: { location: { lat: () => number; lng: () => number }; location_type?: string };
            }> | null,
            status: string,
          ) => void,
        ) => void;
      };
      DirectionsService?: new () => {
        route: (req: Record<string, unknown>, cb: (res: unknown, status: string) => void) => void;
      };
      DirectionsRenderer?: new (opts: Record<string, unknown>) => {
        setMap: (m: unknown) => void;
        setDirections: (d: unknown) => void;
      };
      TravelMode?: { DRIVING: string };
    };
  };
};

let mapsPromise: Promise<void> | null = null;
let mapsAuthFailed = false;
let avisoMapsOff: (() => void) | null = null;
const authListeners = new Set<() => void>();

export function mapsAuthOk() {
  return !mapsAuthFailed;
}

export function onMapsAuthFailure(cb: () => void) {
  authListeners.add(cb);
  return () => { authListeners.delete(cb); };
}

function prepararAuthMaps() {
  const current = window as MapsWindow;
  const prev = current.gm_authFailure;
  current.gm_authFailure = () => {
    mapsAuthFailed = true;
    for (const cb of authListeners) cb();
    if (typeof prev === "function") prev();
  };
  if (!avisoMapsOff && typeof document !== "undefined") {
    avisoMapsOff = vigilarAvisoMaps(document.body);
  }
}

async function asegurarDirections() {
  const maps = (window as MapsWindow).google?.maps;
  if (!maps || maps.DirectionsService) return;
  if (typeof maps.importLibrary !== "function") return;
  const lib = await maps.importLibrary("routes") as {
    DirectionsService?: NonNullable<MapsWindow["google"]>["maps"]["DirectionsService"];
    DirectionsRenderer?: NonNullable<MapsWindow["google"]>["maps"]["DirectionsRenderer"];
  };
  if (lib?.DirectionsService) maps.DirectionsService = lib.DirectionsService;
  if (lib?.DirectionsRenderer) maps.DirectionsRenderer = lib.DirectionsRenderer;
}

async function asegurarPlaces() {
  const maps = (window as MapsWindow).google?.maps as { places?: unknown; importLibrary?: (name: string) => Promise<unknown> } | undefined;
  if (!maps || maps.places) return;
  if (typeof maps.importLibrary === "function") await maps.importLibrary("places");
}

export function mapsKey() {
  const runtime = String((window as MapsWindow).__MAPS_KEY__ || "").trim();
  const baked = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();
  return runtime || baked;
}

export function loadMaps(key: string) {
  const current = window as MapsWindow;
  prepararAuthMaps();
  if (current.google?.maps) return Promise.all([asegurarDirections(), asegurarPlaces()]).then(() => undefined);
  if (mapsPromise) return mapsPromise;
  mapsPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places,routes`;
    script.async = true;
    script.onload = () => {
      void Promise.all([asegurarDirections(), asegurarPlaces()]).then(() => resolve(), reject);
    };
    script.onerror = () => {
      mapsPromise = null;
      reject(new Error("No se pudo cargar el mapa"));
    };
    document.head.appendChild(script);
  });
  return mapsPromise;
}

export function mapsApi() {
  return (window as MapsWindow).google?.maps ?? null;
}

export function callCenterSocketUrl(apiBaseUrl: string) {
  const base = String(apiBaseUrl || "").replace(/\/$/, "");
  const wsBase = base.replace(/^http:/, "ws:").replace(/^https:/, "wss:");
  if (wsBase.endsWith("/api")) return `${wsBase}/call-center/ws`;
  return `${wsBase}/api/call-center/ws`;
}

export function decodePolyline(encoded: string): { lat: number; lng: number }[] {
  const points: { lat: number; lng: number }[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const text = String(encoded || "");
  while (index < text.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = text.charCodeAt(index++) - 63;
      result |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);
    shift = 0;
    result = 0;
    do {
      byte = text.charCodeAt(index++) - 63;
      result |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

type Punto = { lat: number; lng: number };
type LatLng = { lat: number | (() => number); lng: number | (() => number) };

function coord(punto: LatLng): Punto {
  return {
    lat: typeof punto.lat === "function" ? punto.lat() : Number(punto.lat),
    lng: typeof punto.lng === "function" ? punto.lng() : Number(punto.lng),
  };
}
type DirectionsLeg = {
  duration?: { value?: number };
  steps?: Array<{ path?: LatLng[] }>;
};
type DirectionsResult = {
  routes?: Array<{
    legs?: DirectionsLeg[];
    overview_path?: LatLng[];
  }>;
} | null;
type DirectionsMaps = {
  DirectionsService?: new () => {
    route: (req: Record<string, unknown>, cb: (res: unknown, status: string) => void) => void;
  };
  TravelMode?: { DRIVING: string };
};
export type TrazoCalles = { path: Punto[]; minutos: number };

export function pathDesdeDirections(result: DirectionsResult): Punto[] {
  const route = result?.routes?.[0];
  if (!route) return [];
  const puntos: Punto[] = [];
  for (const leg of route.legs || []) {
    for (const step of leg.steps || []) {
      for (const punto of step.path || []) puntos.push(coord(punto));
    }
  }
  if (puntos.length > 2) return puntos;
  return (route.overview_path || []).map(coord);
}

export function minutosDesdeDirections(result: DirectionsResult): number {
  const legs = result?.routes?.[0]?.legs || [];
  return legs.reduce((suma, leg) => suma + Math.round((Number(leg.duration?.value) || 0) / 60), 0);
}

export function pedirTrazoCalles(maps: DirectionsMaps | null, puntos: Punto[]): Promise<TrazoCalles> {
  const vacio: TrazoCalles = { path: [], minutos: 0 };
  if (!maps?.DirectionsService) {
    console.warn("DirectionsService no está cargado");
    return Promise.resolve(vacio);
  }
  if (puntos.length < 2) return Promise.resolve(vacio);
  const tramo = (slice: Punto[]) => new Promise<TrazoCalles>((resolve) => {
    const svc = new maps.DirectionsService();
    svc.route({
      origin: slice[0],
      destination: slice[slice.length - 1],
      waypoints: slice.slice(1, -1).map((location) => ({ location, stopover: true })),
      travelMode: maps.TravelMode?.DRIVING || "DRIVING",
      optimizeWaypoints: false,
    }, (res, status) => {
      if (status !== "OK") {
        console.warn("Directions", status);
        return resolve(vacio);
      }
      const result = res as DirectionsResult;
      const path = pathDesdeDirections(result);
      resolve({ path: esTrazoCalle(path, slice.length) ? path : [], minutos: minutosDesdeDirections(result) });
    });
  });
  if (puntos.length <= 27) return tramo(puntos);
  return (async () => {
    const out: Punto[] = [];
    let minutos = 0;
    for (let i = 0; i < puntos.length - 1;) {
      const slice = puntos.slice(i, Math.min(i + 27, puntos.length));
      const part = await tramo(slice);
      if (!part.path.length) break;
      minutos += part.minutos;
      if (out.length) out.push(...part.path.slice(1));
      else out.push(...part.path);
      i += 26;
    }
    return { path: out, minutos };
  })();
}

export async function pedirTrazoRuta(maps: DirectionsMaps | null, puntos: Punto[]): Promise<TrazoCalles> {
  const google = await pedirTrazoCalles(maps, puntos);
  if (esTrazoCalle(google.path, puntos.length)) return google;
  try {
    return await pedirRutaCallesVarias(puntos);
  } catch {
    return { path: [], minutos: 0 };
  }
}

export { esTrazoCalle };

export function pin(maps: NonNullable<ReturnType<typeof mapsApi>>, fill: string, label: string, ink = "#FFFFFF") {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><circle cx="14" cy="14" r="12" fill="${fill}" stroke="#111111" stroke-width="2"/><text x="14" y="18" text-anchor="middle" font-size="11" font-family="sans-serif" font-weight="700" fill="${ink}">${label}</text></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new maps.Size(28, 28),
    anchor: new maps.Point(14, 14),
  };
}

export function camioneta(maps: NonNullable<ReturnType<typeof mapsApi>>, fill = "#FF6300") {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" fill="${fill}" stroke="#111111" stroke-width="2"/><path fill="#FFFFFF" d="M9 21V13h9l6 4.5V21h-2.1a3 3 0 0 1-5.8 0h-2.2A3 3 0 0 1 9 21z"/><circle cx="12.2" cy="21" r="1.8" fill="${fill}"/><circle cx="23.2" cy="21" r="1.8" fill="${fill}"/></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new maps.Size(36, 36),
    anchor: new maps.Point(18, 18),
  };
}
