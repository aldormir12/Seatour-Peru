import { Component, effect, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { ReservasNav } from '../components/reservas/reservas-nav';
import { EntradaSeccion } from '../directives/entrada-seccion';

@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, EntradaSeccion],
  template: '<router-outlet appEntradaSeccion />'
})
export class PublicLayout {}

@Component({
  selector: 'app-private-layout',
  host: { '[class.cliente-microinteracciones]': 'esCliente' },
  imports: [RouterOutlet, ReservasNav],
  template: '<app-reservas-nav /><router-outlet />'
})
export class PrivateLayout {
  get esCliente(): boolean { return this.auth.usuario()?.rol === 'CLIENTE'; }
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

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
