import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable } from '@angular/core';

/** Presentation only: it never sends or changes a reaction. */
@Injectable({ providedIn: 'root' })
export class CorazonVueloService {
  private readonly document = inject(DOCUMENT);
  private secuencia = 0;
  private readonly activos = new Set<{ propietario: object; cancelar: () => void }>();

  constructor() { inject(DestroyRef).onDestroy(() => this.cancelar()); }

  cancelar(propietario?: object): void {
    for (const vuelo of this.activos) {
      if (!propietario || vuelo.propietario === propietario) vuelo.cancelar();
    }
  }

  volar(propietario: object, fuente: HTMLElement, punto: { x: number; y: number }, destino: HTMLElement | null, llegada: () => void): void {
    const ventana = this.document.defaultView;
    if (!ventana || !fuente.isConnected || !destino?.isConnected) return;
    const origen = fuente.getBoundingClientRect();
    const objetivo = destino.querySelector('svg')?.getBoundingClientRect() ?? destino.getBoundingClientRect();
    if (!origen.width || !origen.height || !objetivo.width || !objetivo.height) return;
    const x = origen.left + punto.x;
    const y = origen.top + punto.y;
    const dx = objetivo.left + objetivo.width / 2 - x;
    const dy = objetivo.top + objetivo.height / 2 - y;
    const tamano = Math.min(112, Math.max(80, ventana.innerWidth * .18));
    const escala = Math.min(objetivo.width, objetivo.height) / tamano;
    const id = `seatour-corazon-${++this.secuencia}`;
    const colores = this.secuencia % 2
      ? ['#FFAC55', '#FF6257', '#EF2258'] : ['#B879FF', '#E349CC', '#FF699A'];
    const ns = 'http://www.w3.org/2000/svg';
    const capa = this.document.createElement('div');
    capa.id = `${id}-capa`;
    capa.setAttribute('aria-hidden', 'true');
    // Clip moving hearts to the viewport without extending the page's scroll area.
    Object.assign(capa.style, {
      position: 'fixed', inset: '0', width: '100%', height: '100%',
      minWidth: '0', minHeight: '0', maxWidth: 'none', maxHeight: 'none',
      margin: '0', padding: '0', border: '0', background: 'transparent',
      overflow: 'hidden', pointerEvents: 'none', zIndex: '2147483647'
    });
    const estilo = this.document.createElement('style');
    // Backdrops don't inherit pointer-events from the originating element.
    estilo.textContent = `#${capa.id}::backdrop{background:transparent;pointer-events:none;}`;
    capa.append(estilo);
    const svg = this.document.createElementNS(ns, 'svg');
    if (typeof svg.animate !== 'function') return;
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('focusable', 'false');
    svg.style.cssText = `position:absolute;left:${x - tamano / 2}px;top:${y - tamano / 2}px;width:${tamano}px;height:${tamano}px;overflow:visible;pointer-events:none;transform-origin:center;opacity:0;filter:drop-shadow(0 3px 6px #0003);`;
    const defs = this.document.createElementNS(ns, 'defs');
    const degradado = this.document.createElementNS(ns, 'linearGradient');
    degradado.setAttribute('id', id);
    degradado.setAttribute('x1', '0%'); degradado.setAttribute('y1', '0%');
    degradado.setAttribute('x2', '100%'); degradado.setAttribute('y2', '100%');
    colores.forEach((color, indice) => {
      const stop = this.document.createElementNS(ns, 'stop');
      stop.setAttribute('offset', `${indice * 50}%`); stop.setAttribute('stop-color', color);
      degradado.append(stop);
    });
    defs.append(degradado);
    const forma = this.document.createElementNS(ns, 'path');
    forma.setAttribute('fill', `url(#${id})`);
    forma.setAttribute('d', 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z');
    svg.append(defs, forma); capa.append(svg);
    this.document.body.append(capa);
    // The native top layer escapes photo clipping, transformed ancestors and modal stacks.
    if (typeof capa.showPopover === 'function') {
      capa.setAttribute('popover', 'manual');
      try { capa.showPopover(); } catch { capa.removeAttribute('popover'); }
    }
    const movimiento = ventana.matchMedia('(prefers-reduced-motion: reduce)');
    const reducido = movimiento.matches;
    const animacion = svg.animate(reducido ? [
      { opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 0 }
    ] : [
      { opacity: 0, transform: 'translate(0,0) scale(.35) rotate(0deg)', offset: 0 },
      { opacity: 1, transform: 'translate(0,0) scale(1) rotate(0deg)', offset: .2 },
      { opacity: 1, transform: 'translate(0,-22px) scale(1.03) rotate(-8deg)', offset: .4 },
      { opacity: 1, transform: `translate(${dx * .5}px,${dy * .5 - 18}px) scale(.65) rotate(-4deg)`, offset: .68 },
      { opacity: 1, transform: `translate(${dx}px,${dy}px) scale(${escala}) rotate(0deg)`, offset: .92 },
      { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(${escala}) rotate(0deg)`, offset: 1 }
    ], { duration: reducido ? 180 : 1200, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' });
    let eliminado = false;
    const limpiar = () => {
      if (eliminado) return;
      eliminado = true;
      animacion.onfinish = null;
      animacion.cancel();
      clearTimeout(respaldo);
      this.document.removeEventListener('scroll', limpiar, true);
      this.document.removeEventListener('visibilitychange', alOcultar);
      ventana.removeEventListener('resize', limpiar);
      movimiento.removeEventListener('change', limpiar);
      capa.remove();
      this.activos.delete(vuelo);
    };
    const alOcultar = () => { if (this.document.hidden) limpiar(); };
    const respaldo = setTimeout(limpiar, 1500);
    const vuelo = { propietario, cancelar: limpiar };
    this.activos.add(vuelo);
    this.document.addEventListener('scroll', limpiar, { capture: true, passive: true });
    this.document.addEventListener('visibilitychange', alOcultar);
    ventana.addEventListener('resize', limpiar, { passive: true });
    movimiento.addEventListener('change', limpiar);
    animacion.onfinish = () => {
      const conectado = fuente.isConnected && destino.isConnected;
      limpiar();
      if (conectado && !reducido) llegada();
    };
  }
}
