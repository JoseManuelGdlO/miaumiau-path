import { config } from '../config/environment';
import { falloHttp, mensajeDeError } from '@/lib/api-error';
import { authService } from './authService';

export type VentanaEntrega = 'manana' | 'tarde' | 'cualquiera';

export const VENTANAS_ENTREGA: { id: VentanaEntrega; label: string; rango: string }[] = [
  { id: 'manana', label: 'Mañana', rango: '9:30–12:00' },
  { id: 'tarde', label: 'Tarde', rango: '12:00–17:00' },
  { id: 'cualquiera', label: 'Cualquier hora', rango: 'Sin hora fija' },
];

export function ventanaDeHorario(value?: string | null): VentanaEntrega {
  if (!value || !String(value).trim()) return 'cualquiera';
  const match = String(value).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return 'cualquiera';
  return Number(match[1]) >= 12 ? 'tarde' : 'manana';
}

export function textoVentana(ventana?: string | null, horario?: string | null) {
  const clave = ventana === 'manana' || ventana === 'tarde' || ventana === 'cualquiera'
    ? ventana
    : ventanaDeHorario(horario);
  if (clave === 'tarde') return 'Tarde · 12:00 PM – 5:00 PM';
  if (clave === 'cualquiera') return 'Cualquier hora';
  return 'Mañana · 9:30 AM – 12:00 PM';
}

