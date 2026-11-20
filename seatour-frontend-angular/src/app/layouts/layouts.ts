import { Component, computed, effect, forwardRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { ReservasNav } from '../components/reservas/reservas-nav';
import { EntradaSeccion } from '../directives/entrada-seccion';
import { PERFIL_CLIENTE_PORT, PerfilClientePort } from '../mobile/dashboard-cliente/perfil-cliente-port';
import { CABECERA_CLIENTE_PORT, CabeceraClientePort } from '../mobile/dashboard-cliente/cabecera-cliente-port';

@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, EntradaSeccion],
  template: '<router-outlet appEntradaSeccion />'
})
export class PublicLayout {}

@Component({
  selector: 'app-private-layout',
  styleUrl: './private-layout.mobile.scss',
  host: { '[class.cliente-microinteracciones]': 'esCliente' },
  providers: [
    { provide: PERFIL_CLIENTE_PORT, useExisting: forwardRef(() => PrivateLayout) },
    { provide: CABECERA_CLIENTE_PORT, useExisting: forwardRef(() => PrivateLayout) }
  ],
  imports: [RouterOutlet, ReservasNav],
  template: '<app-reservas-nav [cabeceraExterna]="cabeceraExterna()" /><router-outlet />'
})
export class PrivateLayout implements PerfilClientePort, CabeceraClientePort {
  private readonly reservasNav = viewChild(ReservasNav);

  abrirPerfil(): void {
    this.reservasNav()?.abrirPerfil();
  }

  get esCliente(): boolean { return this.auth.usuario()?.rol === 'CLIENTE'; }
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly rutaActual = toSignal(this.router.events.pipe(
    filter((evento): evento is NavigationEnd => evento instanceof NavigationEnd),
    map(evento => evento.urlAfterRedirects)
  ), { initialValue: this.router.url });
  private readonly cabeceraSolicitada = signal(false);
  readonly cabeceraExterna = computed(() => this.esCliente && this.cabeceraSolicitada()
    && this.rutaActual().split(/[?#]/)[0] === '/app/dashboard');
  readonly noLeidas = computed(() => this.reservasNav()?.noLeidas() ?? 0);
  readonly notificacionesAbiertas = computed(() => this.reservasNav()?.notificacionesAbiertas() ?? false);
  readonly guardandoLectura = computed(() => this.reservasNav()?.guardandoLectura() ?? false);

  solicitarCabeceraExterna(activa: boolean): void {
    this.cabeceraSolicitada.set(activa);
  }

  alternarNotificaciones(disparador: HTMLButtonElement): void {
    if (this.cabeceraExterna()) this.reservasNav()?.alternarNotificacionesDesde(disparador);
  }

  constructor() {
    effect(() => {
      if (!this.auth.usuario()) {
        void this.router.navigate(['/login'], {
          queryParams: {
            returnUrl: this.router.url,
            sesion: 'expirada'
          }
        });
      }
    });
  }
}

@Component({
  selector: 'app-role-layout',
  imports: [RouterOutlet, EntradaSeccion],
  template: '<router-outlet appEntradaSeccion />'
})
export class RoleLayout {}
