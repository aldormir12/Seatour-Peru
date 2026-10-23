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
  template: `
    <section class="space-y-4" aria-labelledby="mi-actividad-titulo" [attr.aria-busy]="cargando()">
      <header class="flex items-start justify-between gap-3">
        <div><h2 id="mi-actividad-titulo" class="text-base font-semibold">Mi actividad</h2>
          <p class="mt-1 text-xs text-slate-500">Solo tú puedes consultar esta actividad. Los enlaces respetan la visibilidad actual.</p></div>
        <button type="button" (click)="cargar(0)" [disabled]="cargando()" class="rounded-lg px-3 py-2 text-sm font-semibold text-sky-700 disabled:opacity-50">Actualizar</button>
      </header>
      <div class="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:grid-cols-2">
        <label class="text-xs font-medium text-slate-600">Actividad
          <select [ngModel]="filtro()" (ngModelChange)="filtrar($event)" class="mt-1 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
            <option value="TODAS">Toda mi actividad</option><option value="PUBLICACION">Publicaciones propias</option>
            <option value="LIKE_DADO">Likes dados</option><option value="COMENTARIO">Comentarios realizados</option>
            <option value="RECIBIDAS">Interacciones recibidas</option>
          </select>
        </label>
        <label class="text-xs font-medium text-slate-600">Orden cronológico
          <select [ngModel]="antiguas()" (ngModelChange)="ordenar($event)" class="mt-1 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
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
        <ol class="space-y-3" aria-label="Cronología de actividad">
          @for (actividad of pagina.elementos; track actividad.tipo + ':' + actividad.id) {
            <li class="rounded-2xl border border-slate-200/80 bg-white p-5">
              <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="text-sm font-semibold text-slate-800">{{ etiqueta(actividad.tipo) }}</h3>
                <time class="text-xs text-slate-500" [attr.datetime]="actividad.fecha">{{ actividad.fecha | date:'dd/MM/yyyy HH:mm':'-0500' }}</time></div>
              @if (actividad.extracto) { <p class="mt-2 whitespace-pre-line break-words text-sm text-slate-600">{{ actividad.extracto }}</p> }
              @if (actividad.publicacionId; as id) {
                <button type="button" (click)="abrir.emit(id)" class="mt-3 min-h-11 rounded-lg px-2 text-sm font-semibold text-sky-700 hover:bg-sky-50">Ver publicación</button>
              } @else { <p class="mt-2 text-xs text-slate-500">Contenido no disponible públicamente. Se respeta la moderación de la publicación y del hilo.</p> }
            </li>
          } @empty { <li class="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">No hay actividad disponible con este filtro.</li> }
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
    return { PUBLICACION: 'Publicaste una experiencia', LIKE_DADO: 'Diste me gusta', COMENTARIO: 'Comentaste una experiencia',
      LIKE_RECIBIDO: 'Recibiste un me gusta', COMENTARIO_RECIBIDO: 'Recibiste un comentario o respuesta' }[tipo];
  }
}
