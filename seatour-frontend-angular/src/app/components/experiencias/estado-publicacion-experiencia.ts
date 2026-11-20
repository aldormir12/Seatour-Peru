import { Component, computed, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { EMPTY, exhaustMap, Subscription, take, takeWhile, timer, timeout } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EstadoPublicacionIA, EstadoPreventivoRespuesta } from '../../services/experiencias/experiencias.models';
import { ExperienciasService } from '../../services/experiencias/experiencias.service';
import { ExperienciasInteraccionesService } from '../../services/experiencias/experiencias-interacciones.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';

export function nombreEstadoExperiencia(estado: EstadoPublicacionIA | undefined): string {
  switch (estado) {
    case 'PUBLICADO': return 'Publicado';
    case 'PENDIENTE_OPENAI': return 'Analizando';
    case 'PENDIENTE_GROQ': return 'Comprobación adicional';
    case 'REVISION_ADMIN': return 'Pendiente de revisión';
    default: return 'Estado no disponible';
  }
}
export function confirmacionEnvioExperiencia(estado: EstadoPublicacionIA): string {
  return estado === 'PUBLICADO' ? 'Envío recibido. Comprobando su disponibilidad pública.'
    : 'Envío recibido. ' + nombreEstadoExperiencia(estado) + '.';
}

@Component({
  selector: 'app-estado-publicacion-experiencia', standalone: true,
  template: `@if (permisos.esAutor(autorId()) && mostrarAviso()) {
    <div class="rounded-xl border border-sky-100 bg-sky-50/70 px-3 py-2 text-xs text-slate-700" aria-live="polite">
      <p class="font-semibold text-sky-800">{{ etiqueta() }}</p>
      @if (respuesta()?.visiblePublicamente !== true) {
        <p class="mt-1">Solo tú puedes ver este comprobante. Aún no se muestra públicamente.</p>
      }
      @if (respuesta()?.contextoRetenido) { <p class="mt-1">El contexto de esta intervención también está retenido.</p> }
      @if (error()) { <p role="alert" class="mt-1 text-rose-700">{{ error() }}</p> }
      <button type="button" (click)="consultar()" [disabled]="consultando() || ocupado()"
        class="mt-2 rounded px-1 py-1 font-semibold text-sky-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-sky-600 disabled:opacity-50">
        {{ consultando() ? 'Consultando…' : 'Consultar estado' }}
      </button>
      @if (pausada()) { <p class="mt-1 text-slate-500">La consulta automática se ha pausado. Puedes consultar de nuevo.</p> }
    </div>
  }`
})
export class EstadoPublicacionExperiencia {
  readonly publicacionId = input.required<number>();
  readonly comentarioId = input<number | null>(null);
  readonly autorId = input.required<number | null>();
  readonly version = input.required<number>();
  readonly estadoInicial = input.required<EstadoPublicacionIA>();
  readonly ocupado = input(false);
  readonly automatico = input(true);
  // Solo comentarios: consultar en segundo plano y evitar avisos de análisis instantáneos.
  readonly discreto = input(false);
  private readonly demora = signal(false);
  readonly mostrarAviso = computed(() => !this.discreto() || this.demora() || !!this.error()
    || this.estadoActual() === 'PENDIENTE_GROQ' || this.estadoActual() === 'REVISION_ADMIN');
  readonly cambiado = output<EstadoPreventivoRespuesta>();
  readonly permisos = inject(ExperienciasPermisosService);
  readonly respuesta = signal<EstadoPreventivoRespuesta | null>(null);
  readonly consultando = signal(false);
  readonly pausada = signal(false);
  readonly error = signal('');
  readonly estadoActual = computed(() => this.respuesta()?.estado ?? this.estadoInicial());
  readonly etiqueta = computed(() => this.estadoActual() === 'PUBLICADO' && !this.respuesta()
    ? 'Envío recibido · consultando estado' : this.respuesta()?.visiblePublicamente === false && this.estadoActual() === 'PUBLICADO'
      ? 'Aprobado; todavía no es público' : nombreEstadoExperiencia(this.estadoActual()));
  private readonly api = inject(ExperienciasService);
  private readonly interacciones = inject(ExperienciasInteraccionesService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private lectura?: Subscription;
  constructor() {
    effect(onCleanup => {
      this.publicacionId(); this.comentarioId(); this.version(); this.autorId(); this.permisos.usuario()?.id;
      const ocupado = this.ocupado(), automatico = this.automatico();
      const discreto = this.discreto();
      let aviso: ReturnType<typeof setTimeout> | undefined;
      untracked(() => {
        this.demora.set(false);
        if (discreto) aviso = setTimeout(() => this.demora.set(true), 2500);
        this.respuesta.set(null); this.error.set(''); this.consultando.set(false);
        if (!ocupado && automatico && this.permisos.esAutor(this.autorId())) {
          if (this.pendiente(this.estadoInicial())) this.iniciar(false);
          else if (this.estadoInicial() === 'PUBLICADO') this.iniciar(true);
        }
      });
      onCleanup(() => { if (aviso !== undefined) clearTimeout(aviso); this.lectura?.unsubscribe(); this.consultando.set(false); });
    });
  }
  consultar(): void {
    if (!this.consultando() && !this.ocupado() && this.permisos.esAutor(this.autorId())) this.iniciar(true);
  }
  private pendiente(estado: EstadoPublicacionIA): boolean { return estado === 'PENDIENTE_OPENAI' || estado === 'PENDIENTE_GROQ'; }
  private iniciar(manual: boolean): void {
    this.lectura?.unsubscribe(); this.error.set(''); this.pausada.set(false);
    const id = this.publicacionId(), comentario = this.comentarioId(), version = this.version();
    this.lectura = timer(manual ? 0 : this.discreto() ? 2500 : 30000, 30000).pipe(take(10), exhaustMap(() => {
      if (this.document.visibilityState === 'hidden') return EMPTY;
      this.consultando.set(true);
      return (comentario === null ? this.api.estadoPublicacion(id) : this.interacciones.estadoComentario(id, comentario)).pipe(timeout(10000));
    }), takeWhile(r => r.publicacionId === id && r.comentarioId === comentario && r.version === version
        && (this.pendiente(r.estado) || r.contextoRetenido), true),
      takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        this.consultando.set(false);
        if (r.publicacionId !== id || r.comentarioId !== comentario || r.version !== version) {
          this.error.set('El contenido cambió. Actualiza su vista antes de continuar.'); return;
        }
        this.respuesta.set(r); this.cambiado.emit(r);
      },
      error: e => { this.consultando.set(false); this.error.set(errorExperiencias(e)); this.pausada.set(true); },
      complete: () => {
        this.consultando.set(false);
        this.pausada.set(!this.respuesta()?.visiblePublicamente && this.estadoActual() !== 'REVISION_ADMIN');
      }
    });
  }
}
