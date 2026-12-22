import { useRouterState } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { getToken } from "@/lib/api";
import {
  liveRouteEnabled,
  liveSocketUrl,
  nextRetryMs,
  parseLiveEvent,
} from "@/lib/live-route";

const PING_INTERVAL_MS = 25000;

export type LiveGps = { lat: number; lng: number; speed?: number | null; accuracy?: number | null; timestamp?: number };

let pendingGps: LiveGps | null = null;
let sendGpsImpl: ((punto: LiveGps) => boolean) | null = null;

export function sendLiveGps(punto: LiveGps) {
  if (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lng)) return false;
  pendingGps = punto;
  return sendGpsImpl?.(punto) ?? false;
}

export type LiveEvent = { type: string; pedidoId?: number; texto?: string; motivo?: string };

type Listener = (event: LiveEvent) => void;

const LiveConnected = createContext(false);
const LiveListeners = createContext<React.MutableRefObject<Set<Listener>> | null>(null);

export function LiveRouteProvider({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const listeners = useRef(new Set<Listener>());
  const [connected, setConnected] = useState(false);
  const enabled = liveRouteEnabled(pathname);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }
    const token = getToken();
    if (!token) {
      setConnected(false);
      return;
    }
    let stopped = false;
    let socket: WebSocket | null = null;
    let attempt = 0;
    let timer = 0;
    let pingTimer = 0;

    const stopPing = () => {
      window.clearInterval(pingTimer);
      pingTimer = 0;
    };

    const connect = () => {
      if (stopped) return;
      const ws = new WebSocket(liveSocketUrl(import.meta.env["VITE_API_BASE_URL"]));
      socket = ws;
      ws.onopen = () => {
        if (socket !== ws) return;
        ws.send(JSON.stringify({ type: "auth", token: getToken() }));
        sendGpsImpl = (punto) => {
          if (socket !== ws || ws.readyState !== WebSocket.OPEN) return false;
          if (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lng)) return false;
          const payload: Record<string, unknown> = { type: "gps", lat: punto.lat, lng: punto.lng };
          if (punto.speed != null && Number.isFinite(punto.speed)) payload.speed = punto.speed;
          if (punto.accuracy != null && Number.isFinite(punto.accuracy)) payload.accuracy = punto.accuracy;
          if (punto.timestamp != null && Number.isFinite(punto.timestamp)) payload.timestamp = punto.timestamp;
          ws.send(JSON.stringify(payload));
          return true;
        };
        // La app no escribe tras el auth; el ping detecta un socket medio muerto.
        stopPing();
        pingTimer = window.setInterval(() => {
          if (socket === ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, PING_INTERVAL_MS);
      };
      ws.onmessage = (message) => {
        if (socket !== ws) return;
        const event = parseLiveEvent(String(message.data));
        if (!event || event.type === "pong") return;
        if (event.type === "ready") {
          attempt = 0;
          setConnected(true);
          if (pendingGps) sendGpsImpl?.(pendingGps);
        }
        listeners.current.forEach((listener) => listener(event));
      };
      ws.onerror = () => {};
      ws.onclose = () => {
        // Un socket anterior no debe apagar `connected` si ya hay uno más nuevo.
        if (socket !== ws) return;
        if (sendGpsImpl) sendGpsImpl = null;
        stopPing();
        setConnected(false);
        if (stopped) return;
        timer = window.setTimeout(connect, nextRetryMs(attempt));
        attempt += 1;
      };
    };

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stopPing();
      const current = socket;
      socket = null;
      current?.close();
      setConnected(false);
    };
  }, [enabled, pathname]);

  return (
    <LiveListeners.Provider value={listeners}>
      <LiveConnected.Provider value={connected}>{children}</LiveConnected.Provider>
    </LiveListeners.Provider>
  );
}

export function useLiveConnected() {
  return useContext(LiveConnected);
}

export function useLiveRouteEvents(listener: Listener) {
  const listeners = useContext(LiveListeners);
  const saved = useRef(listener);
  saved.current = listener;

  useEffect(() => {
    if (!listeners) return;
    const wrapped = (event: LiveEvent) => saved.current(event);
    listeners.current.add(wrapped);
    return () => {
      listeners.current.delete(wrapped);
    };
  }, [listeners]);
}
