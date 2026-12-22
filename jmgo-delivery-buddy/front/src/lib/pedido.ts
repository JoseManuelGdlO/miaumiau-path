import { vistaDeError } from "./api-error.mjs";

export type PedidoItem = {
  name: string;
  qty: number;
  price: number;
  productId?: number;
  lockedQty?: number;
  packageNote?: string;
};

export function unidadesItem(item: PedidoItem) {
  return item.qty + (item.lockedQty ?? 0);
}

export type PedidoView = {
  id: string;
  numeroPedido: string;
  customer: string;
  phone: "";
  address: string;
  area: string;
  time: string;
  items: PedidoItem[];
  total: number;
  paymentMethod: "efectivo" | "transferencia" | "tarjeta" | "pago_movil" | "mixto";
  paid: boolean;
  receiptUrl?: string;
  notes?: string;
  estadoEntrega: string;
  orden: number;
  franja: "manana" | "tarde";
  ventana: "manana" | "tarde" | "cualquiera";
  minutos?: number;
  callPhone?: string;
  cerradoEn?: string;
  mapLink?: string;
  lat?: number;
  lng?: number;
  llegoEn?: string;
  codigoValidadoEn?: string;
  entregaTercero?: boolean;
  entregaDejar?: boolean;
  intentoLiberado?: boolean;
  esperaDesde?: string;
};

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

export function errorMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : "No se pudo completar la solicitud";
  return vistaDeError(raw, errorStatus(error));
}

export function errorStatus(error: unknown): number | undefined {
  if (error && typeof error === "object" && "status" in error && typeof (error as { status: unknown }).status === "number") {
    return (error as { status: number }).status;
  }
  return undefined;
}

