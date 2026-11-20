import type { SalidaProgramada } from '../../services/salidas.service';

// Solo agrupa el resultado del backend; no recalcula reglas de reserva.
export function contarSalidasReservables(salidas: readonly SalidaProgramada[]): ReadonlyMap<number, number> {
  const recuentos = new Map<number, number>();
  for (const salida of salidas) {
    if (salida.reservable) recuentos.set(salida.tourId, (recuentos.get(salida.tourId) ?? 0) + 1);
  }
  return recuentos;
}
