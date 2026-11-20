import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { SelectorEmojis } from './selector-emojis';
import { formatearFechaRelativaExperiencia, relojExperiencias } from './fecha-relativa-experiencia';
import { afterEveryRender, Component, computed, DestroyRef, effect, ElementRef, inject, input, output, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ExperienciasInteraccionesService } from '../../services/experiencias/experiencias-interacciones.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { ComentarioExperiencia, EstadoPreventivoRespuesta } from '../../services/experiencias/experiencias.models';
import { ExperienciasPrivadasService } from '../../services/experiencias/experiencias-privadas.service';
import { EstadoPublicacionExperiencia, confirmacionEnvioExperiencia } from './estado-publicacion-experiencia';
import { errorExperiencias, esLenguajeOfensivo } from '../../services/experiencias/experiencias-error';
import { ToastService } from '../../services/toast.service';
import { ReportarExperiencia } from './reportar-experiencia';

@Component({
  selector: 'app-comentarios-experiencia', standalone: true, imports: [AvatarUsuario, FormsModule, NgTemplateOutlet, SelectorEmojis, ReportarExperiencia, EstadoPublicacionExperiencia],
  templateUrl: './comentarios-experiencia.html',
  styleUrls: ['./comentarios-experiencia.css', './comentarios-experiencia.responsive.scss']
})
export class ComentariosExperiencia {
  readonly publicacionId = input.required<number>();
  readonly principalId = input<number | null>(null);
  readonly revisionRespuestas = input(0);
  readonly envioProvisionalVisible = input(false);
  readonly respuestaPublicada = input<ComentarioExperiencia | null>(null);
  readonly publicadas = signal<Partial<Record<number, ComentarioExperiencia>>>({});
  readonly solicitarRespuesta = output<ComentarioExperiencia>();
  readonly respuestaRecibida = output<void>();
  readonly respondiendo = signal<{ comentarioId: number; enRespuestaAId: number; autor: string } | null>(null);
  readonly provisional = signal<{ autorId: number; autorNombre: string; texto: string; principalId: number | null } | null>(null);
  private enfocarProvisional = false;
  private readonly elementosProvisionales = viewChildren<ElementRef<HTMLElement>>('envioProvisional');
  private borradorComentario = '';