export function fechaEntregaDia(value?: string | null) {
  const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

export type GeocodePrecision = 'ROOFTOP' | 'RANGE_INTERPOLATED' | 'GEOMETRIC_CENTER' | 'APPROXIMATE';

// Interfaces para Pedidos
export interface Order {
  id: number;
  numero_pedido: string;
  fkid_cliente: number;
  telefono_referencia?: string;
  email_referencia?: string;
  direccion_entrega: string;
  direccion_partes?: { calle?: string; colonia?: string; numero?: string; referencias?: string } | null;
  lat?: number | null;
  lng?: number | null;
  place_id?: string | null;
  geocode_precision?: GeocodePrecision | null;
  coordenadas_verificadas?: boolean;
  fkid_ciudad: number;
  fecha_entrega_estimada?: string;
  horario_preferente?: string | null;
  metodo_pago: 'efectivo' | 'tarjeta' | 'transferencia' | 'pago_movil';
  notas?: string;
  codigo_promocion?: string | null;
  estado: 'pendiente' | 'confirmado' | 'en_preparacion' | 'en_camino' | 'entregado' | 'no_entregado' | 'cancelado';
  subtotal: number;
  envio?: number;
  adicionales?: Array<{ concepto: string; costo: number }>;
  descuento_total: number;
  total: number;
  is_active: boolean;
  created_at: string;
  createdAt?: string;  // alternativo que puede devolver la API
  fecha_creacion?: string;  // alternativo que puede devolver la API
  updated_at: string;
  cliente?: {
    id: number;
    nombre_completo: string;
    telefono: string;
    email?: string;
  };
  ciudad?: {
    id: number;
    nombre: string;
    departamento: string;
  };
  productos?: Array<{
    id: number;
    fkid_pedido: number;
    fkid_producto: number;
    cantidad: number;
    precio_unidad: number;
    descuento_producto: number;
    subtotal_producto: number;
    notas_producto?: string;
    producto?: {
      id: number;
      nombre: string;
      descripcion?: string;
      compra_minima?: number | null;
      envio_bajo_minimo?: number | null;
    };
  }>;
  paquetes?: Array<{
    id: number;
    fkid_pedido: number;
    fkid_paquete: number;
    cantidad: number;
    precio_unidad: number;
    precio_total: number;
    descuento_paquete: number;
    notas_paquete?: string;
    paquete?: {
      id: number;
      nombre: string;
      descripcion?: string;
      precio_final: number;
    };
  }>;
  /** Presentes en GET cuando se generó (o reutilizó) el Payment Link de Stripe */
  stripe_link_id?: string | null;
  stripe_link_url?: string | null;
  url?: string | null;
}

export interface CreateOrderData {
  fkid_cliente: number;
  telefono_referencia?: string;
  email_referencia?: string;
  direccion_entrega: string;
  direccion_partes?: { calle?: string; colonia?: string; numero?: string; referencias?: string } | null;
  lat?: number | null;
  lng?: number | null;
  place_id?: string | null;
  geocode_precision?: GeocodePrecision | null;
  coordenadas_verificadas?: boolean;
  fkid_ciudad: number;
  fecha_entrega_estimada?: string;
  horario_preferente?: string | null;
  ventana?: VentanaEntrega;
  metodo_pago: 'efectivo' | 'tarjeta' | 'transferencia' | 'pago_movil';
  notas?: string;
  codigo_promocion?: string;
  adicionales?: Array<{ concepto: string; costo: number }>;
  productos?: Array<{
    fkid_producto: number;
    cantidad: number;
    precio_unidad: number;
    descuento_producto?: number;
    notas_producto?: string;
  }>;
  paquetes?: Array<{
    fkid_paquete: number;
    cantidad: number;
    precio_unidad?: number;
    descuento_paquete?: number;
    notas_paquete?: string;
  }>;
}

export interface UpdateOrderData {
  fkid_cliente?: number;
  telefono_referencia?: string;
  email_referencia?: string;
  direccion_entrega?: string;
  direccion_partes?: { calle?: string; colonia?: string; numero?: string; referencias?: string } | null;
  lat?: number | null;
  lng?: number | null;
  place_id?: string | null;
  geocode_precision?: GeocodePrecision | null;
  coordenadas_verificadas?: boolean;
  fkid_ciudad?: number;
  fecha_entrega_estimada?: string;
  horario_preferente?: string | null;
  ventana?: VentanaEntrega;
  metodo_pago?: 'efectivo' | 'tarjeta' | 'transferencia' | 'pago_movil';
  notas?: string;
  codigo_promocion?: string;
  adicionales?: Array<{ concepto: string; costo: number }>;
  productos?: Array<{
    id?: number;
    fkid_producto: number;
    cantidad: number;
    precio_unidad: number;
    descuento_producto?: number;
    notas_producto?: string;
  }>;
  paquetes?: Array<{
    id?: number;
    fkid_paquete: number;
    cantidad: number;
    precio_unidad?: number;
    descuento_paquete?: number;
    notas_paquete?: string;
  }>;
}

export interface OrderResponse {
  success: boolean;
  data: {
    pedido: Order;
  };
}

export interface StripePaymentLinkResponse {
  success: boolean;
  data: {
    stripe_link_id: string;
    stripe_link_url: string;
    /** Alias de stripe_link_url en la API */
    url?: string;
  };
}

export interface OrdersResponse {
  success: boolean;
  data: {
    pedidos: Order[];
    pagination: {
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  };
}

export interface OrderStatsResponse {
  success: boolean;
  data: {
    total_pedidos: number;
    pedidos_pendientes: number;
    pedidos_confirmados: number;
    pedidos_en_preparacion: number;
    pedidos_en_camino: number;
    pedidos_entregados: number;
    pedidos_cancelados: number;
    total_ventas: number;
    ventas_mes_actual: number;
    ventas_mes_anterior: number;
    crecimiento_ventas: number;
    promedio_pedido: number;
    metodo_pago_stats: Array<{
      metodo_pago: string;
      total: number;
      porcentaje: number;
    }>;
    estado_stats: Array<{
      estado: string;
      total: number;
      porcentaje: number;
    }>;
  };
}

export interface OrdersQueryParams {
  page?: number;
  limit?: number;
  fkid_cliente?: number;
  fkid_ciudad?: number;
  estado?: 'pendiente' | 'confirmado' | 'en_preparacion' | 'en_camino' | 'entregado' | 'no_entregado' | 'cancelado';
  metodo_pago?: 'efectivo' | 'tarjeta' | 'transferencia' | 'pago_movil';
  activos?: 'true' | 'false';
  search?: string;
  fecha_pedido?: string;
  fecha_entrega?: string;
}

class OrdersService {
  private makeRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const token = localStorage.getItem('auth_token');
    
    if (!token) {
      throw new Error('Token de acceso requerido');
    }

    const requestConfig: RequestInit = {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        ...options.headers,
      },
    };

    return fetch(`${config.apiBaseUrl}${endpoint}`, requestConfig)
      .then(async response => {
        if (!response.ok) {
          // Manejar errores de autenticación (401/403) y desloguear automáticamente
          authService.handleAuthError(response);
          throw new Error(await mensajeDeError(response));
        }
        return response.json();
      });
  }

  // Obtener todos los pedidos
  async getAllOrders(params: OrdersQueryParams = {}): Promise<OrdersResponse> {
    const queryParams = new URLSearchParams();
    
    if (params.page) queryParams.append('page', params.page.toString());
    if (params.limit) queryParams.append('limit', params.limit.toString());
    if (params.fkid_cliente) queryParams.append('fkid_cliente', params.fkid_cliente.toString());
    if (params.fkid_ciudad) queryParams.append('fkid_ciudad', params.fkid_ciudad.toString());
    if (params.estado) queryParams.append('estado', params.estado);
    if (params.metodo_pago) queryParams.append('metodo_pago', params.metodo_pago);
    if (params.activos) queryParams.append('activos', params.activos);
    if (params.search) queryParams.append('search', params.search);
    if (params.fecha_pedido) queryParams.append('fecha_pedido', params.fecha_pedido);
    if (params.fecha_entrega) queryParams.append('fecha_entrega', params.fecha_entrega);
    
    // Incluir información relacionada
    queryParams.append('include_cliente', 'true');
    queryParams.append('include_ciudad', 'true');
    queryParams.append('include_productos', 'true');

    const queryString = queryParams.toString();
    const endpoint = `/pedidos${queryString ? `?${queryString}` : ''}`;
    
    return this.makeRequest<OrdersResponse>(endpoint);
  }

  // Obtener pedido por ID
  async getOrderById(id: number): Promise<OrderResponse> {
    return this.makeRequest<OrderResponse>(`/pedidos/${id}?include_cliente=true&include_ciudad=true&include_productos=true`);
  }

  // Crear nuevo pedido
  async createOrder(data: CreateOrderData): Promise<OrderResponse> {
    return this.makeRequest<OrderResponse>('/pedidos', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  /** POST idempotente: crea o devuelve el link de pago Stripe (solo pedidos con metodo_pago tarjeta). */
  async createStripePaymentLink(pedidoId: number): Promise<StripePaymentLinkResponse> {
    const token = localStorage.getItem('auth_token');
    if (!token) {
      throw new Error('Token de acceso requerido');
    }

    const response = await fetch(
      `${config.apiBaseUrl}/pedidos/${pedidoId}/stripe-payment-link`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      }
    );

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    if (!response.ok) {
      authService.handleAuthError(response);
      throw falloHttp(response, body);
    }

    return body as StripePaymentLinkResponse;
  }

  // Actualizar pedido
  async updateOrder(id: number, data: UpdateOrderData): Promise<OrderResponse> {
    return this.makeRequest<OrderResponse>(`/pedidos/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // Eliminar pedido (baja lógica)
  async deleteOrder(id: number): Promise<{ success: boolean; message: string }> {
    return this.makeRequest<{ success: boolean; message: string }>(`/pedidos/${id}`, {
      method: 'DELETE',
    });
  }

  // Restaurar pedido
  async restoreOrder(id: number): Promise<OrderResponse> {
    return this.makeRequest<OrderResponse>(`/pedidos/${id}/restore`, {
      method: 'PATCH',
    });
  }

  // Obtener estadísticas de pedidos
  async getOrderStats(): Promise<OrderStatsResponse> {
    // La API devuelve las estadísticas en camelCase, aquí las normalizamos
    const raw = await this.makeRequest<{ success: boolean; data: any }>('/pedidos/stats');

    const data = raw?.data ?? {};

    const totalPedidos = Number(data.totalPedidos ?? 0);
    const totalVentas = Number(data.totalVentas ?? 0);

    // Normalizar estadísticas por método de pago
    const metodoPagoStats =
      Array.isArray(data.pedidosPorMetodoPago)
        ? data.pedidosPorMetodoPago.map((item: any) => ({
            metodo_pago: String(item.metodo_pago),
            total: Number(item.total ?? 0),
            porcentaje: 0, // No se usa actualmente en el frontend
          }))
        : [];

    // Normalizar estadísticas por estado
    const totalPorEstado = Array.isArray(data.pedidosPorEstado)
      ? data.pedidosPorEstado.reduce(
          (sum: number, item: any) => sum + Number(item.total ?? 0),
          0
        )
      : 0;

    const estadoStats =
      Array.isArray(data.pedidosPorEstado)
        ? data.pedidosPorEstado.map((item: any) => {
            const total = Number(item.total ?? 0);
            const porcentaje =
              totalPorEstado > 0 ? (total / totalPorEstado) * 100 : 0;
            return {
              estado: String(item.estado),
              total,
              porcentaje,
            };
          })
        : [];

    const normalized: OrderStatsResponse = {
      success: raw.success,
      data: {
        total_pedidos: totalPedidos,
        pedidos_pendientes: Number(data.pedidosPendientes ?? 0),
        pedidos_confirmados: Number(data.pedidosConfirmados ?? 0),
        pedidos_en_preparacion: Number(data.pedidosEnPreparacion ?? 0),
        pedidos_en_camino: Number(data.pedidosEnCamino ?? 0),
        pedidos_entregados: Number(data.pedidosEntregados ?? 0),
        pedidos_cancelados: Number(data.pedidosCancelados ?? 0),
        total_ventas: totalVentas,
        ventas_mes_actual: Number(data.ventasMesActual ?? 0),
        ventas_mes_anterior: Number(data.ventasMesAnterior ?? 0),
        crecimiento_ventas: Number(data.crecimientoVentas ?? 0),
        promedio_pedido:
          totalPedidos > 0
            ? totalVentas / totalPedidos
            : 0,
        metodo_pago_stats: metodoPagoStats,
        estado_stats: estadoStats,
      },
    };

    return normalized;
  }

  // Obtener pedidos recientes
  async getRecentOrders(limit: number = 10): Promise<OrdersResponse> {
    return this.makeRequest<OrdersResponse>(`/pedidos/recent?limit=${limit}`);
  }

  // Obtener pedidos pendientes
  async getPendingOrders(): Promise<OrdersResponse> {
    return this.makeRequest<OrdersResponse>('/pedidos/pendientes');
  }

  // Obtener pedidos en preparación
  async getOrdersInPreparation(): Promise<OrdersResponse> {
    return this.makeRequest<OrdersResponse>('/pedidos/en-preparacion');
  }

  // Obtener pedidos en camino
  async getOrdersInTransit(): Promise<OrdersResponse> {
    return this.makeRequest<OrdersResponse>('/pedidos/en-camino');
  }

  // Obtener pedidos por cliente
  async getOrdersByClient(clientId: number): Promise<OrdersResponse> {
    return this.makeRequest<OrdersResponse>(`/pedidos/cliente/${clientId}`);
  }

  // Obtener pedidos por estado
  async getOrdersByStatus(status: string): Promise<OrdersResponse> {
    return this.makeRequest<OrdersResponse>(`/pedidos/estado/${status}`);
  }

  // Obtener pedidos por ciudad
  async getOrdersByCity(cityId: number): Promise<OrdersResponse> {
    return this.makeRequest<OrdersResponse>(`/pedidos/ciudad/${cityId}`);
  }

  // Buscar pedido por número
  async getOrderByNumber(number: string): Promise<OrderResponse> {
    return this.makeRequest<OrderResponse>(`/pedidos/numero/${number}`);
  }

  // Cambiar estado del pedido
  async changeOrderStatus(id: number, status: string): Promise<OrderResponse> {
    return this.makeRequest<OrderResponse>(`/pedidos/${id}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ estado: status }),
    });
  }

  // Confirmar pedido
  async confirmOrder(id: number): Promise<OrderResponse> {
    return this.makeRequest<OrderResponse>(`/pedidos/${id}/confirmar`, {
      method: 'PATCH',
    });
  }

  // Marcar como entregado
  async markAsDelivered(id: number): Promise<OrderResponse> {
    return this.makeRequest<OrderResponse>(`/pedidos/${id}/entregar`, {
      method: 'PATCH',
    });
  }

  // Cancelar pedido
  async cancelOrder(id: number): Promise<OrderResponse> {
    return this.makeRequest<OrderResponse>(`/pedidos/${id}/cancelar`, {
      method: 'PATCH',
    });
  }
}

export const ordersService = new OrdersService();
