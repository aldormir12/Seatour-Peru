import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { SelectorEmojis } from './selector-emojis';
import { formatearFechaRelativaExperiencia, relojExperiencias } from './fecha-relativa-experiencia';
import { afterEveryRender, Component, computed, DestroyRef, effect, ElementRef, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ExperienciasInteraccionesService } from '../../services/experiencias/experiencias-interacciones.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { ComentarioExperiencia } from '../../services/experiencias/experiencias.models';
import { errorExperiencias, esLenguajeOfensivo } from '../../services/experiencias/experiencias-error';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-comentarios-experiencia', standalone: true, imports: [AvatarUsuario, FormsModule, SelectorEmojis],
  templateUrl: './comentarios-experiencia.html', styleUrl: './comentarios-experiencia.css'
})
export class ComentariosExperiencia {
  readonly publicacionId = input.required<number>();
  readonly principalId = input<number | null>(null);
  readonly revisionRespuestas = input(0);
  readonly recargasRespuestas = signal<Record<number, number>>({});
  readonly respondiendo = signal<{ comentarioId: number; autor: string } | null>(null);
  private borradorComentario = '';

  comenzarRespuesta(comentario: ComentarioExperiencia): void {
    if (this.principalId() !== null || !this.autorizado()) return;
    if (!this.respondiendo()) {
      this.borradorComentario = this.texto;
      this.texto = '';
    }
    this.cancelarEdicion();
    this.error.set('');
    this.respondiendo.set({ comentarioId: comentario.id, autor: comentario.autorNombre.replace(/^@/, '') });
    this.campoComentario()?.nativeElement.focus({ preventScroll: true });
  }

