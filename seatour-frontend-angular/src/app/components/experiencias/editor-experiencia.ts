import { SelectorEmojis } from './selector-emojis';
import { SelectorMusica } from './selector-musica';
import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { MusicaPublicacion } from '../../services/music/music.models';
import { ReproductorMusicService } from '../../services/music/reproductor-music.service';
import { afterEveryRender, afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom, Observable, Subject, takeUntil } from 'rxjs';
import { ExperienciasService } from '../../services/experiencias/experiencias.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { PublicacionExperiencia, FotoPendiente } from '../../services/experiencias/experiencias.models';
import { Reserva } from '../../services/reservas.service';
import { errorExperiencias, esLenguajeOfensivo } from '../../services/experiencias/experiencias-error';
import { ToastService } from '../../services/toast.service';
import { ExperienciasPrivadasService } from '../../services/experiencias/experiencias-privadas.service';
import { ExperienciasEnviosService } from '../../services/experiencias/experiencias-envios.service';

type FotoGaleria = { clave: string; url: string | null } & (
  { origen: 'guardada'; id: number } | { origen: 'nueva'; indice: number }
);

@Component({
  selector: 'app-editor-experiencia', standalone: true, imports: [FormsModule, DatePipe, SelectorEmojis, SelectorMusica, AvatarUsuario],
  templateUrl: './editor-experiencia.html',
  styleUrls: ['./editor-experiencia.css', './editor-experiencia.responsive.scss']
})
export class EditorExperiencia {
  readonly permisos = inject(ExperienciasPermisosService);
  readonly abierto = signal(false);
  readonly musica = signal<MusicaPublicacion | null>(null);
  private readonly reproductorMusic = inject(ReproductorMusicService);
  readonly publicacion = signal<PublicacionExperiencia | null>(null);
  readonly reservas = signal<Reserva[]>([]);
  readonly cargandoReservas = signal(false);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly pendientes = signal<FotoPendiente[]>([]);
  private readonly fotosEliminadas = signal<Set<number>>(new Set());
  readonly fotografias = computed(() => (this.publicacion()?.fotografias ?? []).filter(f => !this.fotosEliminadas().has(f.id)));
  readonly esEdicion = computed(() => this.publicacion() !== null);
  readonly cuposFotos = computed(() => 5 - this.fotografias().length - this.pendientes().length);
  readonly galeriaEscritorio = signal(false);
  private readonly claveFotoActiva = signal<string | null>(null);
  readonly fotosGaleria = computed<FotoGaleria[]>(() => [
    ...this.fotografias().map(foto => ({ clave: `guardada-${foto.id}`, origen: 'guardada' as const,
      id: foto.id, url: this.publicacion()?.estadoPublicacionIA === 'PUBLICADO' ? foto.url : null })),
    ...this.pendientes().map((foto, indice) => ({ clave: `nueva-${foto.preview}`, origen: 'nueva' as const,
      indice, url: foto.preview }))
  ]);
  readonly fotoActiva = computed<FotoGaleria | null>(() => this.fotosGaleria().find(foto => foto.clave === this.claveFotoActiva())
    ?? this.fotosGaleria()[0] ?? null);
  readonly indiceFotoActiva = computed(() => this.fotosGaleria().findIndex(foto => foto.clave === this.fotoActiva()?.clave));
  readonly actualizada = output<PublicacionExperiencia>();
  readonly guardada = output<PublicacionExperiencia>();
  readonly cerrado = output<void>();
  descripcion = '';
  reservaId: number | null = null;
  private readonly api = inject(ExperienciasService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly privadas = inject(ExperienciasPrivadasService);
  private readonly envios = inject(ExperienciasEnviosService);
  private readonly avisoContenidoId = signal<number | null>(null);
  // El editor es un dialog modal: el toast debe verse dentro de su capa superior.
  readonly avisoContenido = computed(() => this.toast.toasts().find(t => t.id === this.avisoContenidoId() && !t.leaving));
  cerrarAvisoContenido(): void {
    const id = this.avisoContenidoId();
    if (id !== null) this.toast.dismiss(id);
    this.avisoContenidoId.set(null);
  }
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly campoDescripcion = viewChild<ElementRef<HTMLTextAreaElement>>('campoDescripcion');
  private ultimaDescripcion: string | null = null;
  private apertura = 0;
  private readonly cambioUsuario = new Subject<void>();
  constructor() {
    effect(onCleanup => {
      const campo = this.campoDescripcion()?.nativeElement;
      if (!campo) return;
      if (!this.galeriaEscritorio()) {
        campo.style.removeProperty('height');
        campo.style.removeProperty('overflow-y');
        this.ultimaDescripcion = null;
        return;
      }
      if (typeof ResizeObserver === 'undefined') return;
      let ancho = -1;
      const observador = new ResizeObserver(entradas => {
        const actual = entradas[0]?.contentRect.width ?? campo.clientWidth;
        if (actual === ancho) return;
        ancho = actual;
        this.ajustarDescripcion();
      });
      observador.observe(campo);
      onCleanup(() => observador.disconnect());
    });
    afterNextRender(() => {
      const media = window.matchMedia('(min-width: 1024px)');
      const actualizarGaleria = () => this.galeriaEscritorio.set(media.matches);
      actualizarGaleria();
      media.addEventListener('change', actualizarGaleria);
      this.destroyRef.onDestroy(() => media.removeEventListener('change', actualizarGaleria));
    });
    let usuarioAnterior = this.permisos.usuario()?.id;
    effect(() => {
      const usuario = this.permisos.usuario()?.id;
      if (usuario !== usuarioAnterior) {
        usuarioAnterior = usuario;
        untracked(() => {
          this.cambioUsuario.next(); this.reiniciar(); this.abierto.set(false); this.guardando.set(false);
        });
      }
    });
    this.destroyRef.onDestroy(() => this.limpiarPreviews());
    afterEveryRender(() => {
      const dialogo = this.dialogo().nativeElement;
      if (this.abierto() && !dialogo.open) dialogo.showModal();
      else if (!this.abierto() && dialogo.open) dialogo.close();
      if (this.abierto() && this.galeriaEscritorio() && this.campoDescripcion()?.nativeElement.value !== this.ultimaDescripcion) {
        this.ajustarDescripcion();
      }
    });
  }

  experienciaVinculada(): boolean {
    return this.esEdicion() || this.reservas().some(reserva => reserva.id === this.reservaId);
  }
  ajustarDescripcion(): void {
    const campo = this.campoDescripcion()?.nativeElement;
    if (!this.galeriaEscritorio() || !campo) return;
    campo.style.height = '0px';
    const altura = campo.scrollHeight;
    campo.style.height = `${Math.max(120, Math.min(280, altura))}px`;
    campo.style.overflowY = altura > 280 ? 'auto' : 'hidden';
    this.ultimaDescripcion = campo.value;
  }

  async abrirCrear(reservaId: number | null = null): Promise<void> {
    if (!this.permisos.esCliente()) {
      if (!this.permisos.puedeInteractuar()) this.permisos.iniciarSesion();
      else this.toast.warning('Solo los clientes pueden compartir una experiencia.');
      return;
    }
    if (this.guardando() || this.cargandoReservas()) return;
    this.reiniciar(); this.reservaId = reservaId;
    const apertura = this.apertura;
    await this.cargarReservas();
    if (this.destroyRef.destroyed || apertura !== this.apertura) return;
    if (this.error()) { this.toast.error(this.error()); return; }
    if (!this.reservas().length) {
      this.toast.warning('No tienes reservas disponibles para publicar. Necesitas una excursión completada que aún no tenga una publicación.');
      return;
    }
    this.abierto.set(true);
    this.reproductorMusic.detener();
  }
  abrirEditar(publicacion: PublicacionExperiencia): void {
    if (this.guardando() || this.envios.ocupado(publicacion.id) || !this.permisos.puedeEditarPublicacion(publicacion.autorId)) return;
    this.reiniciar();
    this.publicacion.set(publicacion); this.descripcion = publicacion.descripcion; this.abierto.set(true);
    this.musica.set(publicacion.musica ?? null);
    this.reproductorMusic.detener();
  }
  cerrar(): void {
    if (this.guardando() || !this.abierto()) return;
    this.apertura++; this.limpiarPreviews(); this.abierto.set(false);
    if (this.dialogo().nativeElement.open) this.dialogo().nativeElement.close();
    this.cerrado.emit();
  }
  cancelarDialogo(evento: Event): void {
    evento.preventDefault();
    this.cerrar();
  }
  async cargarReservas(): Promise<void> {
    const apertura = this.apertura;
    this.cargandoReservas.set(true);
    try {
      const reservas = await this.esperar(this.api.reservasCompletadas());
      if (apertura === this.apertura) {
        this.reservas.set(reservas);
        this.reservaId = reservas.length === 1 ? reservas[0].id
          : reservas.some(reserva => reserva.id === this.reservaId) ? this.reservaId : null;
      }
    } catch (e) { if (apertura === this.apertura) this.error.set(errorExperiencias(e)); }
    finally { if (apertura === this.apertura) this.cargandoReservas.set(false); }
  }
  seleccionarFotos(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    if (input.files) this.agregarFotos(Array.from(input.files));
    input.value = '';
  }
  seleccionarFotoGaleria(clave: string): void {
    if (this.fotosGaleria().some(foto => foto.clave === clave)) this.claveFotoActiva.set(clave);
  }
  navegarFotos(direccion: -1 | 1): void {
    const foto = this.fotosGaleria()[this.indiceFotoActiva() + direccion];
    if (foto) this.claveFotoActiva.set(foto.clave);
  }
  quitarFotoGaleria(foto: FotoGaleria): void {
    if (this.guardando()) return;
    const fotos = this.fotosGaleria();
    const indice = fotos.findIndex(actual => actual.clave === foto.clave);
    if (indice < 0) return;
    const actual = fotos[indice];
    if (this.fotoActiva()?.clave === foto.clave) {
      this.claveFotoActiva.set(fotos[indice + 1]?.clave ?? fotos[indice - 1]?.clave ?? null);
    }
    // Conservar los mecanismos existentes: ID persistido o indice de archivo nuevo.
    if (actual.origen === 'guardada') this.eliminarFoto(actual.id);
    else this.quitarPendiente(actual.indice);
  }
  agregarFotos(archivos: File[]): void {
    if (this.guardando()) return;
    this.error.set('');
    if (archivos.length > this.cuposFotos()) { this.error.set('Solo puedes incluir cinco fotografías en total.'); return; }
    if (archivos.some(f => !/\.(jpe?g|png)$/i.test(f.name) ||
        (!!f.type && !['image/jpeg', 'image/png'].includes(f.type)) || f.size === 0 || f.size > 5 * 1024 * 1024)) {
      this.error.set('Selecciona fotografías JPG o PNG no vacías, de hasta 5 MB cada una.'); return;
    }
    this.pendientes.update(lista => [...lista, ...archivos.map(archivo => ({ archivo, preview: URL.createObjectURL(archivo) }))]);
  }
  quitarPendiente(indice: number): void {
    if (this.guardando()) return;
    const foto = this.pendientes()[indice];
    if (!foto) return;
    URL.revokeObjectURL(foto.preview); this.pendientes.update(lista => lista.filter((_, i) => i !== indice));
  }
  eliminarFoto(fotoId: number): void {
    if (this.guardando() || !this.fotografias().some(f => f.id === fotoId)) return;
    this.fotosEliminadas.update(ids => new Set([...ids, fotoId]));
  }
  async guardar(): Promise<void> {
    if (this.guardando()) return;
    if (!this.permisos.esCliente()) { this.error.set('Solo un cliente puede publicar.'); return; }
    if (!this.descripcion.trim() || this.descripcion.trim().length > 1000) { this.error.set('Escribe una descripción de 1 a 1000 caracteres.'); return; }
    if (!this.publicacion() && !this.reservas().some(r => r.id === this.reservaId)) { this.error.set('Selecciona una reserva completada.'); return; }
    this.cerrarAvisoContenido();
    this.guardando.set(true); this.error.set('');
    const apertura = this.apertura;
    const usuario = this.permisos.usuario()?.id;
    try {
      const recibida = await this.envios.guardar({
        publicacion: this.publicacion(), reservaId: this.reservaId, descripcion: this.descripcion,
        archivos: this.pendientes().map(f => f.archivo), eliminarFotos: [...this.fotosEliminadas()], musica: this.musica()
      });
      if (this.destroyRef.destroyed || apertura !== this.apertura || usuario !== this.permisos.usuario()?.id) return;
      this.publicacion.set(recibida);
      this.guardando.set(false);
      this.cerrar();
      this.actualizada.emit(recibida);
      // La subida y la consulta continuan en el coordinador, fuera del modal.
      this.guardada.emit(recibida);
    } catch (e) {
      if (this.destroyRef.destroyed || apertura !== this.apertura) return;
      const mensaje = errorExperiencias(e);
      if (esLenguajeOfensivo(e)) this.avisoContenidoId.set(this.toast.contenidoNoPermitido(mensaje));
      else this.error.set(mensaje);
    } finally {
      if (!this.destroyRef.destroyed && apertura === this.apertura) this.guardando.set(false);
    }
  }
  async recargarPublicacion(): Promise<void> {
    const publicacion = this.publicacion();
    if (!publicacion || this.guardando()) return;
    this.guardando.set(true); this.error.set('');
    try { this.actualizar(await this.esperar(this.api.propia(publicacion.id))); }
    catch (e) { this.error.set(errorExperiencias(e)); }
    finally { this.guardando.set(false); }
  }
  private actualizar(publicacion: PublicacionExperiencia): void {
    this.publicacion.set(publicacion);
    this.musica.set(publicacion.musica ?? null);
    this.privadas.guardarPublicacion(publicacion);
    this.actualizada.emit(publicacion);
  }
  private esperar<T>(peticion: Observable<T>): Promise<T> {
    return firstValueFrom(peticion.pipe(takeUntil(this.cambioUsuario), takeUntilDestroyed(this.destroyRef)));
  }
  private limpiarPreviews(): void { this.pendientes().forEach(f => URL.revokeObjectURL(f.preview)); this.pendientes.set([]); }
  private reiniciar(): void {
    this.claveFotoActiva.set(null);
    this.musica.set(null);
    this.fotosEliminadas.set(new Set());
    this.cerrarAvisoContenido();
    this.apertura++; this.limpiarPreviews(); this.publicacion.set(null); this.reservas.set([]);
    this.descripcion = ''; this.reservaId = null; this.error.set(''); this.cargandoReservas.set(false);
  }
}
