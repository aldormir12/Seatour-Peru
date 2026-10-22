import { SelectorEmojis } from './selector-emojis';
import { afterEveryRender, Component, computed, DestroyRef, effect, ElementRef, inject, output, signal, untracked, viewChild } from '@angular/core';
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
import { confirmacionEnvioExperiencia } from './estado-publicacion-experiencia';

@Component({
  selector: 'app-editor-experiencia', standalone: true, imports: [FormsModule, DatePipe, SelectorEmojis],
  templateUrl: './editor-experiencia.html', styleUrl: './editor-experiencia.css'
})
export class EditorExperiencia {
  readonly permisos = inject(ExperienciasPermisosService);
  readonly abierto = signal(false);
  readonly publicacion = signal<PublicacionExperiencia | null>(null);
  readonly reservas = signal<Reserva[]>([]);
  readonly cargandoReservas = signal(false);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly pendientes = signal<FotoPendiente[]>([]);
  readonly fotografias = computed(() => this.publicacion()?.fotografias ?? []);
  readonly esEdicion = computed(() => this.publicacion() !== null);
  readonly cuposFotos = computed(() => 5 - this.fotografias().length - this.pendientes().length);
  readonly actualizada = output<PublicacionExperiencia>();
  readonly guardada = output<PublicacionExperiencia>();
  readonly cerrado = output<void>();
  descripcion = '';
  reservaId: number | null = null;
  private readonly api = inject(ExperienciasService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly privadas = inject(ExperienciasPrivadasService);
  private readonly avisoContenidoId = signal<number | null>(null);
  // El editor es un dialog modal: el toast debe verse dentro de su capa superior.
  readonly avisoContenido = computed(() => this.toast.toasts().find(t => t.id === this.avisoContenidoId() && !t.leaving));
  cerrarAvisoContenido(): void {
    const id = this.avisoContenidoId();
    if (id !== null) this.toast.dismiss(id);
    this.avisoContenidoId.set(null);
  }
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private apertura = 0;
  private readonly cambioUsuario = new Subject<void>();
  constructor() {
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
    });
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
      this.toast.warning('Necesitas completar una excursión para compartir tu experiencia');
      return;
    }
    this.abierto.set(true);
  }
  abrirEditar(publicacion: PublicacionExperiencia): void {
    if (this.guardando() || !this.permisos.puedeEditarPublicacion(publicacion.autorId)) return;
    this.reiniciar(); this.publicacion.set(publicacion); this.descripcion = publicacion.descripcion; this.abierto.set(true);
  }
  cerrar(): void {
    if (this.guardando() || !this.abierto()) return;
    this.apertura++; this.limpiarPreviews(); this.abierto.set(false); this.cerrado.emit();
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
  async eliminarFoto(fotoId: number): Promise<void> {
    const publicacion = this.publicacion();
    if (!publicacion || this.guardando()) return;
    this.guardando.set(true); this.error.set('');
    try { this.actualizar(await this.esperar(this.api.eliminarFoto(publicacion.id, fotoId))); }
    catch (e) { this.error.set(errorExperiencias(e)); }
    finally { this.guardando.set(false); }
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
      const anterior = this.publicacion();
      const publicacion = anterior && anterior.descripcion === this.descripcion.trim() ? anterior : await this.esperar(anterior
        ? this.api.editar(anterior, this.descripcion) : this.api.crear(this.reservaId!, this.descripcion));
      if (this.destroyRef.destroyed || apertura !== this.apertura || usuario !== this.permisos.usuario()?.id) return;
      this.actualizar(publicacion); // Conservar ID y versión si falla una foto; no volver a crear.
      while (this.pendientes().length) {
        const foto = this.pendientes()[0];
        const guardada = await this.esperar(this.api.subirFoto(this.publicacion()!.id, foto.archivo));
        if (this.destroyRef.destroyed || apertura !== this.apertura || usuario !== this.permisos.usuario()?.id) return;
        this.actualizar(guardada);
        URL.revokeObjectURL(foto.preview); this.pendientes.update(lista => lista.slice(1));
      }
      this.guardada.emit(this.publicacion()!);
      this.toast.info(confirmacionEnvioExperiencia(this.publicacion()!.estadoPublicacionIA));
      this.guardando.set(false); this.cerrar();
    } catch (e) {
      if (this.destroyRef.destroyed || apertura !== this.apertura) return;
      const mensaje = errorExperiencias(e);
      if (esLenguajeOfensivo(e)) this.avisoContenidoId.set(this.toast.contenidoNoPermitido(mensaje));
      else this.error.set(mensaje);
    }
    finally { this.guardando.set(false); }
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
    this.privadas.guardarPublicacion(publicacion);
    this.actualizada.emit(publicacion);
  }
  private esperar<T>(peticion: Observable<T>): Promise<T> {
    return firstValueFrom(peticion.pipe(takeUntil(this.cambioUsuario), takeUntilDestroyed(this.destroyRef)));
  }
  private limpiarPreviews(): void { this.pendientes().forEach(f => URL.revokeObjectURL(f.preview)); this.pendientes.set([]); }
  private reiniciar(): void {
    this.cerrarAvisoContenido();
    this.apertura++; this.limpiarPreviews(); this.publicacion.set(null); this.reservas.set([]);
    this.descripcion = ''; this.reservaId = null; this.error.set(''); this.cargandoReservas.set(false);
  }
}