  comenzarRespuesta(comentario: ComentarioExperiencia): void {
    if (comentario.estadoPublicacionIA !== 'PUBLICADO') return;
    if (!this.autorizado()) return;
    if (this.principalId() !== null) {
      this.solicitarRespuesta.emit(comentario);
      return;
    }
    if (!this.respondiendo()) {
      this.borradorComentario = this.texto;
      this.texto = '';
    }
    this.cancelarEdicion();
    this.error.set('');
    this.respondiendo.set({ comentarioId: comentario.principalId ?? comentario.id,
      enRespuestaAId: comentario.id, autor: comentario.autorNombre });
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
  readonly estadoCambiado = output<void>();
  readonly privadas = inject(ExperienciasPrivadasService);
  readonly enviosPrivados = computed(() => this.privadas.comentarios().filter(x => x.publicacionId === this.publicacionId()));
  private perteneceAlHilo(principal: number | null, hilo: number | null): boolean {
    return principal === hilo || (hilo === null && principal !== null && !this.comentarios().some(c => c.id === principal));
  }
  provisionalDelHilo(hilo: number | null) {
    const envio = this.provisional();
    return envio && this.permisos.esAutor(envio.autorId) && this.perteneceAlHilo(envio.principalId, hilo) ? envio : null;
  }
  privadosDelHilo(hilo: number | null) {
    return this.enviosPrivados().filter(x => this.perteneceAlHilo(x.comentario.principalId ?? null, hilo))
      .sort((a, b) => Date.parse(a.comentario.creadaEn) - Date.parse(b.comentario.creadaEn) || a.comentario.id - b.comentario.id);
  }
  tieneEnviosEnHilo(hilo: number | null): boolean {
    return this.provisionalDelHilo(hilo) !== null || this.privadosDelHilo(hilo).length > 0;
  }
  consultaAutomaticaComentario(id: number): boolean {
    return this.enviosPrivados().slice(0, 3).some(x => x.comentario.id === id);
  }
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
  private readonly mensajes = viewChildren<ElementRef<HTMLElement>>('mensaje');
  private objetivoVista: number | null = null;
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
      if (this.enfocarProvisional && this.elementosProvisionales().length) {
        this.elementosProvisionales()[0].nativeElement.scrollIntoView({ block: 'nearest' });
        this.enfocarProvisional = false;
      }
      if (this.objetivoVista !== null) {
        const mensaje = this.mensajes().find(item => item.nativeElement.dataset['comentarioId'] === String(this.objetivoVista));
        if (mensaje) {
          mensaje.nativeElement.scrollIntoView({ block: 'nearest' });
          if (!this.cargando()) this.objetivoVista = null;
        }
      }
      const campo = this.campoComentario()?.nativeElement;
      if (!campo) return;
      campo.style.height = 'auto';
      campo.style.height = `${Math.min(campo.scrollHeight, 60)}px`;
    });
    effect(onCleanup => {
      this.publicacionId(); this.principalId(); this.revisionRespuestas();
      this.permisos.usuario()?.id;
      untracked(() => { this.provisional.set(null); this.enfocarProvisional = false; this.ocupado.set(false); this.cancelarEdicion(); this.respondiendo.set(null); this.borradorComentario = ''; this.texto = ''; this.respuestasAbiertas.set(new Set()); this.comentarios.set([]); this.pagina = -1; this.recargar(); });
      onCleanup(() => { this.lectura?.unsubscribe(); this.escritura?.unsubscribe(); });
    });
    effect(() => {
      const publicada = this.respuestaPublicada();
      if (publicada) untracked(() => {
        this.recargar(publicada);
        this.respuestaRecibida.emit();
      });
    });
  }
  alRecibirRespuesta(id: number): void {
    this.publicadas.update(actual => {
      const siguientes = { ...actual };
      delete siguientes[id];
      return siguientes;
    });
  }
  recargarHilo(id: number): void { this.recargar(undefined, id); }
  recargar(publicada?: ComentarioExperiencia, raizId?: number): void {
    this.lectura?.unsubscribe();
    const hastaPagina = Math.max(0, this.pagina);
    this.objetivoVista = raizId ?? publicada?.id ?? null;
    // Conservar componentes y borradores mientras se reúne la nueva instantánea pública.
    this.cargar(0, publicada, raizId, [], hastaPagina);
  }
  cargarMas(): void { if (!this.cargando() && this.haySiguiente()) this.cargar(this.pagina + 1); }
  private cargar(pagina: number, publicada?: ComentarioExperiencia, raizId?: number,
    acumulados?: ComentarioExperiencia[], hastaPagina = 0): void {
    this.cargando.set(true); this.error.set('');
    this.lectura = this.api.comentarios(this.publicacionId(), pagina, 20, this.principalId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => {
        if (acumulados !== undefined) {
          const reunidos = [...acumulados, ...r.comentarios];
          const objetivo = raizId ?? publicada?.id;
          if (r.haySiguiente && (r.pagina < hastaPagina || (objetivo !== undefined && !reunidos.some(c => c.id === objetivo)))) {
            this.cargar(r.pagina + 1, publicada, raizId, reunidos, hastaPagina); return;
          }
          r = { ...r, comentarios: reunidos };
        }
        this.comentarios.update(lista => {
          const anteriores = acumulados !== undefined || pagina === 0 ? [] : lista;
          const unicos = new Map([...anteriores, ...r.comentarios].map(c => [c.id, c]));
          return [...unicos.values()].filter(c => c.estadoPublicacionIA === 'PUBLICADO')
            .sort((a, b) => Date.parse(a.creadaEn) - Date.parse(b.creadaEn) || a.id - b.id);
        });
        this.pagina = r.pagina; this.haySiguiente.set(r.haySiguiente);
        for (const c of r.comentarios) {
          const privada = this.privadas.comentarios().find(x => x.comentario.id === c.id);
          if (c.estadoPublicacionIA === 'PUBLICADO' && privada && c.version >= privada.comentario.version)
            this.privadas.quitarComentario(c.id);
        }
        if (raizId && !r.comentarios.some(c => c.id === raizId) && r.haySiguiente) {
          this.cargar(r.pagina + 1, publicada, raizId); return;
        }
        if (publicada && !r.comentarios.some(c => c.id === publicada.id)) {
          if (r.haySiguiente) { this.cargar(r.pagina + 1, publicada); return; }
          // Si dejó de ser visible, respetar la respuesta actual del servidor.
          this.comentarios.update(lista => lista.filter(c => c.id !== publicada.id));
        }
        this.cargando.set(false);
      },
      error: e => { this.cargando.set(false); this.error.set(errorExperiencias(e)); }
    });
  }
  crear(): void {
    if (this.principalId() !== null || !this.autorizado()) return;
    if (!this.texto.trim() || this.texto.trim().length > 500) { this.error.set('Escribe un comentario de 1 a 500 caracteres.'); return; }
    this.ocupado.set(true); this.error.set('');
    const respuesta = this.respondiendo();
    const autor = this.permisos.usuario()!;
    this.provisional.set({ autorId: autor.id, autorNombre: autor.nombre, texto: this.texto.trim(), principalId: respuesta?.comentarioId ?? null });
    this.enfocarProvisional = true;
    if (respuesta) this.abrirRespuestas(respuesta.comentarioId);
    this.escritura = this.api.comentar(this.publicacionId(), this.texto, respuesta?.comentarioId ?? null,
      respuesta?.enRespuestaAId ?? null).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: publicada => {
        this.texto = ''; this.borradorComentario = ''; this.respondiendo.set(null); this.ocupado.set(false);
        this.privadas.guardarComentario(this.publicacionId(), publicada);
        this.provisional.set(null);
        if (publicada.estadoPublicacionIA !== 'PUBLICADO') {
          return; // No insertar en el hilo público ni incrementar contadores.
        }
        if (respuesta) {
          this.abrirRespuestas(respuesta.comentarioId);
          this.publicadas.update(actual => ({ ...actual, [respuesta.comentarioId]: publicada }));
          this.recargarHilo(respuesta.comentarioId);
        } else {
          this.recargar(publicada);
        }
        this.estadoCambiado.emit();
      },
      error: e => { this.provisional.set(null); this.enfocarProvisional = false; this.fallo(e); }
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
        next: r => {
          this.privadas.guardarComentario(this.publicacionId(), r);
          if (r.estadoPublicacionIA !== 'PUBLICADO') {
            this.comentarios.update(lista => lista.filter(c => c.id !== r.id));
            this.estadoCambiado.emit();
          } else {
            this.recargar(r);
            this.estadoCambiado.emit();
          }
          this.toast.info(confirmacionEnvioExperiencia(r.estadoPublicacionIA));
          this.ocupado.set(false); this.cancelarEdicion();
        },
        error: e => this.fallo(e)
      });
  }
  eliminar(comentario: ComentarioExperiencia): void {
    if (!this.autorizado() || !this.permisos.esAutor(comentario.autorId)) return;
    this.ocupado.set(true); this.error.set('');
    this.escritura = this.api.eliminarComentario(this.publicacionId(), comentario.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.ocupado.set(false); this.cancelarEdicion();
        this.privadas.quitarComentario(comentario.id);
        if (this.respondiendo()?.comentarioId === comentario.id) this.cancelarRespuesta();
        this.estadoCambiado.emit(); this.recargar(); },
      error: e => this.fallo(e)
    });
  }
  private autorizado(): boolean {
    if (!this.permisos.puedeInteractuar()) { this.permisos.iniciarSesion(); return false; }
    return !this.ocupado();
  }
  alConsultarEstado(estado: EstadoPreventivoRespuesta): void {
    const envio = this.enviosPrivados().find(x => x.comentario.id === estado.comentarioId);
    if (!envio || envio.comentario.version !== estado.version) return;
    if (estado.visiblePublicamente) {
      const comentario = { ...envio.comentario, estadoPublicacionIA: estado.estado };
      if (comentario.principalId) {
        this.abrirRespuestas(comentario.principalId);
        this.publicadas.update(actual => ({ ...actual, [comentario.principalId!]: comentario }));
        this.recargarHilo(comentario.principalId);
      } else this.recargar(comentario);
      this.estadoCambiado.emit();
    } else if (estado.retenido) {
      this.privadas.guardarComentario(this.publicacionId(), { ...envio.comentario, estadoPublicacionIA: estado.estado });
    }
  }
  private fallo(error: unknown): void {
    this.ocupado.set(false);
    const mensaje = errorExperiencias(error);
    if (esLenguajeOfensivo(error)) this.toast.contenidoNoPermitido(mensaje);
    else this.error.set(mensaje);
  }
}
