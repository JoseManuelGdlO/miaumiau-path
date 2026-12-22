import { config } from '../config/environment';
import { falloHttp, mensajeDeError } from '@/lib/api-error';

// Interfaces para Inventarios
export interface Inventario {
  id: number;
  sku: string;
  nombre: string;
  descripcion?: string;
  stock_inicial: number;
  stock_minimo: number;
  stock_maximo: number;
  precio_venta: number;
  precio_distribuidor?: number | null;
  umbral_mayoreo?: number | null;
  descuento_proveedor_pct?: number | null;
  costo_unitario: number;
  fkid_peso: number;
  fkid_categoria: number;
  fkid_ciudad: number;
  fkid_proveedor: number;
  compra_minima?: number | null;
  envio_bajo_minimo?: number | null;
  baja_logica: boolean;
  imagen_url?: string | null;
  created_at: string;
  updated_at: string;
  peso?: Peso;
  categoria?: CategoriaProducto;
  ciudad?: City;
  proveedor?: Proveedor;
}

export interface Peso {
  id: number;
  cantidad: string;
  unidad_medida: string;
  baja_logica: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoriaProducto {
  id: number;
  nombre: string;
  descripcion?: string;
}

export interface City {
  id: number;
  nombre: string;
  departamento: string;
}

export interface Proveedor {
  id: number;
  nombre: string;
  correo: string;
  telefono: string;
}

export interface CreateInventarioData {
  sku: string;
  nombre: string;
  descripcion?: string;
  stock_inicial: number;
  stock_minimo: number;
  stock_maximo: number;
  precio_venta: number;
  precio_distribuidor?: number | null;
  umbral_mayoreo?: number | null;
  descuento_proveedor_pct?: number | null;
  costo_unitario: number;
  fkid_peso: number;
  fkid_categoria: number;
  fkid_ciudad: number;
  fkid_proveedor: number;
  compra_minima?: number | null;
  envio_bajo_minimo?: number | null;
}

export interface UpdateInventarioData {
  sku?: string;
  nombre?: string;
  descripcion?: string;
  stock_inicial?: number;
  stock_minimo?: number;
  stock_maximo?: number;
  precio_venta?: number;
  precio_distribuidor?: number | null;
  umbral_mayoreo?: number | null;
  descuento_proveedor_pct?: number | null;
  costo_unitario?: number;
  fkid_peso?: number;
  fkid_categoria?: number;
  fkid_ciudad?: number;
  fkid_proveedor?: number;
  compra_minima?: number | null;
  envio_bajo_minimo?: number | null;
}

export interface InventariosResponse {
  success: boolean;
  data: {
    inventarios: Inventario[];
    pagination: {
      currentPage: number;
      totalPages: number;
      totalItems: number;
      itemsPerPage: number;
    };
  };
}

export interface InventarioResponse {
  success: boolean;
  data: {
    inventario: Inventario;
  };
}

export interface InventarioStatsResponse {
  success: boolean;
  data: {
    totalInventarios: number;
    inventariosActivos: number;
    inventariosInactivos: number;
    inventariosStockBajo: number;
    totalStock: number;
    valorTotalInventario: number;
    precioPromedio: number;
  };
}

export interface InventariosQueryParams {
  page?: number;
  limit?: number;
  categoria?: string;
  ciudad?: string;
  proveedor?: string;
  peso?: string;
  activos?: 'true' | 'false';
  low_stock?: 'true' | 'false';
  search?: string;
  min_price?: number;
  max_price?: number;
  departamento?: string;
}

export function precioLista(
  inv: Pick<Inventario, 'precio_venta' | 'precio_distribuidor' | 'umbral_mayoreo'> | null | undefined,
  { es_distribuidor, cantidad }: { es_distribuidor?: boolean; cantidad?: number } = {},
) {
  const venta = Number(inv?.precio_venta) || 0;
  const dist = Number(inv?.precio_distribuidor) || venta;
  if (es_distribuidor) return dist;
  const umbral = Number(inv?.umbral_mayoreo) || 0;
  if (umbral > 0 && Number(cantidad) >= umbral) return dist;
  return venta;
}

class InventariosService {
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

