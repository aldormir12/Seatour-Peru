import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Reserva, ReservasService } from '../../services/reservas.service';
import { AuthService } from '../../services/auth.service';
import { ResenasService } from '../../services/resenas.service';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
@Component({
  selector: 'app-calificar-reserva',
  template: `
    @if (!modoEdicion() && auth.usuario()?.rol === 'CLIENTE') {
      @if (propia(); as resena) {
        <p class="own-rating">Tu calificación: ★ {{ resena.puntuacion }} / 5</p>
        @if (mostrarVerResena()) {
          <button type="button" class="review-own-link" (click)="verResena.emit()">Ver mi reseña</button>
        }
      } @else if (puedeCalificar()) {
        <button type="button" class="rate-action" (click)="abrir()"><span aria-hidden="true">★</span> Calificar</button>
      }
    }
    <dialog #modal class="review-dialog" aria-label="Califica tu experiencia"
      (click)="$event.target === modal && cerrar()" (cancel)="$event.preventDefault(); cerrar()">
      <div class="review-body">
        <button type="button" class="review-close" aria-label="Cerrar calificación" (click)="cerrar()" [disabled]="enviando()">×</button>
        <span class="review-eyebrow">SEATOUR · TU EXPERIENCIA</span>
        <h2>{{ modoEdicion() ? 'Editar tu reseña' : propia() ? 'Gracias por tu opinión' : '¿Cómo fue tu experiencia?' }}</h2>
        <p>{{ reserva().tourNombre }}</p>
        @if (!modoEdicion() && propia(); as resena) {
          <p class="own-rating">★ <span [class.automatic-rating-score]="automatico()">{{ resena.puntuacion }} / 5</span></p>
          <button type="button" class="rate-button" (click)="cerrar()">Listo</button>
        } @else {
          <fieldset class="review-stars" [disabled]="enviando()" (mouseleave)="hoverPuntuacion.set(0)">
            <legend>Selecciona de 1 a 5 estrellas</legend>
            @for (valor of [1,2,3,4,5]; track valor) {
              <button type="button" class="review-star" [class.selected]="valor <= (hoverPuntuacion() || puntuacion())"
                [attr.aria-pressed]="puntuacion() === valor" [attr.aria-label]="valor + (valor === 1 ? ' estrella' : ' estrellas')"
                [disabled]="enviando()" (mouseenter)="hoverPuntuacion.set(valor)"
                (click)="puntuacion.set(valor)"><span aria-hidden="true">★</span></button>
            }
          </fieldset>
          <label class="comment-label" [attr.for]="'comentario-' + reserva().id">Comentario (opcional)</label>
          <textarea [id]="'comentario-' + reserva().id" maxlength="2000" rows="4" [value]="comentario()"
            (input)="comentario.set($any($event.target).value)" [disabled]="enviando()" placeholder="Cuéntanos qué te pareció"></textarea>
          <small>{{ comentario().length }} / 2000</small>
          <button type="button" class="rate-button submit-rating" (click)="enviar()" [disabled]="puntuacion() === 0 || enviando()">
            {{ enviando() ? 'Enviando…' : modoEdicion() ? 'Guardar cambios' : 'Enviar calificación' }}
          </button>
        }
        @if (error()) { <p class="review-error" role="alert">{{ error() }}</p> }
      </div>
    </dialog>
  `,
  styleUrl: './resenas.css'
})
export class CalificarReserva {
  readonly reserva = input.required<Pick<Reserva, 'id' | 'tourNombre' | 'puedeCalificar' | 'resena' | 'clienteId' | 'estado' | 'estadoSalida'>>();
  readonly modoEdicion = input(false);
  readonly mostrarVerResena = input(false);
  readonly verResena = output<void>();
  readonly guardada = output<void>();
  readonly cerrado = output<void>();
  readonly automatico = input(false);
  readonly auth = inject(AuthService);
  private readonly api = inject(ResenasService);
  private readonly reservas = inject(ReservasService);
  private readonly destroy = inject(DestroyRef);
  private readonly modal = viewChild<ElementRef<HTMLDialogElement>>('modal');
  readonly propia = computed(() => this.api.propia(this.reserva()));
  readonly puedeCalificar = computed(() => !this.propia() && this.reserva().clienteId === this.auth.usuario()?.id
    && this.reserva().estado === 'CONFIRMADA' && this.reserva().estadoSalida === 'COMPLETADA');
  readonly puntuacion = signal(0);
  readonly hoverPuntuacion = signal(0);
  readonly comentario = signal('');
  readonly enviando = signal(false);
  readonly error = signal('');
  constructor() { afterNextRender(() => { if (this.automatico()) this.abrir(); }); }
  abrir(): void {
    if (this.auth.usuario()?.rol !== 'CLIENTE' || this.reserva().clienteId !== this.auth.usuario()?.id) return;
    if (this.modoEdicion()) {
      const resena = this.propia();
      if (!resena || resena.clienteId !== this.auth.usuario()?.id) return;
      this.puntuacion.set(resena.puntuacion);
      this.comentario.set(resena.comentario ?? '');
    } else if (!this.puedeCalificar()) return;
    this.error.set('');
    this.modal()?.nativeElement.showModal();
  }
  cerrar(): void {
    if (!this.enviando()) {
      this.hoverPuntuacion.set(0);
      this.modal()?.nativeElement.close();
      this.cerrado.emit();
    }
  }
  enviar(): void {
    if (this.enviando() || this.puntuacion() < 1 || this.puntuacion() > 5) return;
    if (this.modoEdicion() ? this.propia()?.clienteId !== this.auth.usuario()?.id : !this.puedeCalificar()) return;
    this.enviando.set(true); this.error.set('');
    const solicitud = this.modoEdicion()
      ? this.api.editar(this.reserva().id, this.puntuacion(), this.comentario())
      : this.api.crear(this.reserva().id, this.puntuacion(), this.comentario());
    solicitud.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: resena => {
        this.enviando.set(false);
        if (!this.modoEdicion()) {
          this.puntuacion.set(0); this.comentario.set('');
          this.api.listar(resena.tourId).pipe(takeUntilDestroyed(this.destroy)).subscribe({
            error: () => this.error.set('Tu calificación se guardó. No se pudo refrescar el resumen; abre Ver reseñas para actualizarlo.')
          });
        }
        this.guardada.emit();
        if (this.modoEdicion()) this.cerrar();
      },
      error: error => {
        this.enviando.set(false);
        this.error.set(errorExperiencias(error));
        if (error.status === 409) this.reservas.consultar(this.reserva().id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
          next: reserva => { if (reserva.resena) this.api.propias.update(actual => ({ ...actual, [reserva.id]: reserva.resena! })); },
          error: () => {}
        });
      }
    });
  }
}
