import { afterNextRender, afterRenderEffect, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/** Opt-in result regions: reserve their last loaded height, without delaying data. */
@Directive({ selector: '[appContenidoCarga]', standalone: true })
export class ContenidoCarga {
  readonly appContenidoCarga = input.required<boolean>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    let altura = 0;
    let cargando = false;
    let animacion: Animation | undefined;
    const minimoOriginal = host.style.minHeight;
    const medir = () => {
      if (!cargando && host.getClientRects().length) {
        const estilo = getComputedStyle(host);
        const descuento = estilo.boxSizing === 'border-box' ? 0
          : parseFloat(estilo.paddingTop) + parseFloat(estilo.paddingBottom)
            + parseFloat(estilo.borderTopWidth) + parseFloat(estilo.borderBottomWidth);
        altura = Math.max(0, host.offsetHeight - descuento);
      }
    };
    afterRenderEffect(() => {
      const pendiente = this.appContenidoCarga();
      animacion?.cancel();
      if (pendiente) {
        cargando = true;
        if (altura) host.style.minHeight = `${altura}px`;
        return;
      }
      host.style.minHeight = minimoOriginal;
      const estabaCargando = cargando;
      cargando = false;
      medir();
      // No movement of cards, no nested route/reveal animation, no open checkout.
      const enEntrada = host.closest('[data-entrada-seccion]')?.getAnimations?.().length;
      const visible = host.getBoundingClientRect();
      if (estabaCargando && !enEntrada && visible.top < window.innerHeight && visible.bottom > 0
        && !host.querySelector('dialog[open]') && typeof host.animate === 'function'
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        animacion = host.animate([{ opacity: .65 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
        animacion.onfinish = () => animacion?.cancel();
      }
    });
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const medidas = new ResizeObserver(medir);
      medidas.observe(host);
      destroy.onDestroy(() => medidas.disconnect());
    });
    destroy.onDestroy(() => { animacion?.cancel(); host.style.minHeight = minimoOriginal; });
  }
}