export function mediaUrl(path: string | undefined) {
  const raw = String(path || "").trim();
  if (!raw) return undefined;
  if (/^https?:\/\//i.test(raw)) return raw;
  const origen = String(import.meta.env["VITE_API_BASE_URL"] || "").replace(/\/api\/?$/, "").replace(/\/$/, "");
  const relative = raw.startsWith("/") ? raw : `/${raw}`;
  return origen ? `${origen}${relative}` : relative;
}

export function textValue(record: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = record?.[key];
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

export function numberValue(record: Record<string, unknown> | undefined, ...keys: string[]): number {
  if (!record) return 0;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
}

export function coerceId(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function nestedId(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  if (value && typeof value === "object" && "id" in value) {
    return coerceId((value as { id: unknown }).id);
  }
  return undefined;
}

export function solicitudId(data: unknown): number | undefined {
  const rec = asRecord(data);
  if (!rec) return undefined;
  return (
    coerceId(rec["notificacion_id"]) ??
    coerceId(rec["fkid_notificacion"]) ??
    nestedId(rec, "notificacion_check_in")
  );
}

export function esperaLiberacion(data: unknown): boolean {
  const record = asRecord(data);
  return record?.["esperando_liberacion"] === true;
}

export function asPedidoList(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  const record = asRecord(data);
  if (Array.isArray(record?.["pedidos"])) return record["pedidos"] as unknown[];
  const ruta = asRecord(record?.["ruta"]);
  if (Array.isArray(ruta?.["pedidos"])) return ruta["pedidos"] as unknown[];
  return [];
}

function timestampValue(record: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = record?.[key];
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  return undefined;
}

function formatTime(value: unknown): string {
  if (typeof value === "string" && value.trim() !== "") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
    }
    return value;
  }
  return "";
}

function paymentMethodOf(value: unknown): PedidoView["paymentMethod"] {
  const method = String(value ?? "efectivo");
  if (method === "transferencia" || method === "tarjeta" || method === "pago_movil" || method === "mixto") return method;
  return "efectivo";
}

function pedidoRecord(raw: unknown): Record<string, unknown> | undefined {
  const rec = asRecord(raw);
  if (!rec) return undefined;
  const nested = asRecord(rec["pedido"]);
  if (!nested) return rec;
  return { ...nested, ...rec, id: nested["id"] ?? rec["id"] };
}

function lineItem(row: unknown, locked: boolean, packageName?: string): PedidoItem | undefined {
  const rec = asRecord(row);
  if (!rec) return undefined;
  const producto = asRecord(rec["producto"]);
  const name = textValue(producto, "nombre") ?? textValue(rec, "nombre");
  if (!name) return undefined;
  const productId = coerceId(producto?.["id"]) ?? coerceId(rec["fkid_producto"]);
  const qty = Number(rec["cantidad"] ?? rec["qty"] ?? 0);
  return {
    name,
    qty: locked ? 0 : qty,
    price: Number(rec["precio_unidad"] ?? rec["precio_unitario"] ?? rec["price"] ?? 0),
    ...(productId != null ? { productId } : {}),
    ...(locked ? { lockedQty: qty, ...(packageName ? { packageNote: `${qty} del paquete ${packageName}` } : {}) } : {}),
  };
}

function mergeItem(into: PedidoItem, next: PedidoItem): PedidoItem {
  const lockedQty = (into.lockedQty ?? 0) + (next.lockedQty ?? 0);
  const notes = [into.packageNote, next.packageNote].filter(Boolean);
  return {
    ...into,
    qty: into.qty + next.qty,
    lockedQty: lockedQty || undefined,
    packageNote: notes.length ? notes.join(" · ") : undefined,
    price: into.price || next.price,
    productId: into.productId ?? next.productId,
  };
}

function groupItems(rows: PedidoItem[]): PedidoItem[] {
  const byName = new Map<string, PedidoItem>();
  for (const item of rows) {
    const key = item.name.toLowerCase();
    const existing = byName.get(key);
    if (!existing) byName.set(key, item);
    else byName.set(key, mergeItem(existing, item));
  }
  return [...byName.values()];
}

function itemsFromDesglose(raw: unknown): PedidoItem[] | undefined {
  const rec = asRecord(raw);
  if (!rec || !("sueltos" in rec || "paquetes" in rec)) return undefined;
  const items: PedidoItem[] = [];
  for (const row of Array.isArray(rec["sueltos"]) ? rec["sueltos"] : []) {
    const item = lineItem(row, false);
    if (item) items.push(item);
  }
  for (const pack of Array.isArray(rec["paquetes"]) ? rec["paquetes"] : []) {
    const packRec = asRecord(pack);
    const packageName = textValue(packRec, "nombre") ?? "paquete";
    for (const row of Array.isArray(packRec?.["productos"]) ? packRec["productos"] : []) {
      const item = lineItem(row, true, packageName);
      if (item) items.push(item);
    }
  }
  return groupItems(items);
}

function orderItems(raw: unknown): PedidoItem[] {
  if (!Array.isArray(raw)) return [];
  return groupItems(raw.flatMap((row) => {
    const item = lineItem(row, false);
    return item ? [item] : [];
  }));
}

export function textoFranja(franja?: string | null) {
  if (franja === "tarde") return "Tarde · 12:00 PM – 5:00 PM";
  if (franja === "cualquiera") return "Cualquier hora";
  return "Mañana · 9:30 AM – 12:00 PM";
}

export function minutosDelDia(now = new Date(), timeZone = "America/Mexico_City") {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  return (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0);
}

export function visibleEnFranja(order: Pick<PedidoView, "franja" | "estadoEntrega">, franja: "manana" | "tarde", now = new Date()) {
  if (order.franja === franja) return true;
  return franja === "tarde" && order.franja === "manana" && isOpen(order.estadoEntrega) && minutosDelDia(now) >= 11 * 60 + 30;
}

export function puedeCheckoutLista({
  esperandoLiberacion,
  checkoutHecho,
  hayPedidos,
}: {
  otherOpen?: boolean;
  esperandoLiberacion: boolean;
  checkoutHecho: boolean;
  hayPedidos: boolean;
}) {
  return hayPedidos && !esperandoLiberacion && !checkoutHecho;
}

export function pasoLasCinco(now = new Date()) {
  return minutosDelDia(now) >= 17 * 60;
}

export function toPedido(raw: unknown): PedidoView | undefined {
  const rec = pedidoRecord(raw);
  if (!rec) return undefined;
  const id = rec["id"] ?? rec["fkid_pedido"];
  if (id == null) return undefined;
  const ruta = asRecord(rec["ruta_pedido"]);
  const cliente = asRecord(rec["cliente"]);
  const ciudad = asRecord(rec["ciudad"]);
  const notes = textValue(rec, "notas") ?? textValue(ruta, "notas_entrega");
  const mapLink = textValue(rec, "link_ubicacion") ?? textValue(ruta, "link_ubicacion");
  const lat = numberValue(rec, "lat") || numberValue(ruta, "lat");
  const lng = numberValue(rec, "lng") || numberValue(ruta, "lng");
  const llegoEn = timestampValue(rec, "llego_en") ?? timestampValue(ruta, "llego_en");
  const cerradoEn = timestampValue(rec, "fecha_entrega_real") ?? timestampValue(ruta, "fecha_entrega_real");
  const codigoValidadoEn = timestampValue(rec, "codigo_validado_en") ?? timestampValue(ruta, "codigo_validado_en");
  const esperaDesde = timestampValue(rec, "espera_desde");
  const minutos = numberValue(rec, "minutos_transporte");
  const callPhone = textValue(rec, "telefono_llamada");
  const items = itemsFromDesglose(rec["desglose"]) ?? orderItems(rec["productos"]);
  const dtoTotal = rec["total"];
  const total = dtoTotal != null && dtoTotal !== "" ? numberValue(rec, "total") : items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const receiptUrl = mediaUrl(textValue(rec, "comprobante_url"));
  return {
    id: String(id),
    numeroPedido: textValue(rec, "numero_pedido") ?? String(id),
    customer: textValue(cliente, "nombre_completo") ?? textValue(cliente, "nombre") ?? "",
    phone: "",
    address: textValue(rec, "direccion_entrega") ?? "",
    area: textValue(ciudad, "nombre") ?? "",
    time: formatTime(rec["fecha_entrega_estimada"] ?? ruta?.["tiempo_estimado_entrega"]),
    items,
    total,
    paymentMethod: paymentMethodOf(rec["metodo_pago"]),
    paid: rec["pagado"] === true,
    ...(receiptUrl ? { receiptUrl } : {}),
    ...(notes ? { notes } : {}),
    ...(mapLink ? { mapLink } : {}),
    ...(lat ? { lat } : {}),
    ...(lng ? { lng } : {}),
    ...(llegoEn ? { llegoEn } : {}),
    ...(cerradoEn ? { cerradoEn } : {}),
    ...(codigoValidadoEn ? { codigoValidadoEn } : {}),
    ...(rec["entrega_tercero"] === true ? { entregaTercero: true } : {}),
    ...(rec["entrega_dejar"] === true ? { entregaDejar: true } : {}),
    ...(rec["intento_liberado"] === true ? { intentoLiberado: true } : {}),
    ...(esperaDesde ? { esperaDesde } : {}),
    ...(minutos > 0 ? { minutos } : {}),
    ...(callPhone ? { callPhone } : {}),
    estadoEntrega: String(rec["estado_entrega"] ?? ruta?.["estado_entrega"] ?? ""),
    orden: Number(rec["orden_entrega"] ?? ruta?.["orden_entrega"] ?? 0),
    franja: textValue(rec, "franja") === "tarde" ? "tarde" : "manana",
    ventana: textValue(rec, "ventana") === "tarde"
      ? "tarde"
      : textValue(rec, "ventana") === "cualquiera"
        ? "cualquiera"
        : (textValue(rec, "franja") === "tarde" ? "tarde" : "manana"),
  };
}

export function pedidoTotal(order: { items: PedidoItem[]; total?: number }) {
  if (typeof order.total === "number" && Number.isFinite(order.total)) return order.total;
  return order.items.reduce((sum, item) => sum + item.qty * item.price, 0);
}

export function isSkipped(estado: string) {
  return estado === "fallido" || estado === "no_entregado";
}

export function isDelivered(estado: string) {
  return estado === "entregado";
}

export function isOmitted(estado: string) {
  return estado === "omitido";
}

export function isOpen(estado: string) {
  return !isSkipped(estado) && !isDelivered(estado) && !isOmitted(estado) && estado !== "cancelado";
}

export function initialDeliveryStep(order: Pick<PedidoView, "codigoValidadoEn" | "llegoEn">): "review" | "client" | "arrive" {
  if (order.codigoValidadoEn) return "review";
  if (order.llegoEn) return "client";
  return "arrive";
}

export function jornadaLines(data: unknown): { name: string; qty: number; price: number }[] {
  const rec = asRecord(data);
  const raw = rec?.["cargas"] ?? rec?.["lineas"];
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row) => {
    const line = asRecord(row);
    if (!line) return [];
    const name = textValue(line, "nombre");
    if (!name) return [];
    return [{
      name,
      qty: Number(line["cantidad"] ?? 0),
      price: Number(line["precio_unitario"] ?? 0),
    }];
  });
}

