import { isPlatformBrowser } from '@angular/common';
import { afterNextRender, DestroyRef, Directive, ElementRef, inject, Injector, PLATFORM_ID } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterOutlet } from '@angular/router';

/** Entrada compartida de las páginas; no mueve layouts, fondos ni navbar. */
@Directive({ selector: 'router-outlet[appEntradaSeccion]', standalone: true })
export class EntradaSeccion {
  private readonly outlet = inject(RouterOutlet, { self: true });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private animations: Animation[] = [];
  private activacion = 0;

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const movimientoReducido = window.matchMedia('(prefers-reduced-motion: reduce)');
    const cancelar = () => { this.animations.forEach(animation => animation.cancel()); this.animations = []; };
    const cambiarPreferencia = () => { if (movimientoReducido.matches) cancelar(); };
    movimientoReducido.addEventListener('change', cambiarPreferencia);
    this.outlet.activateEvents.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      cancelar();
      const activacion = ++this.activacion;
      if (movimientoReducido.matches || !this.outlet.activatedRoute.snapshot.data['entradaSeccion']) return;
      // RouterOutlet inserta el host de la página inmediatamente después de su elemento.
      const pagina = this.element.nativeElement.nextElementSibling;
      if (!(pagina instanceof HTMLElement)) return;
      // Esperar al render permite seleccionar contenido sin animar su fondo/hero.
      afterNextRender(() => {
        if (this.destroyRef.destroyed || activacion !== this.activacion || !pagina.isConnected || movimientoReducido.matches) return;
        const marcados = Array.from(pagina.querySelectorAll<HTMLElement>('[data-entrada-seccion]'));
        // Explicit regions keep persistent navigation, media and scroll reveals outside.
        const objetivos = (marcados.length ? marcados : [pagina]).filter(objetivo =>
          !objetivo.closest('[appScrollReveal]') && typeof objetivo.animate === 'function');
        this.animations = objetivos.map(objetivo => {
          const animation = objetivo.animate([
            { opacity: 0, translate: '0 10px' },
            { opacity: 1, translate: 'none' }
          ], { duration: 320, easing: 'cubic-bezier(.22, 1, .36, 1)' });
          // Sin fill persistente: no deja un contexto transformado para diálogos o sticky.
          animation.onfinish = () => animation.cancel();
          return animation;
        });
      }, { injector: this.injector });
    });
    this.outlet.deactivateEvents.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => { this.activacion++; cancelar(); });
    this.destroyRef.onDestroy(() => {
      cancelar();
      movimientoReducido.removeEventListener('change', cambiarPreferencia);
    });
  }
}
