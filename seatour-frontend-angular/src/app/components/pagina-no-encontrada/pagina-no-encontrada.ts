import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, NgZone, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { inicioPorRol } from '../../navigation';

interface AnimacionLottie {
  isLoaded: boolean;
  destroy(): void;
  play(): void;
  pause(): void;
  setSpeed(velocidad: number): void;
  goToAndPlay(frame: number, esFrame: boolean): void;
  resize(): void;
  goToAndStop(frame: number, esFrame: boolean): void;
  addEventListener(evento: string, callback: () => void): void;
}
interface ReproductorLottie {
  loadAnimation(opciones: {
    container: HTMLElement; renderer: 'svg'; loop: boolean; autoplay: boolean;
    animationData: unknown; rendererSettings: { preserveAspectRatio: string };
  }): AnimacionLottie;
}

let reproductorPendiente: Promise<ReproductorLottie> | undefined;
function cargarReproductor(document: Document): Promise<ReproductorLottie> {
  const ventana = document.defaultView as (Window & { lottie?: ReproductorLottie }) | null;
  if (ventana?.lottie) return Promise.resolve(ventana.lottie);
  if (!ventana) return Promise.reject(new Error('Navegador no disponible'));
  return reproductorPendiente ??= new Promise<ReproductorLottie>((resolve, reject) => {
    const script = document.createElement('script');
    const tiempo = ventana.setTimeout(() => fallo(), 10000);
    const fallo = () => {
      ventana.clearTimeout(tiempo);
      script.remove();
      reject(new Error('No se pudo cargar la animación'));
    };
    script.src = '/vendor/lottie/lottie_light.min.js';
    script.async = true;
    script.onload = () => {
      ventana.clearTimeout(tiempo);
      if (ventana.lottie) resolve(ventana.lottie);
      else fallo();
    };
    script.onerror = fallo;
    document.head.append(script);
  }).catch(error => { reproductorPendiente = undefined; throw error; });
}

@Component({
  selector: 'app-pagina-no-encontrada',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './pagina-no-encontrada.html',
  styleUrl: './pagina-no-encontrada.css'
})
export class PaginaNoEncontrada {
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly lienzo = viewChild.required<ElementRef<HTMLElement>>('animacion');
  readonly falloAnimacion = signal(false);
  readonly inicio = computed(() => this.auth.estaAutenticado() ? inicioPorRol(this.auth.usuario()?.rol) : '/');

  constructor() {
    afterNextRender(() => {
      const abortar = new AbortController();
      let animacion: AnimacionLottie | undefined;
      let observer: ResizeObserver | undefined;
      const movimiento = this.document.defaultView!.matchMedia('(prefers-reduced-motion: reduce)');
      const ajustarMovimiento = () => {
        if (!animacion?.isLoaded) return;
        if (movimiento.matches) animacion?.goToAndStop(60, true);
        else if (this.document.hidden) animacion?.pause();
        else animacion?.play();
      };
      const iniciarAnimacion = () => {
        if (!animacion?.isLoaded || this.destroyRef.destroyed) return;
        animacion.setSpeed(1);
        animacion.resize();
        if (!movimiento.matches && !this.document.hidden) animacion.goToAndPlay(0, true);
        else ajustarMovimiento();
      };
      movimiento.addEventListener('change', ajustarMovimiento);
      this.document.addEventListener('visibilitychange', ajustarMovimiento);
      this.destroyRef.onDestroy(() => {
        abortar.abort();
        movimiento.removeEventListener('change', ajustarMovimiento);
        this.document.removeEventListener('visibilitychange', ajustarMovimiento);
        observer?.disconnect();
        animacion?.destroy();
      });
      void Promise.all([
        cargarReproductor(this.document),
        fetch('/animations/404-pescador.json', { signal: abortar.signal }).then(respuesta => {
          if (!respuesta.ok) throw new Error('Animación no disponible');
          return respuesta.json();
        })
      ]).then(([reproductor, datos]) => {
        if (this.destroyRef.destroyed) return;
        this.zone.runOutsideAngular(() => {
          animacion = reproductor.loadAnimation({
            container: this.lienzo().nativeElement, renderer: 'svg', loop: true,
            autoplay: false, animationData: datos,
            rendererSettings: { preserveAspectRatio: 'xMidYMid meet' }
          });
          animacion.addEventListener('DOMLoaded', iniciarAnimacion);
          animacion.addEventListener('data_failed', () => {
            if (!this.destroyRef.destroyed) this.falloAnimacion.set(true);
          });
          // animationData local puede completar su carga antes de suscribir DOMLoaded.
          if (animacion.isLoaded) iniciarAnimacion();
          observer = new ResizeObserver(() => animacion?.resize());
          observer.observe(this.lienzo().nativeElement);
        });
      }).catch(() => {
        if (!this.destroyRef.destroyed) this.falloAnimacion.set(true);
      });
    });
  }
}
