import { Capacitor } from "@capacitor/core";
import { toast } from "sonner";
import { apiFetch, getToken } from "./api";

let tokenActual = "";
let registrado = false;
let onTapPush: ((pedidoId: number | null) => void) | undefined;

export function onTapAvisoPush(fn: (pedidoId: number | null) => void) {
  onTapPush = fn;
}

export function pedidoIdDePush(notification: { data?: Record<string, unknown>; notification?: { data?: Record<string, unknown> } } | null | undefined) {
  const data = notification?.notification?.data || notification?.data || {};
  const raw = data.pedidoId ?? data.pedido_id;
  const id = Number(raw);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export async function pedirPermisoAvisos() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.requestPermissions();
  } catch {
    // shortcut: web y emulador sin plugin; upgrade al cablear FCM
  }
}

export async function registrarPushNativo() {
  if (!Capacitor.isNativePlatform() || !getToken()) return;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    if (!registrado) {
      registrado = true;
      await PushNotifications.addListener("registration", (token) => {
        tokenActual = token.value;
        void apiFetch("/api/app-repartidor/push-token", {
          method: "POST",
          body: JSON.stringify({ token: token.value }),
        }).catch(() => {});
      });
      await PushNotifications.addListener("pushNotificationReceived", () => {
        // primer plano: el toast del WS ya cubre
      });
      await PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
        onTapPush?.(pedidoIdDePush(action.notification));
      });
    }
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive === "granted") await PushNotifications.register();
  } catch {
    // shortcut: sin google-services.json el plugin no arranca
  }
}

export async function quitarPushNativo() {
  const token = tokenActual;
  tokenActual = "";
  if (!getToken() || !token) return;
  try {
    await apiFetch("/api/app-repartidor/push-token", {
      method: "DELETE",
      body: JSON.stringify({ token }),
    });
  } catch {
    // logout sigue aunque el token no se borre
  }
}

export async function mostrarAvisoPush(titulo: string, mensaje: string) {
  toast.info(titulo, mensaje ? { description: mensaje } : undefined);
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.schedule({
      notifications: [{
        id: Math.floor(Date.now() % 2_000_000_000),
        title: titulo,
        body: mensaje || titulo,
      }],
    });
  } catch {
    // shortcut: web y emulador sin plugin; upgrade al cablear FCM
  }
}
