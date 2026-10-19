import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/** Mide solo el grupo inferior y desactiva su anclaje si no cabe bajo el navbar. */
@Directive({ selector: '[appLateralExperiencias]', standalone: true })
export class LateralExperiencias {
  readonly permitirDesborde = input(false);

  constructor() {
    const lateral = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const ventana = lateral.ownerDocument.defaultView;
      if (!ventana) return;
      let frame = 0;
      const actualizar = () => {
        frame = 0;
        lateral.style.removeProperty('top');
        const offset = Number.parseFloat(ventana.getComputedStyle(lateral).top);
        const viewport = ventana.visualViewport?.height ?? ventana.innerHeight;
        const altura = lateral.getBoundingClientRect().height;
        const cabe = Number.isFinite(offset) && altura <= viewport - offset;
        if (this.permitirDesborde() && Number.isFinite(offset)) {
          // Si no cabe, el scroll de la página revela la parte inferior antes
          // de anclarla al borde visible; no recorta contenido ni crea otro scroll.
          lateral.style.position = '';
          lateral.style.top = `${Math.min(offset, viewport - altura)}px`;
        } else {
          lateral.style.position = cabe ? '' : 'static';
        }
      };
      const programar = () => {
        if (!frame) frame = ventana.requestAnimationFrame(actualizar);
      };
      const observer = new ResizeObserver(programar);
      observer.observe(lateral);
      const navbar = lateral.ownerDocument.getElementById('experiencias-navbar');
      if (navbar) observer.observe(navbar);
      ventana.addEventListener('resize', programar, { passive: true });
      ventana.visualViewport?.addEventListener('resize', programar, { passive: true });
      actualizar();
      destroyRef.onDestroy(() => {
        observer.disconnect();
        ventana.cancelAnimationFrame(frame);
        ventana.removeEventListener('resize', programar);
        ventana.visualViewport?.removeEventListener('resize', programar);
      });
    });
  }
}
