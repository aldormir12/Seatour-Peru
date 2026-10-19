import { ExperienciasTourService } from './experiencias-tour.service';
import { Tours } from '../../services/tours';
import { afterNextRender, Component, DestroyRef, effect, ElementRef, inject, OnInit, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ExperienciasService } from '../../services/experiencias/experiencias.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { PublicacionExperiencia as Publicacion, TourMasCompartido } from '../../services/experiencias/experiencias.models';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { EditorExperiencia } from './editor-experiencia';
import { PublicacionExperiencia } from './publicacion-experiencia';
import { ExperienciaDetalle } from './experiencia-detalle';
import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { LateralExperiencias } from './lateral-experiencias';

@Component({
  selector: 'app-experiencias-feed', standalone: true, imports: [EditorExperiencia, PublicacionExperiencia, ExperienciaDetalle, RouterLink, AvatarUsuario, LateralExperiencias],
  templateUrl: './experiencias-feed.html', styleUrl: './experiencias-feed.css'
})
export class ExperienciasFeed implements OnInit {
  readonly consultaTour = inject(ExperienciasTourService);
  readonly toursService = inject(Tours);
  readonly miniaturasFallidas = signal<Set<number>>(new Set());
  readonly detalleId = signal<number | null>(null);
  readonly toursMasCompartidos = signal<TourMasCompartido[]>([]);
  readonly cargandoToursMasCompartidos = signal(false);
  readonly errorToursMasCompartidos = signal('');
  readonly publicaciones = signal<Publicacion[]>([]);
  readonly soloMias = signal(false);
  readonly cargando = signal(false);
  readonly eliminando = signal<number | null>(null);
  readonly error = signal('');
  readonly haySiguiente = signal(false);
  readonly permisos = inject(ExperienciasPermisosService);
  readonly editor = viewChild(EditorExperiencia);
  private readonly api = inject(ExperienciasService);
  private readonly destroyRef = inject(DestroyRef);
  private lectura?: Subscription;
  private lecturaToursMasCompartidos?: Subscription;
  private pagina = -1;
  constructor() {
    let usuarioAnterior = this.permisos.usuario()?.id;
    effect(() => {
      const usuarioId = this.permisos.usuario()?.id;
      if (usuarioId !== usuarioAnterior) {
        usuarioAnterior = usuarioId;
        untracked(() => {
          if (this.soloMias()) { this.soloMias.set(false); this.recargar(); }
        });
      }
    });
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      const comunidad = host.querySelector<HTMLElement>('.tarjeta-comunidad');
      const aventura = host.querySelector<HTMLElement>('.tarjeta-aventura');
      if (!comunidad || !aventura) return;
      const sincronizar = () => aventura.style.setProperty(
        '--altura-comunidad', `${comunidad.getBoundingClientRect().height}px`
      );
      const observer = new ResizeObserver(sincronizar);
      observer.observe(comunidad);
      sincronizar();
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }
  ngOnInit(): void { this.recargar(); }
  cambiarVista(soloMias: boolean): void {
    if (soloMias && !this.permisos.usuario()) { this.permisos.iniciarSesion(); return; }
    if (soloMias && !this.permisos.esCliente()) return;
    if (this.soloMias() === soloMias) return;
    this.soloMias.set(soloMias);
    this.recargar();
  }
  recargar(): void { this.lectura?.unsubscribe(); this.pagina = -1; this.haySiguiente.set(false); this.publicaciones.set([]); this.cargar(0); this.cargarToursMasCompartidos(); }
  cargarToursMasCompartidos(): void {
    this.lecturaToursMasCompartidos?.unsubscribe();
    this.cargandoToursMasCompartidos.set(true);
    this.errorToursMasCompartidos.set('');
    this.lecturaToursMasCompartidos = this.api.toursMasCompartidos()
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: tours => { this.toursMasCompartidos.set(tours.slice(0, 3)); this.miniaturasFallidas.set(new Set()); this.cargandoToursMasCompartidos.set(false); },
        error: error => {
          this.toursMasCompartidos.set([]);
          this.errorToursMasCompartidos.set(errorExperiencias(error));
          this.cargandoToursMasCompartidos.set(false);
        }
      });
  }
  miniaturaFallida(tourId: number): void {
    this.miniaturasFallidas.update(ids => new Set([...ids, tourId]));
  }
  cargarMas(): void { if (!this.cargando() && this.haySiguiente()) this.cargar(this.pagina + 1); }
  private cargar(pagina: number): void {
    this.cargando.set(true); this.error.set('');
    this.lectura?.unsubscribe();
    this.lectura = this.api.feed(pagina, 20, this.soloMias()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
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
