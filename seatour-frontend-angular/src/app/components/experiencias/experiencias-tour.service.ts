import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, Subscription } from 'rxjs';
import { Tours } from '../../services/tours';
import { CategoriasService } from '../../services/categorias.service';
import { ToastService } from '../../services/toast.service';
import { PublicacionExperiencia } from '../../services/experiencias/experiencias.models';
import type { RecomendacionesComponent } from '../dashboard-cliente/recomendaciones/recomendaciones';

type TourConsulta = Parameters<RecomendacionesComponent['abrirDetalle']>[0];

@Injectable()
export class ExperienciasTourService {
  readonly compartirSeleccion = signal<{ publicacion: PublicacionExperiencia; ancla: HTMLElement } | null>(null);
  readonly solicitud = signal<number | null>(null);
  readonly tour = signal<TourConsulta | null>(null);
  readonly cargando = signal(false);
  private readonly tours = inject(Tours);
  private readonly categorias = inject(CategoriasService);
  private readonly toast = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private peticion?: Subscription;

  abrir(id: number): void {
    if (!Number.isSafeInteger(id) || id <= 0) return;
    this.peticion?.unsubscribe();
    this.solicitud.set(id);
    this.tour.set(null);
    this.cargando.set(true);
    this.peticion = forkJoin({ tours: this.tours.listarActivos(), categorias: this.categorias.listarActivas() })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: datos => {
          const tour = datos.tours.find(t => t.id === id && t.activo);
          this.cargando.set(false);
          if (!tour) { this.cerrar(); this.toast.info('Este tour ya no esta disponible en Tours.'); return; }
          this.tour.set({ ...tour, categoria: datos.categorias.find(c => c.id === tour.categoriaId) ?? null,
            salidas: [], proximaSalida: null, errorSalida: false });
        },
        error: () => { this.cerrar(); this.toast.error('No se pudo cargar el tour. Vuelve a intentarlo.'); }
      });
  }
  cerrar(): void {
    this.peticion?.unsubscribe();
    this.solicitud.set(null);
    this.tour.set(null);
    this.cargando.set(false);
  }
  compartir(publicacion: PublicacionExperiencia, evento: Event): void {
    const ancla = evento.currentTarget as HTMLElement | null;
    if (!ancla) return;
    this.compartirSeleccion.update(actual => actual?.ancla === ancla ? null : { publicacion, ancla });
  }
  enlacePublicacion(publicacion: PublicacionExperiencia): string {
    const origen = this.document.defaultView?.location.origin;
    return origen ? new URL(`/experiencias/${publicacion.id}`, origen).href : '';
  }
  puedeCompartirNativo(): boolean {
    return typeof this.document.defaultView?.navigator.share === 'function';
  }
  async compartirMas(publicacion: PublicacionExperiencia): Promise<void> {
    const navigator = this.document.defaultView?.navigator;
    if (!navigator?.share) return;
    try {
      await navigator.share({ title: publicacion.tourNombre, text: publicacion.descripcion, url: this.enlacePublicacion(publicacion) });
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) this.toast.error('No se pudo compartir la experiencia.');
    }
  }
  async copiarEnlace(publicacion: PublicacionExperiencia): Promise<void> {
    const navigator = this.document.defaultView?.navigator;
    if (!navigator) return;
    const url = this.enlacePublicacion(publicacion);
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      else {
        const foco = this.document.activeElement as HTMLElement | null;
        const campo = this.document.createElement('textarea');
        campo.value = url; campo.readOnly = true;
        campo.style.cssText = 'position:fixed;left:-9999px;top:0';
        this.document.body.appendChild(campo);
        try { campo.select(); if (!this.document.execCommand('copy')) throw new Error('copy'); }
        finally { campo.remove(); foco?.focus({ preventScroll: true }); }
      }
      this.toast.success('Enlace copiado.');
    } catch { this.toast.error('No se pudo copiar el enlace. Vuelve a intentarlo.'); }
  }
}
