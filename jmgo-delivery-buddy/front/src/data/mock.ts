export type OrderItem = { name: string; qty: number; price: number };

export type Order = {
  id: string;
  customer: string;
  phone: string;
  address: string;
  area: string;
  time: string;
  items: OrderItem[];
  paymentMethod: "efectivo" | "transferencia";
  paid: boolean;
  notes?: string;
};

export const orderTotal = (order: Order) => order.items.reduce((sum, item) => sum + item.qty * item.price, 0);

export const routeOrders: Order[] = [
  {
    id: "1032",
    customer: "María González",
    phone: "618 123 4567",
    address: "Av. Universidad 123",
    area: "Fracc. Lomas",
    time: "10:00 - 11:00",
    items: [{ name: "Arena Miau-Miau 20 kg", qty: 2, price: 380 }],
    paymentMethod: "efectivo",
    paid: false,
    notes: "Tocar la puerta gris. Si no hay respuesta, contactar al Call Center.",
  },
  {
    id: "1033",
    customer: "Luis Ramírez",
    phone: "618 234 5678",
    address: "Calle Pino 456",
    area: "Col. Jardines",
    time: "11:00 - 12:00",
    items: [{ name: "Arena Miau-Miau 20 kg", qty: 1, price: 380 }],
    paymentMethod: "transferencia",
    paid: true,
  },
  {
    id: "1034",
    customer: "Ana Torres",
    phone: "618 345 6789",
    address: "Blvd. Durango 789",
    area: "Col. Centro",
    time: "12:00 - 13:00",
    items: [{ name: "Arena Miau-Miau 20 kg", qty: 2, price: 380 }],
    paymentMethod: "efectivo",
    paid: false,
  },
  {
    id: "1035",
    customer: "Pedro Sánchez",
    phone: "618 456 7890",
    address: "Calle Nogal 321",
    area: "Fracc. Las Fuentes",
    time: "13:00 - 14:00",
    items: [{ name: "Arena Miau-Miau 10 kg", qty: 1, price: 210 }],
    paymentMethod: "transferencia",
    paid: false,
  },
  {
    id: "1036",
    customer: "Sofía Hernández",
    phone: "618 567 8901",
    address: "Av. Las Rosas 88",
    area: "Col. Campestre",
    time: "14:00 - 15:00",
    items: [{ name: "Arena Miau-Miau 20 kg", qty: 3, price: 380 }],
    paymentMethod: "efectivo",
    paid: false,
  },
];

export type TruckItem = { name: string; qty: number; price: number; extra?: boolean };

export const truckLoad: TruckItem[] = [
  { name: "Arena Miau-Miau 20 kg", qty: 10, price: 380 },
  { name: "Arena Miau-Miau 10 kg", qty: 4, price: 210 },
  { name: "Arena Miau-Miau 4 kg", qty: 6, price: 95, extra: true },
];

export const extraProductCatalog: TruckItem[] = [
  { name: "Arena Miau-Miau 4 kg", qty: 0, price: 95, extra: true },
  { name: "Costal 20 Perlas", qty: 0, price: 380, extra: true },
];

export const TRUCK_STOCK_20KG = 10;

export const VERIFICATION_CODE = "482193";

export const CALL_CENTER_PHONE = "618 800 6428";

export const productPrice = (name: string) => truckLoad.find((t) => t.name === name)?.price ?? 0;

export const loadValue = truckLoad.reduce((sum, t) => sum + t.qty * t.price, 0);
