import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input, NgZone, numberAttribute } from '@angular/core';

/** Measures an existing active item; never intercepts clicks or changes selection. */
@Directive({ selector: '[appIndicadorSeleccion]', standalone: true })
export class IndicadorSeleccion {
  readonly appIndicadorSeleccion = input('[aria-selected="true"]');
  readonly indicadorMargen = input(0, { transform: numberAttribute });
  readonly indicadorGrosor = input(3, { transform: numberAttribute });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    const zone = inject(NgZone);
    afterNextRender(() => zone.runOutsideAngular(() => {
      if (typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
      let frame = 0;
      const medir = () => {
        frame = 0;
        const activo = host.querySelector<HTMLElement>(this.appIndicadorSeleccion());
        if (!activo || !activo.getClientRects().length) {
          if (host.classList.contains('motion-indicador')) host.classList.remove('motion-indicador');
          return;
        }
        const margen = Math.max(0, this.indicadorMargen());
        // Layout offsets ignore button press scales and route-entry transforms.
        host.style.setProperty('--motion-indicador-x', `${activo.offsetLeft + margen}px`);
        host.style.setProperty('--motion-indicador-y', `${activo.offsetTop + activo.offsetHeight - this.indicadorGrosor()}px`);
        host.style.setProperty('--motion-indicador-grosor', `${this.indicadorGrosor()}px`);
        host.style.setProperty('--motion-indicador-ancho', `${Math.max(0, activo.offsetWidth - margen * 2)}px`);
        if (!host.classList.contains('motion-indicador')) host.classList.add('motion-indicador');
      };
      const programar = () => { if (!frame) frame = requestAnimationFrame(medir); };
      const cambios = new MutationObserver(programar);
      cambios.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'aria-pressed', 'class'] });
      const medidas = new ResizeObserver(programar);
      medidas.observe(host);
      // Font loading can resize labels without changing the outer group's size.
      for (const item of host.children) medidas.observe(item);
      medir();
      destroy.onDestroy(() => { cambios.disconnect(); medidas.disconnect(); cancelAnimationFrame(frame); });
    }));
  }
}
