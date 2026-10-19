import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { ExperienciasTourService } from './experiencias-tour.service';
import { fechaRelativaExperiencia } from './fecha-relativa-experiencia';
import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, DestroyRef, ElementRef, HostListener, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, combineLatest, EMPTY, startWith, Subject, switchMap, tap } from 'rxjs';
import { ExperienciasService } from '../../services/experiencias/experiencias.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { PublicacionExperiencia as Publicacion, MeGustaRespuesta } from '../../services/experiencias/experiencias.models';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { EditorExperiencia } from './editor-experiencia';
import { CarruselExperiencia } from './carrusel-experiencia';
import { ComentariosExperiencia } from './comentarios-experiencia';
import { MeGustaExperiencia } from './me-gusta-experiencia';

@Component({
  selector: 'app-experiencia-detalle', standalone: true, imports: [AvatarUsuario, EditorExperiencia, CarruselExperiencia, ComentariosExperiencia, MeGustaExperiencia],
  templateUrl: './experiencia-detalle.html', styleUrl: './experiencia-detalle.css'
})
export class ExperienciaDetalle implements OnInit {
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
  readonly editor = viewChild(EditorExperiencia);
  private readonly api = inject(ExperienciasService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly recargas = new Subject<void>();
  constructor() {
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
    if (this.consultaTour.compartirSeleccion() !== null || evento.defaultPrevented || this.consultaTour.solicitud() !== null || this.editor()?.abierto() || this.elemento.nativeElement.querySelector(':popover-open')) return;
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
    if (this.editor()?.abierto() || this.consultaTour.solicitud() !== null) return;
    if (this.publicacionId() !== null) this.cerrado.emit();
    else void this.router.navigate(['/experiencias']);
  }
  ngOnInit(): void {
    combineLatest([this.route.paramMap, this.idEntrada, this.recargas.pipe(startWith(undefined))]).pipe(
      tap(() => { this.publicacion.set(null); this.error.set(''); this.cargando.set(true); this.editor()?.cerrar(); }),
      switchMap(([params, entrada]) => {
        const valor = entrada === null ? params.get('id') ?? '' : String(entrada);
        const id = Number(valor);
        if (!/^[1-9]\d*$/.test(valor) || !Number.isSafeInteger(id)) {
          this.error.set('El identificador de publicación no es válido.'); this.cargando.set(false); return EMPTY;
        }
        return this.api.detalle(id).pipe(catchError(e => { this.error.set(errorExperiencias(e)); this.cargando.set(false); return EMPTY; }));
      }), takeUntilDestroyed(this.destroyRef)
    ).subscribe(p => { this.publicacion.set(p); this.actualizada.emit(p); this.cargando.set(false); });
  }
  recargar(): void {
    if (!this.cargando()) this.recargas.next();
  }
  abrirEditar(publicacion: Publicacion): void { this.editor()?.abrirEditar(publicacion); }
  actualizar(publicacion: Publicacion): void {
    if (publicacion.id !== this.publicacion()?.id) return;
    this.publicacion.set(publicacion);
    this.actualizada.emit(publicacion);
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
      next: () => { this.eliminando.set(false); void this.router.navigate(['/experiencias']); },
      error: e => { this.eliminando.set(false); this.error.set(errorExperiencias(e)); }
    });
  }
}
