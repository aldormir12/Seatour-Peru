import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription, timeout } from 'rxjs';
import { API_URL, AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class AvataresExperienciasService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly imagenes = signal<Partial<Record<number, string | null>>>({});
  readonly porAutor = this.imagenes.asReadonly();
  private readonly consultas = new Map<number, Subscription>();
  private sesion: number | null | undefined;
  constructor() { inject(DestroyRef).onDestroy(() => this.limpiar()); }
  cargar(autorId: number): void {
    const sesion = this.auth.usuario()?.id ?? null;
    if (sesion !== this.sesion) { this.limpiar(); this.sesion = sesion; }
    if (!Number.isSafeInteger(autorId) || autorId <= 0 || this.consultas.has(autorId)) return;
    const consulta = this.http.get(`${API_URL}/experiencias/autores/${autorId}/avatar`, { responseType: 'blob' })
      .pipe(timeout(15000)).subscribe({
        next: foto => this.imagenes.update(actual => ({ ...actual, [autorId]: foto?.size ? URL.createObjectURL(foto) : null })),
        error: () => this.imagenes.update(actual => ({ ...actual, [autorId]: null }))
      });
    this.consultas.set(autorId, consulta);
  }
  private limpiar(): void {
    this.consultas.forEach(consulta => consulta.unsubscribe());
    this.consultas.clear();
    Object.values(this.imagenes()).forEach(url => { if (url) URL.revokeObjectURL(url); });
    this.imagenes.set({});
  }
}
