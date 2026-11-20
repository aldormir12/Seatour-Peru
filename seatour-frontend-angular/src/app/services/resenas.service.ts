import { Injectable, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';
import { API_URL, AuthService } from './auth.service';
export interface Resena { id: number; tourId: number; reservaId: number; clienteId: number; puntuacion: number; comentario: string | null; creadaEn: string; clienteNombre: string; }
export interface ResenasTour { tourId: number; promedio: number | null; cantidad: number; resenas: Resena[]; }
@Injectable({ providedIn: 'root' })
export class ResenasService {
  private readonly http = inject(HttpClient);
  readonly resumenes = signal<Record<number, ResenasTour>>({});
  readonly propias = signal<Record<number, Resena | null>>({});
  private readonly auth = inject(AuthService);
  constructor() {
    effect(() => {
      this.auth.usuario();
      this.propias.set({});
      this.resumenes.set({});
    });
  }
  listar(tourId: number) {
    return this.http.get<ResenasTour>(API_URL + '/tours/' + tourId + '/resenas').pipe(
      tap(datos => this.resumenes.update(actual => ({ ...actual, [tourId]: datos })))
    );
  }
  propia(reserva: { id: number; resena?: Resena | null }): Resena | null {
    const propias = this.propias();
    return Object.prototype.hasOwnProperty.call(propias, reserva.id) ? propias[reserva.id] : reserva.resena ?? null;
  }
  private guardarLocal(resena: Resena): void {
    this.propias.update(actual => ({ ...actual, [resena.reservaId]: resena }));
    this.actualizarResumen(resena.tourId, lista => [resena, ...lista.filter(r => r.id !== resena.id)]);
  }
  private actualizarResumen(tourId: number, transformar: (lista: Resena[]) => Resena[]): void {
    this.resumenes.update(actual => {
      const resumen = actual[tourId];
      if (!resumen) return actual;
      const resenas = transformar(resumen.resenas);
      const promedio = resenas.length ? Math.round(resenas.reduce((suma, r) => suma + r.puntuacion, 0) / resenas.length * 100) / 100 : null;
      return { ...actual, [tourId]: { ...resumen, resenas, cantidad: resenas.length, promedio } };
    });
  }
  editar(reservaId: number, puntuacion: number, comentario: string) {
    return this.http.put<Resena>(API_URL + '/reservas/' + reservaId + '/resena',
      { puntuacion, comentario: comentario.trim() || null }).pipe(tap(resena => this.guardarLocal(resena)));
  }
  eliminar(resena: Resena) {
    return this.http.delete<void>(API_URL + '/reservas/' + resena.reservaId + '/resena').pipe(tap(() => {
      this.propias.update(actual => ({ ...actual, [resena.reservaId]: null }));
      this.actualizarResumen(resena.tourId, lista => lista.filter(r => r.id !== resena.id));
    }));
  }
  crear(reservaId: number, puntuacion: number, comentario: string) {
    return this.http.post<Resena>(API_URL + '/reservas/' + reservaId + '/resena',
      { puntuacion, comentario: comentario.trim() || null }).pipe(
        tap(resena => this.guardarLocal(resena))
      );
  }
}
