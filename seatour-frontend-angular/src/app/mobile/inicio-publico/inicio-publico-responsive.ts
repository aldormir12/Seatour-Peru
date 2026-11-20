import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, inject, signal } from '@angular/core';
import { Inicio } from '../../components/inicio/inicio';
import { InicioPublicoMobile } from './inicio-publico-mobile';

@Component({
  selector: 'app-inicio-publico-responsive',
  standalone: true,
  imports: [Inicio, InicioPublicoMobile],
  styleUrl: './inicio-publico-responsive.scss',
  template: `
    @if (esMovil() === true) {
      <app-inicio-publico-mobile />
    } @else if (esMovil() === false) {
      <app-inicio />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InicioPublicoResponsive {
  // Nunca montar escritorio como respaldo mientras se desconoce el viewport:
  // su video con preload="auto" podria descargarse antes de ocultarlo.
  readonly esMovil = signal<boolean | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const consulta = window.matchMedia('(width < 1024px)');
    const actualizar = () => this.esMovil.set(consulta.matches);
    actualizar();
    consulta.addEventListener('change', actualizar);
    destroyRef.onDestroy(() => consulta.removeEventListener('change', actualizar));
  }
}