export function jornadaCerradaEn(jornada: unknown): string | undefined {
  return timestampValue(asRecord(jornada), "cerrada_en");
}

/** El depósito cubre la ruta si la caja se cerró después de la última entrega. */
export function depositCoversRoute(cerradaEn: string | undefined, orders: Pick<PedidoView, "estadoEntrega" | "cerradoEn">[]) {
  if (!cerradaEn) return false;
  const depositAt = Date.parse(cerradaEn);
  if (Number.isNaN(depositAt)) return false;
  const closed = orders.filter((order) => !isOpen(order.estadoEntrega));
  if (!closed.length) return false;
  return closed.every((order) => {
    if (!order.cerradoEn) return true;
    const closedAt = Date.parse(order.cerradoEn);
    return Number.isNaN(closedAt) || depositAt >= closedAt;
  });
}

export function jornadaEstado(me: unknown, jornada: unknown): string {
  const meRec = asRecord(me);
  const jornadaRec = asRecord(jornada);
  const nested = asRecord(meRec?.["jornada"]);
  return String(jornadaRec?.["estado"] ?? nested?.["estado"] ?? meRec?.["jornada_estado"] ?? meRec?.["estado_jornada"] ?? "");
}

export function callCenterPhoneFromMe(me: unknown): string | undefined {
  const record = asRecord(me);
  const ciudad = asRecord(record?.["ciudad"]) ?? asRecord(record?.["city"]);
  const callCenter = asRecord(record?.["call_center"]);
  return (
    textValue(record, "telefono_call_center") ??
    textValue(record, "call_center_telefono") ??
    textValue(record, "numero_soporte_cliente") ??
    textValue(ciudad, "numero_soporte_cliente") ??
    textValue(ciudad, "telefono") ??
    textValue(callCenter, "telefono")
  );
}
