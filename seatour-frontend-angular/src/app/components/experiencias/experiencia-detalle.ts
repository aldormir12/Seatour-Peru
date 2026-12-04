import { EncabezadoMusical } from './encabezado-musical';
import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { ReproductorMusicService } from '../../services/music/reproductor-music.service';
import { ExperienciasTourService } from './experiencias-tour.service';
import { fechaRelativaExperiencia } from './fecha-relativa-experiencia';
import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, HostListener, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, combineLatest, EMPTY, startWith, Subject, Subscription, switchMap, tap, timeout } from 'rxjs';
import { ExperienciasService } from '../../services/experiencias/experiencias.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { PublicacionExperiencia as Publicacion, MeGustaRespuesta, EstadoPreventivoRespuesta } from '../../services/experiencias/experiencias.models';
import { ExperienciasPrivadasService } from '../../services/experiencias/experiencias-privadas.service';
import { ExperienciasEnviosService } from '../../services/experiencias/experiencias-envios.service';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { EditorExperiencia } from './editor-experiencia';
import { CarruselExperiencia } from './carrusel-experiencia';
import { MusicaPublicacionComponent } from './musica-publicacion';
import { ComentariosExperiencia } from './comentarios-experiencia';
import { MeGustaExperiencia } from './me-gusta-experiencia';
import { ReportarExperiencia } from './reportar-experiencia';

