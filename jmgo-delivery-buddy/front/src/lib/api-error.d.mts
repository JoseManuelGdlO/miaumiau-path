export function explicarTexto(raw: string, status?: number): { motivo: string; codigo: string };

export function vistaDeError(description: string, status?: number): string;

export function parseApiError(
  status: number,
  body: { message?: string } | null | undefined,
): Error & { status: number };

export function authHeader(token: string): { Authorization?: string };
