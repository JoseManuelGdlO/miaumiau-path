import { useEffect, useState } from "react";
import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import { Geolocation, type Position } from "@capacitor/geolocation";
import { apiFetch, getToken } from "@/lib/api";
import { authHeader } from "@/lib/api-error.mjs";
import { sendLiveGps } from "@/context/live-route";
import { pedirPermisoAvisos } from "@/lib/aviso-push";
import {
  permisoUbicacionDenegado,
  permisoUbicacionOtorgado,
  puedeIniciarWatch,
  postGpsOk,
  reaccionErrorGps,
} from "@/lib/gps-watch.mjs";

type BgGps = {
  addWatcher(
    options: {
      backgroundMessage: string;
      backgroundTitle: string;
      requestPermissions: boolean;
      stale: boolean;
      distanceFilter: number;
    },
    cb: (
      location?: { latitude: number; longitude: number; accuracy: number; speed: number | null; time: number | null },
      error?: { code: string },
    ) => void,
  ): Promise<string>;
  removeWatcher(opts: { id: string }): Promise<void>;
};

const BackgroundGeolocation = registerPlugin<BgGps>("BackgroundGeolocation");

export type GpsPunto = { lat: number; lng: number };

const LIVE_MS = 2000;
const POST_MS = 20000;
const MAX_ACCURACY_M = 200;

let lastPost = 0;
let lastGpsWs = 0;
let watchId: string | null = null;
let starting = false;
let denied = false;
let here: GpsPunto | null = null;
let velocidad: number | null = null;
let last: { lat: number; lng: number; at: number } | null = null;
const listeners = new Set<() => void>();

function distanciaKm(desde: GpsPunto, hasta: GpsPunto) {
  const rad = Math.PI / 180;
  const dLat = (hasta.lat - desde.lat) * rad;
  const dLng = (hasta.lng - desde.lng) * rad;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(desde.lat * rad) * Math.cos(hasta.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function publicarEstado() {
  for (const listener of listeners) listener();
}

function emitirGps(punto: GpsPunto, extra: { speed: number | null; accuracy: number | null; timestamp: number }) {
  if (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lng)) return;
  const now = Date.now();
  if (now - lastGpsWs < LIVE_MS) return;
  if (!sendLiveGps({ ...punto, ...extra })) return;
  lastGpsWs = now;
}

function publicar(punto: GpsPunto, kmh: number) {
  const now = Date.now();
  if (!getToken() || now - lastPost < POST_MS) return;
  lastPost = now;
  const body = { velocidad_kmh: Math.round(kmh * 10) / 10, lat: punto.lat, lng: punto.lng };
  const fallo = () => { lastPost = 0; };
  if (Capacitor.isNativePlatform()) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const auth = authHeader(getToken());
    if (auth.Authorization) headers.Authorization = auth.Authorization;
    void CapacitorHttp.post({
      url: `${import.meta.env["VITE_API_BASE_URL"]}/api/app-repartidor/velocidad`,
      headers,
      data: body,
    }).then((res) => {
      if (!postGpsOk(res.status)) fallo();
    }).catch(fallo);
    return;
  }
  void apiFetch("/api/app-repartidor/velocidad", {
    method: "POST",
    body: JSON.stringify(body),
  }).catch(fallo);
}

function onPos(pos: Position) {
  if (!getToken()) return;
  const accuracy = pos.coords.accuracy;
  if (accuracy != null && Number.isFinite(accuracy) && accuracy > MAX_ACCURACY_M) return;
  const punto = { lat: pos.coords.latitude, lng: pos.coords.longitude };
  if (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lng)) return;
  const now = Date.now();
  const chip = pos.coords.speed;
  const speed = chip == null || !Number.isFinite(chip) || chip < 0 ? null : chip;
  here = punto;
  emitirGps(punto, { speed, accuracy: accuracy ?? null, timestamp: pos.timestamp || now });
  let kmh = pos.coords.speed;
  if (kmh == null || !Number.isFinite(kmh) || kmh < 0) {
    if (!last) {
      last = { ...punto, at: now };
      velocidad = 0;
      publicarEstado();
      return;
    }
    const hours = (now - last.at) / 3600000;
    const km = distanciaKm(last, punto);
    last = { ...punto, at: now };
    if (hours <= 0 || !Number.isFinite(km)) {
      publicarEstado();
      return;
    }
    kmh = km / hours;
  } else {
    last = { ...punto, at: now };
    kmh *= 3.6;
  }
  velocidad = Math.round(kmh * 10) / 10;
  publicarEstado();
  publicar(punto, velocidad);
}

async function stopWatch() {
  const id = watchId;
  watchId = null;
  if (!id) return;
  try {
    if (Capacitor.isNativePlatform()) await BackgroundGeolocation.removeWatcher({ id });
    else await Geolocation.clearWatch({ id });
  } catch {
    // El watch ya no estaba.
  }
}

function onBg(location?: { latitude: number; longitude: number; accuracy: number; speed: number | null; time: number | null }, error?: { code: string }) {
  const reaccion = reaccionErrorGps(error);
  if (error) {
    if (reaccion.denied) denied = true;
    if (reaccion.soltarWatch) void stopWatch();
    return;
  }
  if (!location) return;
  onPos({
    timestamp: location.time ?? Date.now(),
    coords: {
      latitude: location.latitude,
      longitude: location.longitude,
      accuracy: location.accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: location.speed,
    },
  } as Position);
}

async function permisoGps() {
  try {
    const actual = await Geolocation.checkPermissions();
    if (permisoUbicacionOtorgado(actual)) return true;
    if (permisoUbicacionDenegado(actual)) return false;
    const pedido = await Geolocation.requestPermissions();
    if (permisoUbicacionDenegado(pedido)) return false;
    if (permisoUbicacionOtorgado(pedido)) return true;
    return null;
  } catch {
    return null;
  }
}

async function ensureWatch() {
  if (!puedeIniciarWatch({ denied, watchId, starting, token: getToken() })) return;
  starting = true;
  try {
    const ok = await permisoGps();
    if (ok === false) {
      denied = true;
      watchId = null;
      return;
    }
    if (Capacitor.isNativePlatform()) {
      await pedirPermisoAvisos();
      watchId = await BackgroundGeolocation.addWatcher(
        {
          backgroundTitle: "Ruta en curso",
          backgroundMessage: "Call Center ve tu ubicación por si ocurre un imprevisto.",
          requestPermissions: ok !== true,
          stale: false,
          distanceFilter: 10,
        },
        onBg,
      );
      return;
    }
    watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: LIVE_MS, maximumAge: LIVE_MS, minimumUpdateInterval: LIVE_MS },
      (pos) => { if (pos) onPos(pos); },
    );
  } catch {
    watchId = null;
  } finally {
    starting = false;
  }
}

export function useDriverGps() {
  const [snap, setSnap] = useState<{ here: GpsPunto | null; velocidad: number | null }>({ here, velocidad });

  useEffect(() => {
    const pull = () => setSnap({ here, velocidad });
    listeners.add(pull);
    pull();
    void ensureWatch();
    const timer = window.setInterval(() => {
      if (getToken()) void ensureWatch();
      else void stopWatch();
    }, 4000);
    return () => {
      listeners.delete(pull);
      window.clearInterval(timer);
      if (listeners.size === 0) void stopWatch();
    };
  }, []);

  return snap;
}
