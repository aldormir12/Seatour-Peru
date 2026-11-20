import { Component, DestroyRef, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Resena, ResenasService } from '../../services/resenas.service';
import { AuthService } from '../../services/auth.service';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { CalificarReserva } from './calificar-reserva';
import { Tour } from '../../services/tours';
@Component({
  selector: 'app-resenas-tour', imports: [DatePipe, DecimalPipe, CalificarReserva],
  template: `
    @if (!soloModal()) {
    <div class="review-card-summary">
      <button type="button" (click)="abrir(); $event.stopPropagation()"
        [class.review-unrated]="cantidad() === 0" aria-haspopup="dialog">
        @if (cantidad() > 0) {
          <span class="review-summary-star" aria-hidden="true">★</span>
          <span>{{ promedio() | number:'1.1-1' }} · {{ cantidad() }} {{ cantidad() === 1 ? 'reseña' : 'reseñas' }}</span>
        } @else {
          Sin valoraciones
        }
      </button>
    </div>
    }
    <dialog #modal class="review-dialog" aria-label="Reseñas del tour"
      (click)="$event.target === modal && cerrar()" (cancel)="$event.preventDefault(); cerrar()">
      <div class="review-body">
        <button type="button" class="review-close" aria-label="Cerrar reseñas" (click)="cerrar()" [disabled]="eliminando()">×</button>
        <span class="review-eyebrow">SEATOUR · OPINIONES</span><h2>{{ tour().nombre }}</h2>
        <p class="review-average">★ {{ promedio() === null ? '—' : (promedio() | number:'1.1-2') }} <small>({{ cantidad() }} reseñas)</small></p>
        @if (cargando()) { <p role="status">Cargando reseñas…</p> }
        @else if (error()) { <p class="review-error" role="alert">{{ error() }}</p><button type="button" class="rate-button" (click)="cargar()">Reintentar</button> }
        @else if (tieneResenas) {
          @for (resena of ordenadas(); track resena.id) {
            <article class="review-item" [class.review-item-own]="esPropia(resena)"
              [class.review-item-highlight]="esPropia(resena) && reservaDestacada() === resena.reservaId">
              <div class="review-item-heading">
                <div class="review-author">{{ resena.clienteNombre }}
                  @if (esPropia(resena)) { <span class="review-own-label">Tu reseña</span> }
                </div>
                @if (esPropia(resena)) {
                  <div class="review-menu">
                    <button type="button" class="review-menu-toggle" aria-label="Opciones de tu reseña"
                      [attr.aria-expanded]="menu() === resena.id" [disabled]="eliminando()"
                      (click)="menu.set(menu() === resena.id ? null : resena.id)">⋯</button>
                    @if (menu() === resena.id) {
                      <div class="review-menu-options">
                        <button type="button" (click)="editar(resena)">Editar</button>
                        <button type="button" (click)="confirmar.set(resena); menu.set(null)">Eliminar</button>
                      </div>
                    }
                  </div>
                }
              </div>
              <strong>★ {{ resena.puntuacion }} / 5</strong>
              <time>{{ resena.creadaEn | date:'dd/MM/yyyy, HH:mm':'-0500' }}</time>
              @if (resena.comentario) { <p>{{ resena.comentario }}</p> }
              @if (confirmar()?.id === resena.id) {
                <div class="review-confirm" role="group" aria-label="Confirmar eliminación de tu reseña">
                  <p>¿Eliminar tu reseña? Podrás volver a calificar esta reserva si cumple los requisitos.</p>
                  <button type="button" class="rate-button" [disabled]="eliminando()" (click)="eliminar(resena)">{{ eliminando() ? 'Eliminando…' : 'Sí, eliminar' }}</button>
                  <button type="button" class="review-own-link" [disabled]="eliminando()" (click)="confirmar.set(null)">Cancelar</button>
                </div>
              }
            </article>
          }
        } @else { <p>Aún no hay reseñas para este tour.</p> }
        @if (errorAccion()) { <p class="review-error" role="alert">{{ errorAccion() }}</p> }
      </div>
    </dialog>
    @if (reservaEdicion(); as reserva) {
      <app-calificar-reserva [reserva]="reserva" [modoEdicion]="true" [automatico]="true"
        (guardada)="cargar()" (cerrado)="editando.set(null)" />
    }
  `, styleUrl: './resenas.css'
})
export class ResenasTour {
  readonly tour = input.required<Pick<Tour, 'id' | 'nombre' | 'promedioEstrellas' | 'cantidadResenas'>>();
  readonly soloModal = input(false);
  readonly reservaDestacada = input<number | null>(null);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ResenasService);
  private readonly destroy = inject(DestroyRef);
  private readonly modal = viewChild<ElementRef<HTMLDialogElement>>('modal');
  readonly resumen = computed(() => this.api.resumenes()[this.tour().id]);
  readonly menu = signal<number | null>(null);
  readonly confirmar = signal<Resena | null>(null);
  readonly editando = signal<Resena | null>(null);
  readonly eliminando = signal(false);
  readonly errorAccion = signal('');
  readonly ordenadas = computed(() => [...(this.resumen()?.resenas ?? [])].sort((a, b) =>
    Number(this.esPropia(b)) - Number(this.esPropia(a))
    || Number(b.reservaId === this.reservaDestacada()) - Number(a.reservaId === this.reservaDestacada())
    || Date.parse(b.creadaEn) - Date.parse(a.creadaEn) || b.id - a.id));
  readonly reservaEdicion = computed(() => {
    const resena = this.editando();
    return resena ? { id: resena.reservaId, tourNombre: this.tour().nombre, resena,
      clienteId: resena.clienteId, estado: 'CONFIRMADA' as const, estadoSalida: 'COMPLETADA' as const } : null;
  });
  esPropia(resena: Resena): boolean {
    return this.auth.usuario()?.rol === 'CLIENTE' && resena.clienteId === this.auth.usuario()?.id;
  }
  editar(resena: Resena): void {
    if (!this.esPropia(resena) || this.eliminando()) return;
    this.menu.set(null); this.confirmar.set(null); this.errorAccion.set('');
    this.editando.set(resena);
  }
  eliminar(resena: Resena): void {
    if (!this.esPropia(resena) || this.eliminando() || this.confirmar()?.id !== resena.id) return;
    this.eliminando.set(true); this.errorAccion.set('');
    this.api.eliminar(resena).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        this.eliminando.set(false); this.confirmar.set(null);
        this.api.listar(this.tour().id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
          error: () => this.errorAccion.set('Tu reseña se eliminó. No se pudo actualizar el resumen; vuelve a abrir las reseñas.')
        });
      },
      error: error => { this.eliminando.set(false); this.errorAccion.set(errorExperiencias(error)); }
    });
  }
  get tieneResenas(): boolean {
    return (this.resumen()?.resenas?.length ?? 0) > 0;
  }
  readonly promedio = computed(() => this.resumen() ? this.resumen()!.promedio : this.tour().promedioEstrellas ?? null);
  readonly cantidad = computed(() => this.resumen()?.cantidad ?? this.tour().cantidadResenas ?? 0);
  readonly cargando = signal(false); readonly error = signal('');
  abrir(): void { this.menu.set(null); this.confirmar.set(null); this.errorAccion.set(''); this.modal()?.nativeElement.showModal(); this.cargar(); }
  cerrar(): void { if (!this.eliminando()) this.modal()?.nativeElement.close(); }
  cargar(): void {
    if (this.cargando()) return;
    this.cargando.set(true); this.error.set('');
    this.api.listar(this.tour().id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => this.cargando.set(false),
      error: () => { this.cargando.set(false); this.error.set('No se pudieron cargar las reseñas. Inténtalo nuevamente.'); }
    });
  }
}
