import { Component, DestroyRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, combineLatest, EMPTY, startWith, Subject, switchMap, tap } from 'rxjs';
import { ExperienciasService } from '../../services/experiencias/experiencias.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { PublicacionExperiencia as Publicacion } from '../../services/experiencias/experiencias.models';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { EditorExperiencia } from './editor-experiencia';
import { PublicacionExperiencia } from './publicacion-experiencia';

@Component({
  selector: 'app-experiencia-detalle', standalone: true, imports: [EditorExperiencia, PublicacionExperiencia, RouterLink],
  templateUrl: './experiencia-detalle.html', styleUrl: './experiencia-detalle.css'
})
export class ExperienciaDetalle implements OnInit {
  readonly publicacion = signal<Publicacion | null>(null);
  readonly cargando = signal(false);
  readonly eliminando = signal(false);
  readonly error = signal('');
  readonly permisos = inject(ExperienciasPermisosService);
  readonly editor = viewChild(EditorExperiencia);
  private readonly api = inject(ExperienciasService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly recargas = new Subject<void>();
  ngOnInit(): void {
    combineLatest([this.route.paramMap, this.recargas.pipe(startWith(undefined))]).pipe(
      tap(() => { this.publicacion.set(null); this.error.set(''); this.cargando.set(true); this.editor()?.cerrar(); }),
      switchMap(([params]) => {
        const valor = params.get('id') ?? '';
        const id = Number(valor);
        if (!/^[1-9]\d*$/.test(valor) || !Number.isSafeInteger(id)) {
          this.error.set('El identificador de publicación no es válido.'); this.cargando.set(false); return EMPTY;
        }
        return this.api.detalle(id).pipe(catchError(e => { this.error.set(errorExperiencias(e)); this.cargando.set(false); return EMPTY; }));
      }), takeUntilDestroyed(this.destroyRef)
    ).subscribe(p => { this.publicacion.set(p); this.cargando.set(false); });
  }
  recargar(): void {
    if (!this.cargando()) this.recargas.next();
  }
  abrirEditar(publicacion: Publicacion): void { this.editor()?.abrirEditar(publicacion); }
  actualizar(publicacion: Publicacion): void {
    if (publicacion.id === Number(this.route.snapshot.paramMap.get('id'))) this.publicacion.set(publicacion);
  }
  eliminar(publicacion: Publicacion): void {
    if (this.eliminando() || !this.permisos.puedeEditarPublicacion(publicacion.autorId)) return;
    this.eliminando.set(true); this.error.set('');
    this.api.eliminar(publicacion.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.eliminando.set(false); void this.router.navigate(['/experiencias']); },
      error: e => { this.eliminando.set(false); this.error.set(errorExperiencias(e)); }
    });
  }
}
