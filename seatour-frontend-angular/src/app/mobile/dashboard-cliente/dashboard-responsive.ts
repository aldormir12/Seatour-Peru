import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, inject, signal } from '@angular/core';
import { DashboardClienteComponent } from '../../components/dashboard-cliente/dashboard-cliente';
import { DashboardMobile as DashboardMobileComponent } from './dashboard-mobile';

/** Conserva la ruta y monta únicamente el dashboard correspondiente al viewport. */
@Component({
  selector: 'app-dashboard-cliente-responsive',
  standalone: true,
  imports: [DashboardClienteComponent, DashboardMobileComponent],
  template: `
    @if (esMovil() === true) {
      <app-dashboard-mobile />
    } @else if (esMovil() === false) {
      <app-dashboard-cliente />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DashboardClienteResponsiveComponent {
  // Sin viewport de navegador no se monta ninguna vista ni se inician sus consultas.
  readonly esMovil = signal<boolean | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

    const consulta = window.matchMedia('(width < 1024px)');
    const actualizar = () => {
      this.esMovil.set(consulta.matches);
    };
    this.esMovil.set(consulta.matches);
    consulta.addEventListener('change', actualizar);
    destroyRef.onDestroy(() => {
      consulta.removeEventListener('change', actualizar);
    });
  }
}
