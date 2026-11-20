import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { tap } from 'rxjs';
import { API_URL } from './auth.service';

export interface EstadoSimulacionMeteorologica {
  activa: boolean;
  escenarioId: string | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  zonaHoraria: string;
  salidasComprendidas: number;
}
interface EstadoDemo { activo: boolean; simulacionMeteorologica: EstadoSimulacionMeteorologica; }

@Injectable({ providedIn: 'root' })
export class ModoDemoService {
  private readonly http = inject(HttpClient);
  private readonly estado = signal(false);
  readonly activo = this.estado.asReadonly();
  readonly disponible = signal(false);
  readonly cambiando = signal(false);
  readonly simulacionMeteorologica = signal<EstadoSimulacionMeteorologica | null>(null);
  private revision = 0;

  consultar(): void {
    if (this.cambiando()) return;
    const revision = ++this.revision;
    this.http.get<EstadoDemo>(`${API_URL}/admin/modo-demo`).subscribe({
      next: estado => {
        if (revision !== this.revision || this.cambiando()) return;
        this.aplicar(estado);
        this.disponible.set(true);
      },
      error: () => {
        if (revision !== this.revision || this.cambiando()) return;
        this.disponible.set(false);
      }
    });
  }

  cambiar(activo: boolean) {
    ++this.revision;
    return this.http.put<EstadoDemo>(`${API_URL}/admin/modo-demo`, { activo }).pipe(
      tap(estado => this.aplicar(estado))
    );
  }

  cambiarSimulacion(activo: boolean) {
    ++this.revision;
    return this.http.put<EstadoDemo>(`${API_URL}/admin/modo-demo/meteorologia`, { activo }).pipe(
      tap(estado => this.aplicar(estado))
    );
  }

  private aplicar(estado: EstadoDemo): void {
    this.estado.set(estado.activo);
    this.simulacionMeteorologica.set(estado.simulacionMeteorologica ?? null);
  }

}