    return fetch(`${config.apiBaseUrl}${endpoint}`, { ...requestConfig, cache: "no-store" })
      .then(async response => {
        if (!response.ok) {
          // Manejar errores de autenticación (401/403) y desloguear automáticamente
          const { authService } = await import('./authService');
          authService.handleAuthError(response);
          
          throw new Error(await mensajeDeError(response));
        }
        return response.json();
      });
  }

  async getAllInventarios(params: InventariosQueryParams = {}): Promise<InventariosResponse> {
    const queryParams = new URLSearchParams();
    
    if (params.page) queryParams.append('page', params.page.toString());
    if (params.limit) queryParams.append('limit', params.limit.toString());
    if (params.categoria) queryParams.append('categoria', params.categoria);
    if (params.ciudad) queryParams.append('ciudad', params.ciudad);
    if (params.proveedor) queryParams.append('proveedor', params.proveedor);
    if (params.peso) queryParams.append('peso', params.peso);
    if (params.activos) queryParams.append('activos', params.activos);
    if (params.low_stock) queryParams.append('low_stock', params.low_stock);
    if (params.search) queryParams.append('search', params.search);
    if (params.min_price) queryParams.append('min_price', params.min_price.toString());
    if (params.max_price) queryParams.append('max_price', params.max_price.toString());
    if (params.departamento) queryParams.append('departamento', params.departamento);

    const queryString = queryParams.toString();
    const endpoint = `/inventarios${queryString ? `?${queryString}` : ''}`;
    
    return this.makeRequest<InventariosResponse>(endpoint);
  }

  async getInventarioById(id: number): Promise<InventarioResponse> {
    return this.makeRequest<InventarioResponse>(`/inventarios/${id}`);
  }

  async createInventario(data: CreateInventarioData): Promise<InventarioResponse> {
    return this.makeRequest<InventarioResponse>('/inventarios', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateInventario(id: number, data: UpdateInventarioData): Promise<InventarioResponse> {
    return this.makeRequest<InventarioResponse>(`/inventarios/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteInventario(id: number): Promise<{ success: boolean; message: string }> {
    return this.makeRequest<{ success: boolean; message: string }>(`/inventarios/${id}`, {
      method: 'DELETE',
    });
  }

  async restoreInventario(id: number): Promise<{ success: boolean; message: string }> {
    return this.makeRequest<{ success: boolean; message: string }>(`/inventarios/${id}/restore`, {
      method: 'PATCH',
    });
  }

  async uploadInventarioImage(id: number, file: File): Promise<InventarioResponse> {
    const token = localStorage.getItem('auth_token');
    if (!token) throw new Error('Token de acceso requerido');
    const formData = new FormData();
    formData.append('imagen', file);
    const response = await fetch(`${config.apiBaseUrl}/inventarios/${id}/imagen`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
      body: formData,
    });
    if (!response.ok) {
      throw falloHttp(response, await response.json().catch(() => null));
    }
    return response.json();
  }

  async getInventarioStats(): Promise<InventarioStatsResponse> {
    return this.makeRequest<InventarioStatsResponse>('/inventarios/stats');
  }

  async getActiveInventarios(): Promise<InventariosResponse> {
    const inventarios: Inventario[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const response = await this.getAllInventarios({ activos: 'true', limit: 100, page });
      inventarios.push(...(response.data.inventarios || []));
      totalPages = response.data.pagination?.totalPages || 1;
      page += 1;
    } while (page <= totalPages && page <= 20);
    return {
      success: true,
      data: {
        inventarios,
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalItems: inventarios.length,
          itemsPerPage: inventarios.length,
        },
      },
    };
  }
}

export const inventariosService = new InventariosService();
