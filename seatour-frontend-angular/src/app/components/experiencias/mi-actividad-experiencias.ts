import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, timeout } from 'rxjs';
import { ExperienciasService, ActividadPagina, ActividadExperiencia, FiltroActividad } from '../../services/experiencias/experiencias.service';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';

/** Contenido de la pestaña del feed; reutiliza su visor y su diseño, sin ruta o módulo propio. */
@Component({
  selector: 'app-mi-actividad-experiencias', standalone: true,
  imports: [CommonModule, FormsModule], changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './mi-actividad-experiencias.css',
  template: `
    <section class="actividad space-y-3" aria-labelledby="mi-actividad-titulo" [attr.aria-busy]="cargando()">
      <header class="flex items-start justify-between gap-3">
        <div><h2 id="mi-actividad-titulo" class="text-base font-semibold">Mi actividad</h2>
          <p class="mt-0.5 text-xs text-slate-500">Solo tú puedes consultar esta actividad. Los enlaces respetan la visibilidad actual.</p></div>
        <button type="button" (click)="cargar(0)" [disabled]="cargando()" class="shrink-0 rounded-lg px-2 py-1.5 text-xs font-semibold text-sky-700 disabled:opacity-50">Actualizar</button>
      </header>
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label class="text-xs font-medium text-slate-600">Actividad
          <select [ngModel]="filtro()" (ngModelChange)="filtrar($event)" class="mt-1 block h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs">
            <option value="TODAS">Toda mi actividad</option><option value="PUBLICACION">Publicaciones propias</option>
            <option value="LIKE_DADO">Likes dados</option><option value="COMENTARIO">Comentarios realizados</option>
            <option value="RECIBIDAS">Interacciones recibidas</option>
          </select>
        </label>
        <label class="text-xs font-medium text-slate-600">Orden cronológico
          <select [ngModel]="antiguas()" (ngModelChange)="ordenar($event)" class="mt-1 block h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs">
            <option [ngValue]="false">Más recientes primero</option><option [ngValue]="true">Más antiguas primero</option>
          </select>
        </label>
      </div>
      @if (cargando()) { <p role="status" class="p-4 text-sm text-slate-500">Cargando actividad…</p> }
      @if (error()) {
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><p>{{ error() }}</p>
          <button type="button" (click)="cargar(paginaSolicitada)" class="mt-2 font-semibold underline">Reintentar</button></div>
      }
      @if (datos(); as pagina) {
        <ol class="actividad-lista" aria-label="Cronología de actividad">
          @for (actividad of pagina.elementos; track actividad.tipo + ':' + actividad.id) {
            <li class="actividad-fila">
              <span class="actividad-icono" [class.actividad-like]="actividad.tipo === 'LIKE_DADO' || actividad.tipo === 'LIKE_RECIBIDO'"
                [class.actividad-comentario]="actividad.tipo === 'COMENTARIO' || actividad.tipo === 'COMENTARIO_RECIBIDO'" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                  @switch (actividad.tipo) {
                    @case ('PUBLICACION') {
                      <rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8.5" cy="8.5" r="1.5" />
                      <path d="m21 15-5-5L6 21" />
                    }
                    @case ('LIKE_DADO') { <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" /> }
                    @case ('LIKE_RECIBIDO') {
                      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
                      <path d="M12 9v7m-3-3 3 3 3-3" />
                    }
                    @case ('COMENTARIO') { <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5a9.5 9.5 0 0 1 19 0Z" /><path d="M7 10h10M7 14h6" /> }
                    @case ('COMENTARIO_RECIBIDO') {
                      <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5a9.5 9.5 0 0 1 19 0Z" />
                      <path d="M16 11H8m3-3-3 3 3 3" />
                    }
                  }
                </svg>
              </span>
              <h3 class="actividad-titulo">{{ etiqueta(actividad.tipo) }}</h3>
              <time class="actividad-fecha" [attr.datetime]="actividad.fecha">{{ actividad.fecha | date:'dd/MM/yyyy HH:mm':'-0500' }}</time>
              <div class="actividad-contenido">
                @if (actividad.extracto) { <p class="actividad-extracto">{{ actividad.extracto }}</p> }
                @if (actividad.publicacionId; as id) {
                  <div class="actividad-destino">
                    <span class="actividad-contexto">Publicación #{{ id }}</span>
                    <button type="button" (click)="abrir.emit(id)" class="actividad-enlace">
                      Ver publicación
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10" /></svg>
                    </button>
                  </div>
                } @else { <p class="actividad-no-disponible">Contenido no disponible públicamente. Se respeta la moderación de la publicación y del hilo.</p> }
              </div>
            </li>
          } @empty { <li class="p-6 text-center text-sm text-slate-500">No hay actividad disponible con este filtro.</li> }
        </ol>
        <nav aria-label="Paginación de mi actividad" class="flex items-center justify-between gap-2 text-sm">
          <button type="button" (click)="cargar(pagina.pagina - 1)" [disabled]="cargando() || pagina.pagina === 0" class="min-h-11 rounded-lg border border-slate-200 bg-white px-4 disabled:opacity-40">Anterior</button>
          <span class="text-xs text-slate-500">Página {{ pagina.pagina + 1 }}</span>
          <button type="button" (click)="cargar(pagina.pagina + 1)" [disabled]="cargando() || !pagina.haySiguiente" class="min-h-11 rounded-lg border border-slate-200 bg-white px-4 disabled:opacity-40">Siguiente</button>
        </nav>
      }
      <p class="text-xs leading-relaxed text-slate-500">Se muestran registros actuales: los likes retirados y el contenido eliminado no aparecen. Las interacciones recibidas incluyen comentarios en tus publicaciones y respuestas en tus hilos. Fechas en hora de Perú.</p>
    </section>
  `
})
export class MiActividadExperiencias {
  private readonly api = inject(ExperienciasService);
  private readonly destroyRef = inject(DestroyRef);
  private solicitud?: Subscription;
  readonly abrir = output<number>();
  readonly filtro = signal<FiltroActividad>('TODAS');
  readonly antiguas = signal(false);
  readonly datos = signal<ActividadPagina | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  paginaSolicitada = 0;
  constructor() {
    this.destroyRef.onDestroy(() => this.solicitud?.unsubscribe());
    this.cargar(0);
  }
  filtrar(filtro: FiltroActividad): void { this.filtro.set(filtro); this.cargar(0); }
  ordenar(antiguas: boolean): void { this.antiguas.set(antiguas); this.cargar(0); }
  cargar(pagina: number): void {
    if (pagina < 0) return;
    this.solicitud?.unsubscribe();
    this.paginaSolicitada = pagina;
    this.datos.set(null); this.error.set(''); this.cargando.set(true);
    this.solicitud = this.api.miActividad(this.filtro(), this.antiguas(), pagina)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef)).subscribe({
        next: datos => { this.datos.set(datos); this.cargando.set(false); },
        error: error => { this.error.set(errorExperiencias(error)); this.cargando.set(false); }
      });
  }
  etiqueta(tipo: ActividadExperiencia['tipo']): string {
    return { PUBLICACION: 'Publicaste una experiencia', LIKE_DADO: 'Te gustó una experiencia', COMENTARIO: 'Comentaste una publicación',
      LIKE_RECIBIDO: 'Recibiste un me gusta', COMENTARIO_RECIBIDO: 'Recibiste un comentario o respuesta' }[tipo];
  }
}
