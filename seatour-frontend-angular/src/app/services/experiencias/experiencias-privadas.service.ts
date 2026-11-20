import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ExperienciasPermisosService } from './experiencias-permisos.service';
import { ComentarioExperiencia, PublicacionExperiencia } from './experiencias.models';

/** Comprobantes en memoria de la sesión del autor. Sin almacenamiento ni consultas globales. */
@Injectable({ providedIn: 'root' })
export class ExperienciasPrivadasService {
  private readonly permisos = inject(ExperienciasPermisosService);
  private readonly posts = signal<PublicacionExperiencia[]>([]);
  private readonly mensajes = signal<{ publicacionId: number; comentario: ComentarioExperiencia }[]>([]);
  readonly publicaciones = computed(() => this.posts().filter(p => this.permisos.esAutor(p.autorId)));
  readonly comentarios = computed(() => this.mensajes().filter(c => this.permisos.esAutor(c.comentario.autorId)));
  constructor() {
    let anterior = this.permisos.usuario()?.id;
    effect(() => {
      const actual = this.permisos.usuario()?.id;
      if (actual !== anterior) {
        anterior = actual;
        untracked(() => { this.posts.set([]); this.mensajes.set([]); });
      }
    });
  }
  guardarPublicacion(p: PublicacionExperiencia): void {
    if (!this.permisos.esAutor(p.autorId)) return;
    this.posts.update(lista => lista.some(x => x.id === p.id) ? lista.map(x => x.id === p.id ? p : x) : [p, ...lista]);
  }
  quitarPublicacion(id: number): void { this.posts.update(lista => lista.filter(p => p.id !== id)); }
  guardarComentario(publicacionId: number, comentario: ComentarioExperiencia): void {
    if (!this.permisos.esAutor(comentario.autorId)) return;
    this.mensajes.update(lista => lista.some(x => x.comentario.id === comentario.id)
      ? lista.map(x => x.comentario.id === comentario.id ? { publicacionId, comentario } : x)
      : [{ publicacionId, comentario }, ...lista]);
  }
  quitarComentario(id: number): void { this.mensajes.update(lista => lista.filter(x => x.comentario.id !== id)); }
}
