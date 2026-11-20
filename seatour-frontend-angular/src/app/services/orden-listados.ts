/** Comparadores de presentacion: no modifican estados ni filtran registros. */
export interface FechaListado { id: number; fecha: string; horaSalida: string; }

export function compararFechaViaje(a: FechaListado, b: FechaListado, descendente = false): number {
  const orden = a.fecha.localeCompare(b.fecha) || a.horaSalida.localeCompare(b.horaSalida) || a.id - b.id;
  return descendente ? -orden : orden;
}

export function compararSalidas(a: FechaListado & { estado: string }, b: FechaListado & { estado: string }): number {
  const grupo = (estado: string) => estado === 'EN_CURSO' ? 0 : estado === 'PROGRAMADA' ? 1 : 2;
  return grupo(a.estado) - grupo(b.estado) || compararFechaViaje(a, b, grupo(a.estado) === 2);
}