@Component({
  selector: 'app-experiencia-detalle', standalone: true, imports: [EncabezadoMusical, AvatarUsuario, EditorExperiencia, CarruselExperiencia, MusicaPublicacionComponent, ComentariosExperiencia, MeGustaExperiencia, ReportarExperiencia],
  templateUrl: './experiencia-detalle.html',
  styleUrls: ['./experiencia-detalle.css', './experiencia-detalle.responsive.scss']
})
export class ExperienciaDetalle implements OnInit {
  readonly reaccion = viewChild(MeGustaExperiencia);
  readonly publicacionId = input<number | null>(null);
  readonly cerrado = output<void>();
  readonly actualizada = output<Publicacion>();
  private readonly idEntrada = toObservable(this.publicacionId);
  private readonly document = inject(DOCUMENT);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly publicacion = signal<Publicacion | null>(null);
  readonly fechaPublicacion = fechaRelativaExperiencia(() => this.publicacion()?.creadaEn ?? '');
  readonly cargando = signal(false);
  readonly eliminando = signal(false);
  readonly error = signal('');
  readonly consultaTour = inject(ExperienciasTourService);
  readonly permisos = inject(ExperienciasPermisosService);
  readonly privadas = inject(ExperienciasPrivadasService);
  private readonly envios = inject(ExperienciasEnviosService);
  readonly contextoPrivado = signal(false);
  readonly estadoSinContenido = signal<EstadoPreventivoRespuesta | null>(null);
  readonly estadoAutorId = signal<number | null>(null);
  private lecturaEstado?: Subscription;
  readonly editor = viewChild(EditorExperiencia);
  private readonly api = inject(ExperienciasService);
  private readonly usuarioEntrada = toObservable(computed(() => this.permisos.usuario()?.id));
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly recargas = new Subject<void>();
  constructor() {
    inject(ReproductorMusicService).detener();
    this.destroyRef.onDestroy(() => this.lecturaEstado?.unsubscribe());
    afterNextRender(() => {
      const body = this.document.body;
      const overflow = body.style.overflow;
      const foco = this.document.activeElement as HTMLElement | null;
      body.style.overflow = 'hidden';
      this.elemento.nativeElement.querySelector<HTMLElement>('[role="dialog"]')?.focus();
      this.destroyRef.onDestroy(() => { body.style.overflow = overflow; foco?.focus({ preventScroll: true }); });
    });
  }
  @HostListener('document:keydown', ['$event'])
  teclado(evento: KeyboardEvent): void {
    if (this.consultaTour.compartirSeleccion() !== null || evento.defaultPrevented || this.consultaTour.solicitud() !== null || this.editor()?.abierto() || this.elemento.nativeElement.querySelector('dialog[open], :popover-open')) return;
    if (evento.key === 'Escape') { evento.preventDefault(); this.cerrar(); }
    if (evento.key !== 'Tab') return;
    const elementos = Array.from(this.elemento.nativeElement.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex="0"]'
    )).filter(elemento => elemento.getClientRects().length > 0);
    const primero = elementos[0];
    const ultimo = elementos[elementos.length - 1];
    if (!primero) { evento.preventDefault(); return; }
    if (evento.shiftKey && (this.document.activeElement === primero || this.document.activeElement === this.elemento.nativeElement.querySelector('[role="dialog"]'))) {
      evento.preventDefault(); ultimo.focus();
    } else if (!evento.shiftKey && this.document.activeElement === ultimo) {
      evento.preventDefault(); primero.focus();
    }
  }
  cerrar(): void {
    if (this.editor()?.abierto() || this.consultaTour.solicitud() !== null || this.elemento.nativeElement.querySelector('dialog[open]')) return;
    if (this.publicacionId() !== null) this.cerrado.emit();
    else void this.router.navigate(['/experiencias']);
  }
  ngOnInit(): void {
    combineLatest([this.route.paramMap, this.idEntrada, this.recargas.pipe(startWith(undefined)), this.usuarioEntrada]).pipe(
      tap(() => { this.lecturaEstado?.unsubscribe(); this.estadoSinContenido.set(null); this.contextoPrivado.set(false); this.publicacion.set(null); this.error.set(''); this.cargando.set(true); this.editor()?.cerrar(); }),
      switchMap(([params, entrada, , usuarioId]) => {
        const valor = entrada === null ? params.get('id') ?? '' : String(entrada);
        const id = Number(valor);
        if (!/^[1-9]\d*$/.test(valor) || !Number.isSafeInteger(id)) {
          this.error.set('El identificador de publicación no es válido.'); this.cargando.set(false); return EMPTY;
        }
        return this.api.detalle(id).pipe(catchError(e => {
          if (e?.status === 404 && this.permisos.esCliente()) {
            return this.api.estadoPublicacion(id).pipe(tap(estado => {
              if (usuarioId !== this.permisos.usuario()?.id) return;
              this.estadoAutorId.set(usuarioId ?? null);
              this.estadoSinContenido.set(estado); this.cargando.set(false);
            }), switchMap(() => this.api.propia(id)), tap(p => {
              if (usuarioId !== this.permisos.usuario()?.id) return;
              this.envios.observar(p); this.cerrar();
            }), switchMap(() => EMPTY), catchError(() => {
              this.error.set(errorExperiencias(e)); this.cargando.set(false); return EMPTY;
            }));
          }
          this.error.set(errorExperiencias(e)); this.cargando.set(false); return EMPTY;
        }));
      }), takeUntilDestroyed(this.destroyRef)
    ).subscribe(p => {
      if (p.estadoPublicacionIA !== 'PUBLICADO') { this.error.set('Esta experiencia todavía no está disponible públicamente.'); this.cargando.set(false); return; }
      this.publicacion.set(p); this.actualizada.emit(p); this.cargando.set(false);
    });
  }
  recargar(): void {
    if (!this.cargando()) this.recargas.next();
  }
  abrirEditar(publicacion: Publicacion): void { this.editor()?.abrirEditar(publicacion); }
  actualizar(publicacion: Publicacion): void {
    if (publicacion.id !== this.publicacion()?.id) return;
    if (publicacion.estadoPublicacionIA !== 'PUBLICADO' || this.editor()?.guardando()) {
      this.privadas.guardarPublicacion(publicacion); this.contextoPrivado.set(true);
    }
    this.publicacion.set(publicacion);
    this.actualizada.emit(publicacion);
  }
  refrescarEstadoComentarios(): void {
    const p = this.publicacion();
    if (!p || this.contextoPrivado()) return;
    this.recuperarPublica(p.id);
  }
  alGuardar(_publicacion: Publicacion): void {
    // La recepción cierra también este visor: el seguimiento vive en la zona del autor.
    this.cerrar();
  }
  estadoPrivado(estado: EstadoPreventivoRespuesta): void {
    const p = this.publicacion();
    if (p && estado.version === p.version && estado.visiblePublicamente) this.recuperarPublica(p.id);
  }
  private recuperarPublica(id: number): void {
    this.lecturaEstado?.unsubscribe();
    const usuarioId = this.permisos.usuario()?.id;
    const version = this.publicacion()?.version;
    this.lecturaEstado = this.api.detalle(id).pipe(timeout(15000), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: p => {
        if (p.id !== this.publicacion()?.id || usuarioId !== this.permisos.usuario()?.id || p.estadoPublicacionIA !== 'PUBLICADO') return;
        if (version !== this.publicacion()?.version || p.version !== version) return;
        this.contextoPrivado.set(false); this.privadas.quitarPublicacion(p.id); this.publicacion.set(p); this.actualizada.emit(p);
      }, error: e => { this.error.set(errorExperiencias(e)); }
    });
  }
  actualizarMeGusta(respuesta: MeGustaRespuesta): void {
    const publicacion = this.publicacion();
    if (publicacion) this.actualizar({ ...publicacion, meGusta: respuesta.total, meGustaUsuario: respuesta.meGusta });
  }
  actualizarComentarios(delta: number): void {
    const publicacion = this.publicacion();
    if (publicacion) this.actualizar({ ...publicacion, comentarios: Math.max(0, publicacion.comentarios + delta) });
  }
  eliminar(publicacion: Publicacion): void {
    if (this.eliminando() || !this.permisos.puedeEditarPublicacion(publicacion.autorId)) return;
    this.eliminando.set(true); this.error.set('');
    this.api.eliminar(publicacion.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.privadas.quitarPublicacion(publicacion.id); this.envios.olvidar(publicacion.id); this.eliminando.set(false); this.cerrar(); },
      error: e => { this.eliminando.set(false); this.error.set(errorExperiencias(e)); }
    });
  }
}
