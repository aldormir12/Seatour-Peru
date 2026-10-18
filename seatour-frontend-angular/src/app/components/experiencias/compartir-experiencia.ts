import { afterEveryRender, afterNextRender, Component, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { ExperienciasTourService } from './experiencias-tour.service';

@Component({
  selector: 'app-compartir-experiencia', standalone: true,
  templateUrl: './compartir-experiencia.html', styleUrl: './compartir-experiencia.css'
})
export class CompartirExperiencia {
  readonly acciones = inject(ExperienciasTourService);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly destroyRef = inject(DestroyRef);
  private ancla: HTMLElement | null = null;

  constructor() {
    afterEveryRender(() => {
      const seleccion = this.acciones.compartirSeleccion();
      const panel = this.panel().nativeElement;
      if (!seleccion) { if (panel.matches(':popover-open')) panel.hidePopover(); this.ancla = null; return; }
      const nueva = this.ancla !== seleccion.ancla;
      this.ancla = seleccion.ancla;
      if (!panel.matches(':popover-open')) panel.showPopover();
      this.posicionar();
      if (nueva) panel.querySelector<HTMLElement>('[data-foco-inicial]')?.focus({ preventScroll: true });
    });
    afterNextRender(() => {
      const ventana = this.panel().nativeElement.ownerDocument.defaultView;
      if (!ventana) return;
      let frame = 0;
      const actualizar = () => {
        if (!frame) frame = ventana.requestAnimationFrame(() => { frame = 0; this.posicionar(); });
      };
      ventana.addEventListener('scroll', actualizar, { passive: true, capture: true });
      ventana.addEventListener('resize', actualizar, { passive: true });
      ventana.visualViewport?.addEventListener('resize', actualizar);
      this.destroyRef.onDestroy(() => {
        ventana.cancelAnimationFrame(frame);
        ventana.removeEventListener('scroll', actualizar, true);
        ventana.removeEventListener('resize', actualizar);
        ventana.visualViewport?.removeEventListener('resize', actualizar);
        this.acciones.compartirSeleccion.set(null);
      });
    });
  }
  private posicionar(): void {
    const panel = this.panel().nativeElement;
    const ancla = this.acciones.compartirSeleccion()?.ancla;
    const ventana = panel.ownerDocument.defaultView;
    if (!ancla || !ventana || !panel.matches(':popover-open')) return;
    const rect = ancla.getBoundingClientRect();
    if (!ancla.isConnected || rect.bottom < 0 || rect.top > ventana.innerHeight) { this.cerrar(); return; }
    const altoVentana = ventana.visualViewport?.height ?? ventana.innerHeight;
    const ancho = panel.offsetWidth;
    const alto = panel.offsetHeight;
    const debajo = rect.bottom + 10;
    const top = debajo + alto <= altoVentana - 12 ? debajo : rect.top - alto - 10;
    panel.style.left = `${Math.max(12, Math.min(rect.left, ventana.innerWidth - ancho - 12))}px`;
    panel.style.top = `${Math.max(12, Math.min(top, altoVentana - alto - 12))}px`;
  }
  sincronizar(): void {
    if (!this.panel().nativeElement.matches(':popover-open')) this.acciones.compartirSeleccion.set(null);
  }
  cerrar(): void {
    const ancla = this.ancla;
    this.panel().nativeElement.hidePopover();
    this.acciones.compartirSeleccion.set(null);
    ancla?.focus({ preventScroll: true });
  }
  escape(evento: Event): void {
    evento.preventDefault(); evento.stopPropagation(); this.cerrar();
  }
  whatsapp(url: string, nombre: string): string {
    return `https://wa.me/?text=${encodeURIComponent(nombre + ' ' + url)}`;
  }
  facebook(url: string): string {
    return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
  }
}
