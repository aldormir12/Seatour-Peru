import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterOutlet } from '@angular/router';
import type { OutputRefSubscription } from '@angular/core';
import { AdminModeracion } from './admin-moderacion';
import type { AdminModeracionDetalle } from './admin-moderacion-detalle';
import { ConfirmacionService } from '../../services/confirmacion.service';
import { NgTemplateOutlet } from '@angular/common';

@Component({
  selector: 'app-admin-moderacion-contenedor',
  standalone: true,
  imports: [AdminModeracion, RouterOutlet, NgTemplateOutlet],
  templateUrl: './admin-moderacion-contenedor.html',
  styleUrl: './admin-moderacion-contenedor.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminModeracionContenedor {
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly bandeja = viewChild(AdminModeracion);
  private readonly maestro = viewChild<ElementRef<HTMLElement>>('maestro');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly cierre = viewChild<ElementRef<HTMLButtonElement>>('cierre');
  private retorno: HTMLElement | null = null;
  private detalle?: AdminModeracionDetalle;
  private cambios?: OutputRefSubscription;
  private navegacion?: OutputRefSubscription;
  readonly abierto = signal(false);
  readonly detalleActivo = signal<AdminModeracionDetalle | null>(null);
  readonly estrecho = signal(false);

  constructor() {
    const media = window.matchMedia('(max-width: 767px)');
    const actualizar = () => this.estrecho.set(media.matches);
    actualizar();
    media.addEventListener('change', actualizar);
    inject(DestroyRef).onDestroy(() => {
      media.removeEventListener('change', actualizar);
      this.cambios?.unsubscribe();
      this.navegacion?.unsubscribe();
    });
  }

  recordarEnlace(evento: Event): void {
    const enlace = evento.target instanceof Element ? evento.target.closest<HTMLElement>('[data-incidente-enlace]') : null;
    if (enlace) this.retorno = enlace;
  }

  activar(componente: unknown): void {
    this.detalle = componente as AdminModeracionDetalle;
    this.detalleActivo.set(this.detalle);
    this.cambios?.unsubscribe();
    this.cambios = this.detalle.actualizado.subscribe(() => this.bandeja()?.actualizar());
    this.navegacion?.unsubscribe();
    this.navegacion = this.detalle.incidenteCambiado.subscribe(() => this.enfocarPanel());
    if (!this.retorno && document.activeElement instanceof HTMLElement && this.maestro()?.nativeElement.contains(document.activeElement)) {
      this.retorno = document.activeElement;
    }
    this.abierto.set(true);
    this.enfocarPanel();
  }

  private enfocarPanel(): void {
    requestAnimationFrame(() => {
      if (!this.abierto()) return;
      const cuerpo = this.panel()?.nativeElement.querySelector('.moderacion-panel-cuerpo');
      if (cuerpo) cuerpo.scrollTop = 0;
      this.cierre()?.nativeElement.focus({ preventScroll: true });
    });
  }

  desactivar(): void {
    this.cambios?.unsubscribe();
    this.navegacion?.unsubscribe();
    this.detalle = undefined;
    this.detalleActivo.set(null);
    this.abierto.set(false);
    // Esperar a que Angular retire inert antes de devolver el foco, sin mover el scroll.
    requestAnimationFrame(() => {
      if (this.abierto()) return;
      const destino = this.retorno?.isConnected ? this.retorno : this.maestro()?.nativeElement.querySelector<HTMLElement>('h1');
      destino?.focus({ preventScroll: true });
      this.retorno = null;
    });
  }

  cerrar(): void {
    if (this.confirmacion.solicitud() || !this.detalle?.puedeSalir()) return;
    void this.router.navigate(['/app/admin/moderacion'], { queryParams: this.ruta.snapshot.queryParams });
  }

  salidaBloqueada(): boolean {
    return !!this.confirmacion.solicitud() || (this.detalle !== undefined && !this.detalle.puedeSalir());
  }

  @HostListener('document:keydown', ['$event'])
  teclado(evento: Event): void {
    if (!(evento instanceof KeyboardEvent)) return;
    if (!this.abierto() || this.confirmacion.solicitud() || document.querySelector('dialog[open]')) return;
    if (evento.key === 'Escape' && !evento.defaultPrevented) {
      evento.preventDefault();
      if (this.detalle?.accionSeleccionada()) this.detalle.cancelarAccion();
      else this.cerrar();
    }
    if (evento.key !== 'Tab' || !this.estrecho()) return;
    const controles = Array.from(this.panel()?.nativeElement.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]'
    ) ?? []).filter(elemento => elemento.getClientRects().length > 0);
    const primero = controles[0], ultimo = controles[controles.length - 1];
    if (evento.shiftKey && document.activeElement === primero) { evento.preventDefault(); ultimo?.focus(); }
    else if (!evento.shiftKey && document.activeElement === ultimo) { evento.preventDefault(); primero?.focus(); }
  }
}
