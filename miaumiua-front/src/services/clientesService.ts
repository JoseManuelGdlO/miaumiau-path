import { config } from '@/config/environment';
import { falloHttp } from '@/lib/api-error';

// Interfaces - Updated to match API response
export interface Cliente {
  id: number;
  nombre_completo: string;
  telefono: string;
  email?: string;
  fkid_ciudad: number;
  canal_contacto?: string;
  direccion_entrega?: string;
  direcciones_ocultas?: string[] | null;
  puntos_lealtad: number;
  notas_especiales?: string;
  es_distribuidor?: boolean;
  tipo_cuenta?: 'general' | 'veterinaria' | 'distribuidor';
  is_active: boolean;
  created_at: string;
  updated_at: string;
  ciudad?: {
    id: number;
    nombre: string;
    departamento: string;
  };
  mascotas?: Array<{
    id: number;
    nombre: string;
    edad?: number;
    genero?: string;
    raza?: string;
  }>;
  totalPedidos?: number;
  ultimoPedido?: string | null;
  totalGastado?: number;
  loyaltyPoints?: number;
}

export interface CreateClienteData {
  nombre_completo: string;
  telefono: string;
  email?: string;
  fkid_ciudad: number;
  canal_contacto?: string;
  direccion_entrega?: string;
  notas_especiales?: string;
  es_distribuidor?: boolean;
  tipo_cuenta?: 'general' | 'veterinaria' | 'distribuidor';
}

export interface UpdateClienteData {
  nombre_completo?: string;
  telefono?: string;
  email?: string;
  fkid_ciudad?: number;
  canal_contacto?: string;
  direccion_entrega?: string;
  direcciones_ocultas?: string[] | null;
  notas_especiales?: string;
  es_distribuidor?: boolean;
  tipo_cuenta?: 'general' | 'veterinaria' | 'distribuidor';
}

export interface ClienteResponse {
  success: boolean;
  data: {
    cliente: Cliente;
    alreadyExists?: boolean;
  };
  message?: string;
}

export function clienteDeError(error: unknown): Cliente | null {
  if (!error || typeof error !== "object" || !("data" in error)) return null;
  const cliente = (error as { data?: { cliente?: Cliente } }).data?.cliente;
  return cliente?.id ? cliente : null;
}

export interface ClientesResponse {
  success: boolean;
  data: {
    clientes: Cliente[];
    pagination: {
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  };
}

export interface ClienteStatsResponse {
  success: boolean;
  data: {
    totalClientes: number;
    clientesActivos: number;
    clientesInactivos: number;
    clientesByCiudad: Array<{
      ciudad_id: number;
      count: number;
      ciudad: {
        nombre: string;
        departamento: string;
      };
    }>;
  };
}

export interface ActiveClientesResponse {
  success: boolean;
  data: {
    clientes: Cliente[];
    total: number;
  };
}

// Parámetros de consulta
export interface ClientesQueryParams {
  activos?: 'true' | 'false';
  fkid_ciudad?: number;
  search?: string;
  page?: number;
  limit?: number;
}

class ClientesService {
  private baseUrl = `${config.apiBaseUrl}/clientes`;

  private async makeRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
    const token = localStorage.getItem('auth_token');
    
    const requestConfig: RequestInit = {
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
        ...options.headers,
      },
      ...options,
    };

    const response = await fetch(url, requestConfig);
    
    if (!response.ok) {
      // Manejar errores de autenticación (401/403) y desloguear automáticamente
      const { authService } = await import('./authService');
      authService.handleAuthError(response);
      
      const errorData = await response.json().catch(() => ({}));
      throw falloHttp(response, errorData);
    }

    return response.json();
  }

  // Obtener todos los clientes
  async getAllClientes(params: ClientesQueryParams = {}): Promise<ClientesResponse> {
    const searchParams = new URLSearchParams();
    
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        searchParams.append(key, value.toString());
      }
    });

    const url = `${this.baseUrl}?${searchParams.toString()}`;
    return this.makeRequest<ClientesResponse>(url);
  }

  // Obtener un cliente por ID
  async getClienteById(id: number): Promise<ClienteResponse> {
    return this.makeRequest<ClienteResponse>(`${this.baseUrl}/${id}`);
  }

  // Crear nuevo cliente
  async createCliente(data: CreateClienteData): Promise<ClienteResponse> {
    return this.makeRequest<ClienteResponse>(this.baseUrl, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Actualizar cliente
  async updateCliente(id: number, data: UpdateClienteData): Promise<ClienteResponse> {
    return this.makeRequest<ClienteResponse>(`${this.baseUrl}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  /** Contraseña del portal de clientes (sitio web público) */
  async resetPortalPassword(
    id: number,
    data: { newPassword: string; forcePasswordChange?: boolean }
  ): Promise<{
    success: boolean;
    message?: string;
    data?: { cliente: { id: number; must_change_password: boolean } };
  }> {
    return this.makeRequest(`${this.baseUrl}/${id}/portal-password`, {
      method: 'PATCH',
      body: JSON.stringify({
        newPassword: data.newPassword,
        forcePasswordChange: data.forcePasswordChange ?? true,
      }),
    });
  }

  // Eliminar cliente (baja lógica)
  async deleteCliente(id: number): Promise<{ success: boolean; message: string }> {
    return this.makeRequest<{ success: boolean; message: string }>(`${this.baseUrl}/${id}`, {
      method: 'DELETE',
    });
  }

  // Restaurar cliente
  async restoreCliente(id: number): Promise<ClienteResponse> {
    return this.makeRequest<ClienteResponse>(`${this.baseUrl}/${id}/restore`, {
      method: 'PATCH',
    });
  }

  // Obtener estadísticas de clientes
  async getClienteStats(): Promise<ClienteStatsResponse> {
    return this.makeRequest<ClienteStatsResponse>(`${this.baseUrl}/stats`);
  }

  // Obtener clientes activos
  async getActiveClientes(): Promise<ActiveClientesResponse> {
    return this.makeRequest<ActiveClientesResponse>(`${this.baseUrl}/active`);
  }

  // Descargar template de Excel
  async downloadTemplate(): Promise<Blob> {
    const token = localStorage.getItem('auth_token');
    const response = await fetch(`${this.baseUrl}/template`, {
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
      },
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw falloHttp(response, errorData);
    }

    return response.blob();
  }

  // Cargar clientes masivamente desde Excel
  async uploadBulkClientes(file: File): Promise<{
    success: boolean;
    data: {
      created: number;
      updated: number;
      errors: Array<{ row: number; message: string }>;
      total: number;
    };
    message?: string;
  }> {
    const token = localStorage.getItem('auth_token');
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${this.baseUrl}/bulk-upload`, {
      method: 'POST',
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: formData,
    });

    if (!response.ok) {
      const { authService } = await import('./authService');
      authService.handleAuthError(response);
      
      const errorData = await response.json().catch(() => ({}));
      throw falloHttp(response, errorData);
    }

    return response.json();
  }
}

export const clientesService = new ClientesService();
export default clientesService;
