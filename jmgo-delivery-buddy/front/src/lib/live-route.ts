// Reexporta las reglas de live-route.mjs con tipos. Las reglas viven solo en el .mjs (los tests lo importan).
// @ts-expect-error -- el .mjs no tiene declaraciones de tipos
import * as rules from "./live-route.mjs";

export type LiveRouteEvent = { type: string; pedidoId?: number; texto?: string; motivo?: string };
export type CheckInReaction = "reload-jornada" | "open-solicitud" | "ignore";
export type CheckInScreen = "idle" | "validating" | "validated";
export type OrdersReaction = "reload-pedidos" | "ignore";
export type DetailReaction = "reload" | "ignore";

export const liveSocketUrl: (apiBaseUrl: string | undefined) => string = rules.liveSocketUrl;
export const nextRetryMs: (attempt: number) => number = rules.nextRetryMs;
export const parseLiveEvent: (raw: string) => LiveRouteEvent | null = rules.parseLiveEvent;
export const liveRouteEnabled: (pathname: string) => boolean = rules.liveRouteEnabled;
export const checkInReaction: (type: string) => CheckInReaction = rules.checkInReaction;
export const mustReadSolicitud: (estado: string | undefined) => boolean = rules.mustReadSolicitud;
export const checkInScreen: (estado: string | undefined) => CheckInScreen = rules.checkInScreen;
export const routeAfterLogin: (estado: string | undefined) => "/orders" | "/check-in" =
  rules.routeAfterLogin;
export const afterSolicitudRead: (input: {
  atendida?: boolean;
  reenvio?: boolean;
  estado?: string;
}) => CheckInScreen = rules.afterSolicitudRead;
export const ordersReaction: (type: string) => OrdersReaction = rules.ordersReaction;
export const detailReaction: (
  event: LiveRouteEvent | null,
  orderId: string | number,
) => DetailReaction = rules.detailReaction;
export const shouldLeaveDelivery: (estadoEntrega: string | undefined) => boolean =
  rules.shouldLeaveDelivery;
