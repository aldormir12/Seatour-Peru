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
      <app-inicio [reproducirVideo]="reproducirVideo()" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InicioPublicoResponsive {
  // Nunca montar escritorio como respaldo mientras se desconoce el viewport:
  // su video con preload="auto" podria descargarse antes de ocultarlo.
  readonly esMovil = signal<boolean | null>(null);
  readonly reproducirVideo = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const consulta = window.matchMedia('(width < 1024px)');
    this.esMovil.set(consulta.matches);
    try {
      const primeraVisita = sessionStorage.getItem('seatour_portada_visitada') !== '1';
      sessionStorage.setItem('seatour_portada_visitada', '1');
      this.reproducirVideo.set(primeraVisita && !consulta.matches);
    } catch {
      // Sin almacenamiento de sesión, usar la imagen y evitar repeticiones.
    }
    const actualizar = () => {
      // Cambiar de viewport no debe iniciar otra reproducción en esta visita.
      this.reproducirVideo.set(false);
      this.esMovil.set(consulta.matches);
    };
    consulta.addEventListener('change', actualizar);
    destroyRef.onDestroy(() => consulta.removeEventListener('change', actualizar));
  }
}