  cancelarRespuesta(): void {
    if (this.ocupado()) return;
    this.respondiendo.set(null);
    this.texto = this.borradorComentario;
    this.borradorComentario = '';
    this.error.set('');
    this.campoComentario()?.nativeElement.focus({ preventScroll: true });
  }
  readonly respuestasAbiertas = signal<Set<number>>(new Set());
  abrirRespuestas(id: number): void {
    this.respuestasAbiertas.update(actual => new Set([...actual, id]));
  }
  alternarRespuestas(id: number): void {
    this.respuestasAbiertas.update(actual => { const nuevo = new Set(actual); if (nuevo.has(id)) nuevo.delete(id); else nuevo.add(id); return nuevo; });
  }
  alCambiarRespuestas(id: number, cantidad: number): void {
    this.comentarios.update(lista => lista.map(c => c.id === id ? { ...c, totalRespuestas: Math.max(0, (c.totalRespuestas ?? 0) + cantidad) } : c));
    this.cambioCantidad.emit(cantidad);
  }
  readonly autorPublicacionId = input.required<number | null>();
  readonly cambioCantidad = output<number>();
  readonly permisos = inject(ExperienciasPermisosService);
  readonly comentarios = signal<ComentarioExperiencia[]>([]);
  private readonly ahora = relojExperiencias();
  readonly fechasComentarios = computed(() => {
    const ahora = this.ahora();
    return new Map(this.comentarios().map(comentario => [
      comentario.id, formatearFechaRelativaExperiencia(comentario.creadaEn, ahora)
    ]));
  });
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly haySiguiente = signal(false);
  readonly editando = signal<ComentarioExperiencia | null>(null);
  private readonly campoComentario = viewChild<ElementRef<HTMLTextAreaElement>>('campoComentario');
  texto = '';
  textoEdicion = '';
  private pagina = -1;
  private lectura?: Subscription;
  private escritura?: Subscription;
  private readonly api = inject(ExperienciasInteraccionesService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  constructor() {
    afterEveryRender(() => {
      const campo = this.campoComentario()?.nativeElement;
      if (!campo) return;
      campo.style.height = 'auto';
      campo.style.height = `${Math.min(campo.scrollHeight, 60)}px`;
    });
    effect(onCleanup => {
      this.publicacionId(); this.principalId(); this.revisionRespuestas();
      untracked(() => { this.ocupado.set(false); this.cancelarEdicion(); this.respondiendo.set(null); this.borradorComentario = ''; this.texto = ''; this.respuestasAbiertas.set(new Set()); this.recargar(); });
      onCleanup(() => { this.lectura?.unsubscribe(); this.escritura?.unsubscribe(); });
    });
  }
  recargar(): void { this.lectura?.unsubscribe(); this.pagina = -1; this.comentarios.set([]); this.cargar(0); }
  cargarMas(): void { if (!this.cargando() && this.haySiguiente()) this.cargar(this.pagina + 1); }
  private cargar(pagina: number): void {
    this.cargando.set(true); this.error.set('');
    this.lectura = this.api.comentarios(this.publicacionId(), pagina, 20, this.principalId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.comentarios.update(lista => pagina === 0 ? r.comentarios : [...lista, ...r.comentarios]);
        this.pagina = r.pagina; this.haySiguiente.set(r.haySiguiente); this.cargando.set(false); },
      error: e => { this.cargando.set(false); this.error.set(errorExperiencias(e)); }
    });
  }
  crear(): void {
    if (this.principalId() !== null || !this.autorizado()) return;
    if (!this.texto.trim() || this.texto.trim().length > 500) { this.error.set('Escribe un comentario de 1 a 500 caracteres.'); return; }
    this.ocupado.set(true); this.error.set('');
    const respuesta = this.respondiendo();
    this.escritura = this.api.comentar(this.publicacionId(), this.texto, respuesta?.comentarioId ?? null).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.texto = ''; this.borradorComentario = ''; this.respondiendo.set(null); this.ocupado.set(false);
        if (respuesta) {
          this.alCambiarRespuestas(respuesta.comentarioId, 1);
          this.abrirRespuestas(respuesta.comentarioId);
          this.recargasRespuestas.update(actual => ({ ...actual,
            [respuesta.comentarioId]: (actual[respuesta.comentarioId] ?? 0) + 1 }));
        } else {
          this.cambioCantidad.emit(1); this.recargar();
        }
      },
      error: e => this.fallo(e)
    });
  }
  comenzarEdicion(comentario: ComentarioExperiencia): void {
    if (!this.ocupado() && this.permisos.esAutor(comentario.autorId)) {
      this.editando.set(comentario); this.textoEdicion = comentario.texto; this.error.set('');
    }
  }
  cancelarEdicion(): void { this.editando.set(null); this.textoEdicion = ''; }
  guardarEdicion(): void {
    const comentario = this.editando();
    if (!comentario || !this.autorizado() || !this.permisos.esAutor(comentario.autorId)) return;
    if (!this.textoEdicion.trim() || this.textoEdicion.trim().length > 500) { this.error.set('Escribe de 1 a 500 caracteres.'); return; }
    this.ocupado.set(true); this.error.set('');
    this.escritura = this.api.editarComentario(this.publicacionId(), comentario, this.textoEdicion)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.comentarios.update(lista => lista.map(c => c.id === r.id ? { ...r, totalRespuestas: c.totalRespuestas } : c)); this.ocupado.set(false); this.cancelarEdicion(); },
        error: e => this.fallo(e)
      });
  }
  eliminar(comentario: ComentarioExperiencia): void {
    if (!this.autorizado() || !this.permisos.esAutor(comentario.autorId)) return;
    this.ocupado.set(true); this.error.set('');
    this.escritura = this.api.eliminarComentario(this.publicacionId(), comentario.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.ocupado.set(false); this.cancelarEdicion();
        if (this.respondiendo()?.comentarioId === comentario.id) this.cancelarRespuesta();
        this.cambioCantidad.emit(-1 - (comentario.totalRespuestas ?? 0)); this.recargar(); },
      error: e => this.fallo(e)
    });
  }
  private autorizado(): boolean {
    if (!this.permisos.puedeInteractuar()) { this.permisos.iniciarSesion(); return false; }
    return !this.ocupado();
  }
  private fallo(error: unknown): void {
    this.ocupado.set(false);
    const mensaje = errorExperiencias(error);
    if (esLenguajeOfensivo(error)) this.toast.contenidoNoPermitido(mensaje);
    else this.error.set(mensaje);
  }
}
