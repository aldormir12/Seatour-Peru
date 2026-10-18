import { Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ExperienciasInteraccionesService } from '../../services/experiencias/experiencias-interacciones.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { ComentarioExperiencia } from '../../services/experiencias/experiencias.models';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';

@Component({
  selector: 'app-comentarios-experiencia', standalone: true, imports: [FormsModule, DatePipe],
  templateUrl: './comentarios-experiencia.html', styleUrl: './comentarios-experiencia.css'
})
export class ComentariosExperiencia {
  readonly publicacionId = input.required<number>();
  readonly cambioCantidad = output<number>();
  readonly permisos = inject(ExperienciasPermisosService);
  readonly comentarios = signal<ComentarioExperiencia[]>([]);
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly haySiguiente = signal(false);
  readonly editando = signal<ComentarioExperiencia | null>(null);
  texto = '';
  textoEdicion = '';
  private pagina = -1;
  private lectura?: Subscription;
  private escritura?: Subscription;
  private readonly api = inject(ExperienciasInteraccionesService);
  private readonly destroyRef = inject(DestroyRef);
  constructor() {
    effect(onCleanup => {
      this.publicacionId();
      untracked(() => { this.ocupado.set(false); this.cancelarEdicion(); this.texto = ''; this.recargar(); });
      onCleanup(() => { this.lectura?.unsubscribe(); this.escritura?.unsubscribe(); });
    });
  }
  recargar(): void { this.lectura?.unsubscribe(); this.pagina = -1; this.comentarios.set([]); this.cargar(0); }
  cargarMas(): void { if (!this.cargando() && this.haySiguiente()) this.cargar(this.pagina + 1); }
  private cargar(pagina: number): void {
    this.cargando.set(true); this.error.set('');
    this.lectura = this.api.comentarios(this.publicacionId(), pagina).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.comentarios.update(lista => pagina === 0 ? r.comentarios : [...lista, ...r.comentarios]);
        this.pagina = r.pagina; this.haySiguiente.set(r.haySiguiente); this.cargando.set(false); },
      error: e => { this.cargando.set(false); this.error.set(errorExperiencias(e)); }
    });
  }
  crear(): void {
    if (!this.autorizado()) return;
    if (!this.texto.trim() || this.texto.trim().length > 500) { this.error.set('Escribe un comentario de 1 a 500 caracteres.'); return; }
    this.ocupado.set(true); this.error.set('');
    this.escritura = this.api.comentar(this.publicacionId(), this.texto).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.texto = ''; this.ocupado.set(false); this.cambioCantidad.emit(1); this.recargar(); },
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
        next: r => { this.comentarios.update(lista => lista.map(c => c.id === r.id ? r : c)); this.ocupado.set(false); this.cancelarEdicion(); },
        error: e => this.fallo(e)
      });
  }
  eliminar(comentario: ComentarioExperiencia): void {
    if (!this.autorizado() || !this.permisos.esAutor(comentario.autorId)) return;
    this.ocupado.set(true); this.error.set('');
    this.escritura = this.api.eliminarComentario(this.publicacionId(), comentario.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.ocupado.set(false); this.cancelarEdicion(); this.cambioCantidad.emit(-1); this.recargar(); },
      error: e => this.fallo(e)
    });
  }
  private autorizado(): boolean {
    if (!this.permisos.puedeInteractuar()) { this.permisos.iniciarSesion(); return false; }
    return !this.ocupado();
  }
  private fallo(error: unknown): void { this.ocupado.set(false); this.error.set(errorExperiencias(error)); }
}
