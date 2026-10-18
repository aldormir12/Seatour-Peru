import { Component, DestroyRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ExperienciasService } from '../../services/experiencias/experiencias.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { PublicacionExperiencia as Publicacion } from '../../services/experiencias/experiencias.models';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { EditorExperiencia } from './editor-experiencia';
import { PublicacionExperiencia } from './publicacion-experiencia';

@Component({
  selector: 'app-experiencias-feed', standalone: true, imports: [EditorExperiencia, PublicacionExperiencia],
  templateUrl: './experiencias-feed.html', styleUrl: './experiencias-feed.css'
})
export class ExperienciasFeed implements OnInit {
  readonly publicaciones = signal<Publicacion[]>([]);
  readonly cargando = signal(false);
  readonly eliminando = signal<number | null>(null);
  readonly error = signal('');
  readonly haySiguiente = signal(false);
  readonly permisos = inject(ExperienciasPermisosService);
  readonly editor = viewChild(EditorExperiencia);
  private readonly api = inject(ExperienciasService);
  private readonly destroyRef = inject(DestroyRef);
  private lectura?: Subscription;
  private pagina = -1;
  ngOnInit(): void { this.recargar(); }
  recargar(): void { this.lectura?.unsubscribe(); this.pagina = -1; this.publicaciones.set([]); this.cargar(0); }
  cargarMas(): void { if (!this.cargando() && this.haySiguiente()) this.cargar(this.pagina + 1); }
  private cargar(pagina: number): void {
    this.cargando.set(true); this.error.set('');
    this.lectura = this.api.feed(pagina).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.publicaciones.update(lista => {
        const todas = pagina === 0 ? r.publicaciones : [...lista, ...r.publicaciones];
        return [...new Map(todas.map(p => [p.id, p])).values()];
      }); this.pagina = r.pagina; this.haySiguiente.set(r.haySiguiente); this.cargando.set(false); },
      error: e => { this.cargando.set(false); this.error.set(errorExperiencias(e)); }
    });
  }
  abrirCrear(): void { this.editor()?.abrirCrear(); }
  abrirEditar(publicacion: Publicacion): void { this.editor()?.abrirEditar(publicacion); }
  actualizar(publicacion: Publicacion): void {
    this.publicaciones.update(lista => lista.some(p => p.id === publicacion.id)
      ? lista.map(p => p.id === publicacion.id ? publicacion : p) : [publicacion, ...lista]);
  }
  eliminar(publicacion: Publicacion): void {
    if (this.eliminando() || !this.permisos.puedeEditarPublicacion(publicacion.autorId)) return;
    this.eliminando.set(publicacion.id); this.error.set('');
    this.api.eliminar(publicacion.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.eliminando.set(null); this.recargar(); },
      error: e => { this.eliminando.set(null); this.error.set(errorExperiencias(e)); }
    });
  }
}
