import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { finalize, timeout } from 'rxjs';
import { AuthService } from './auth.service';
import { ModoDemoService } from './modo-demo.service';
import { NotificacionesService } from './notificaciones.service';

/** Un único estado, obtenido mediante el contrato existente del modo demo. Sin sondeo propio. */
@Injectable({ providedIn: 'root' })
export class SimulacionMeteorologicaService {
  private readonly demo = inject(ModoDemoService);
  private readonly auth = inject(AuthService);
  private readonly avisos = inject(NotificacionesService);
  readonly disponible = computed(() => this.auth.usuario()?.rol === 'ADMIN' && this.demo.disponible() && this.demo.activo());
  readonly estado = this.demo.simulacionMeteorologica.asReadonly();
  readonly activa = computed(() => this.demo.activo() && this.estado()?.activa === true);
  readonly ocupada = signal(false);
  readonly mensaje = signal('');
  // El conteo cambia sin invalidar las evaluaciones. Solo los cambios de escenario lo hacen.
  readonly revision = computed(() => `${this.demo.activo()}:${this.activa()}:${this.estado()?.escenarioId ?? ''}`);

  constructor() {
    effect(() => {
      this.revision();
      untracked(() => {
        const id = this.auth.usuario()?.id;
        if (id && this.auth.usuario()?.rol === 'ADMIN') this.avisos.solicitarRefrescoContador(id);
      });
    });
  }

  cambiar(activa: boolean): void {
    if (this.auth.usuario()?.rol !== 'ADMIN' || this.ocupada() || this.demo.cambiando()) return;
    if (activa && !this.disponible()) return;
    this.ocupada.set(true);
    this.demo.cambiando.set(true);
    this.mensaje.set('');
    this.demo.cambiarSimulacion(activa).pipe(timeout(30_000), finalize(() => {
      this.ocupada.set(false);
      this.demo.cambiando.set(false);
    })).subscribe({
      next: () => this.mensaje.set(activa ? 'Simulación activada.' : 'Simulación desactivada y avisos simulados retirados.'),
      error: () => {
        this.demo.cambiando.set(false);
        this.demo.consultar();
        this.mensaje.set('No se pudo confirmar el cambio. Comprueba el estado antes de reintentar.');
      }
    });
  }

  actualizarDespuesDeSalida(): void {
    if (this.auth.usuario()?.rol !== 'ADMIN' || !this.activa()) return;
    this.demo.consultar();
    const id = this.auth.usuario()?.id;
    if (id) this.avisos.solicitarRefrescoContador(id);
  }
}
