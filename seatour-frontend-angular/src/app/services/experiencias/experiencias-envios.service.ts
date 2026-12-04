import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { exhaustMap, firstValueFrom, Observable, Subject, Subscription, takeUntil, timeout, timer } from 'rxjs';
import { ExperienciasService } from './experiencias.service';
import { ExperienciasPermisosService } from './experiencias-permisos.service';
import { ExperienciasPrivadasService } from './experiencias-privadas.service';
import { PublicacionExperiencia } from './experiencias.models';
import { MusicaPublicacion } from '../music/music.models';

export type FaseEnvio = 'cargando' | 'revisando' | 'lista' | 'revision' | 'bloqueada' | 'error';
export interface EnvioExperiencia {
  clave: number; autorId: number; publicacion: PublicacionExperiencia | null;
  fase: FaseEnvio; envioCompleto: boolean; mensaje?: string;
}
export interface GuardarExperiencia {
  musica?: MusicaPublicacion | null;
  publicacion: PublicacionExperiencia | null; reservaId: number | null; descripcion: string;
  archivos: File[]; eliminarFotos: number[];
}

/** Único coordinador de creación/edición. Vive fuera del editor y nunca ejecuta evaluaciones. */
@Injectable({ providedIn: 'root' })
export class ExperienciasEnviosService {
  private readonly api = inject(ExperienciasService);
  private readonly permisos = inject(ExperienciasPermisosService);
  private readonly privadas = inject(ExperienciasPrivadasService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cambiosSesion = new Subject<void>();
  private readonly registros = signal<EnvioExperiencia[]>([]);
  private readonly consultas = new Map<number, Subscription>();
  private secuencia = 0;
  readonly envios = computed(() => this.registros().filter(e => e.autorId === this.permisos.usuario()?.id));

  constructor() {
    let usuario = this.permisos.usuario()?.id;
    effect(() => {
      const actual = this.permisos.usuario()?.id;
      if (actual === usuario) return;
      usuario = actual;
      untracked(() => {
        this.cambiosSesion.next();
        this.consultas.forEach(c => c.unsubscribe()); this.consultas.clear(); this.registros.set([]);
      });
    });
    this.destroyRef.onDestroy(() => this.consultas.forEach(c => c.unsubscribe()));
  }

  porPublicacion(id: number): EnvioExperiencia | undefined { return this.envios().find(e => e.publicacion?.id === id); }
  ocupado(id: number): boolean {
    const fase = this.porPublicacion(id)?.fase;
    return fase === 'cargando' || fase === 'revisando' || fase === 'lista';
  }
  private vigente(envio: EnvioExperiencia): boolean {
    return envio.autorId === this.permisos.usuario()?.id && this.registros().some(e => e.clave === envio.clave);
  }
  private cambiar(envio: EnvioExperiencia, cambios: Partial<EnvioExperiencia>): void {
    if (!this.vigente(envio)) return;
    Object.assign(envio, cambios);
    this.registros.update(lista => lista.map(e => e.clave === envio.clave ? { ...envio } : e));
  }
  private recibir(envio: EnvioExperiencia, p: PublicacionExperiencia): void {
    if (!this.vigente(envio)) return;
    if (p.autorId !== envio.autorId) throw new Error('Respuesta de publicación no válida');
    this.cambiar(envio, { publicacion: p }); this.privadas.guardarPublicacion(p);
  }
  private esperar<T>(peticion: Observable<T>): Promise<T> {
    return firstValueFrom(peticion.pipe(takeUntil(this.cambiosSesion), takeUntilDestroyed(this.destroyRef)));
  }

  /** Devuelve la primera recepción real; el resto de archivos continúa al cerrar/destruir el editor. */
  async guardar(datos: GuardarExperiencia): Promise<PublicacionExperiencia> {
    const autorId = this.permisos.usuario()?.id;
    if (!autorId || !this.permisos.esCliente()) throw new Error('Inicia sesión para publicar');
    if (datos.publicacion && (datos.publicacion.autorId !== autorId || this.ocupado(datos.publicacion.id)))
      throw new Error('La publicación todavía se está procesando');
    if (datos.publicacion) this.olvidar(datos.publicacion.id);
    const envio: EnvioExperiencia = { clave: ++this.secuencia, autorId, publicacion: datos.publicacion,
      fase: 'cargando', envioCompleto: false };
    this.registros.update(lista => [envio, ...lista]);
    const operaciones: (() => Observable<PublicacionExperiencia>)[] = [];
    const cambiaMusica = datos.musica !== undefined && ((datos.musica?.cancionId ?? null) !== (datos.publicacion?.musica?.cancionId ?? null)
      || (datos.musica?.inicioSegundo ?? null) !== (datos.publicacion?.musica?.inicioSegundo ?? null));
    const musica = datos.musica === undefined ? undefined : {
      cancionId: datos.musica?.cancionId ?? null, inicioSegundo: datos.musica?.inicioSegundo ?? null
    };
    if (!datos.publicacion) operaciones.push(() => this.api.crear(datos.reservaId!, datos.descripcion, musica));
    else if (datos.publicacion.descripcion !== datos.descripcion.trim() || cambiaMusica)
      operaciones.push(() => this.api.editar(envio.publicacion!, datos.descripcion, cambiaMusica ? musica : undefined));
    datos.eliminarFotos.forEach(id => operaciones.push(() => this.api.eliminarFoto(envio.publicacion!.id, id)));
    datos.archivos.forEach(archivo => operaciones.push(() => this.api.subirFoto(envio.publicacion!.id, archivo)));
    try {
      if (operaciones.length) this.recibir(envio, await this.esperar(operaciones.shift()!()));
      else {
        // Guardar sin cambios también requiere una lectura del servidor antes de cerrar.
        const estado = await this.esperar(this.api.estadoPublicacion(envio.publicacion!.id));
        if (estado.publicacionId !== envio.publicacion!.id || estado.version !== envio.publicacion!.version)
          throw new Error('La publicación cambió');
      }
      if (!this.vigente(envio) || !envio.publicacion) throw new Error('La sesión cambió');
      void this.completarEnvio(envio, operaciones);
      return envio.publicacion;
    } catch (error) {
      if (this.vigente(envio)) {
        if (envio.publicacion && !(error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500))
          this.cambiar(envio, { fase: 'error', mensaje: 'No se pudo confirmar el envío. Revisa su estado antes de volver a guardar.' });
        else this.registros.update(lista => lista.filter(e => e.clave !== envio.clave));
      }
      throw error;
    }
  }

  private async completarEnvio(envio: EnvioExperiencia, operaciones: (() => Observable<PublicacionExperiencia>)[]): Promise<void> {
    try {
      for (const operacion of operaciones) {
        if (!this.vigente(envio)) return;
        this.recibir(envio, await this.esperar(operacion()));
      }
      if (!this.vigente(envio)) return;
      this.cambiar(envio, { envioCompleto: true }); this.consultar(envio);
    } catch {
      this.cambiar(envio, { fase: 'error', mensaje: 'No se pudieron guardar todos los cambios. El envío recibido se conserva; revisa las fotografías antes de intentarlo otra vez.' });
    }
  }

  /** Sustituye comprobantes antiguos por el mismo seguimiento, sin reenviar texto o archivos. */
  observar(p: PublicacionExperiencia): void {
    if (!this.permisos.esAutor(p.autorId) || this.porPublicacion(p.id)) return;
    const envio: EnvioExperiencia = { clave: ++this.secuencia, autorId: p.autorId!, publicacion: p,
      fase: 'revisando', envioCompleto: true };
    this.registros.update(lista => [envio, ...lista]); this.consultar(envio);
  }
  reintentar(envio: EnvioExperiencia): void {
    const actual = this.registros().find(e => e.clave === envio.clave);
    if (actual?.envioCompleto && actual.fase === 'error') this.consultar(actual);
  }
  async paraEditar(envio: EnvioExperiencia): Promise<PublicacionExperiencia> {
    if (!envio.publicacion || !this.vigente(envio)) throw new Error('Envío no disponible');
    const p = await this.esperar(this.api.propia(envio.publicacion.id).pipe(timeout(15000)));
    if (!this.vigente(envio) || !this.permisos.esAutor(p.autorId)) throw new Error('La sesión cambió');
    this.cambiar(envio, { publicacion: p });
    return p;
  }
  private consultar(envio: EnvioExperiencia): void {
    const p = envio.publicacion;
    if (!p || !this.vigente(envio)) return;
    this.consultas.get(envio.clave)?.unsubscribe();
    this.cambiar(envio, { fase: 'revisando', mensaje: undefined });
    this.consultas.set(envio.clave, timer(0, 4000).pipe(
      exhaustMap(() => this.api.estadoPublicacion(p.id).pipe(timeout(15000))),
      takeUntil(this.cambiosSesion), takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: estado => {
        if (!this.vigente(envio)) return;
        if (estado.publicacionId !== p.id || estado.comentarioId !== null) {
          this.fallarConsulta(envio); return;
        }
        if (estado.oculto) {
          this.consultas.get(envio.clave)?.unsubscribe(); this.cambiar(envio, { fase: 'bloqueada' }); return;
        }
        if (estado.version !== p.version) { this.fallarConsulta(envio); return; }
        if (estado.estado === 'REVISION_ADMIN') {
          this.consultas.get(envio.clave)?.unsubscribe(); this.cambiar(envio, { fase: 'revision' }); return;
        }
        if (estado.estado === 'PUBLICADO' && estado.visiblePublicamente && !estado.retenido && !estado.contextoRetenido) {
          this.consultas.get(envio.clave)?.unsubscribe(); void this.confirmarPublica(envio);
        } else if (estado.estado === 'PUBLICADO') {
          this.fallarConsulta(envio);
        }
      }, error: () => this.fallarConsulta(envio)
    }));
  }
  private async confirmarPublica(envio: EnvioExperiencia): Promise<void> {
    try {
      const p = await this.esperar(this.api.detalle(envio.publicacion!.id).pipe(timeout(15000)));
      if (!this.vigente(envio)) return;
      if (p.id !== envio.publicacion!.id || p.version !== envio.publicacion!.version || p.estadoPublicacionIA !== 'PUBLICADO')
        throw new Error('La disponibilidad cambió');
      this.privadas.quitarPublicacion(p.id);
      this.cambiar(envio, { fase: 'lista', publicacion: p });
      // Breve confirmación accesible, después de verificar estado y contenido público reales.
      timer(1200).pipe(takeUntil(this.cambiosSesion), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        if (this.vigente(envio)) this.olvidar(p.id);
      });
    } catch { this.fallarConsulta(envio); }
  }
  private fallarConsulta(envio: EnvioExperiencia): void {
    this.consultas.get(envio.clave)?.unsubscribe();
    this.cambiar(envio, { fase: 'error', mensaje: 'No pudimos confirmar el estado actual. Tu envío se conserva y no lo mostramos como publicado.' });
  }
  olvidar(id: number): void {
    this.registros().filter(e => e.publicacion?.id === id).forEach(e => {
      this.consultas.get(e.clave)?.unsubscribe(); this.consultas.delete(e.clave);
    });
    this.registros.update(lista => lista.filter(e => e.publicacion?.id !== id));
  }
}
