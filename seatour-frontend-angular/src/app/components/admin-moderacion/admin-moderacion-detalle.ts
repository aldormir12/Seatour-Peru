import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, TemplateRef, computed, inject, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import type { Observable, Subscription } from 'rxjs';
import { tap } from 'rxjs';
import { ExperienciasIncidentesService } from '../../services/experiencias/experiencias-incidentes.service';
import type {
  AccionEventoModeracion, DenunciaDetalle, EstadoIncidente, EventoModeracionDetalle,
  GestionIncidenteSolicitud, IncidenteDetalle, PaginaIncidentes, ResolucionIncidente, TipoContenidoIncidente
} from '../../services/experiencias/experiencias-incidentes.models';
import { MOTIVOS_DENUNCIA } from '../../services/experiencias/experiencias-denuncias.service';
import type { MotivoDenuncia } from '../../services/experiencias/experiencias-denuncias.service';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { ToastService } from '../../services/toast.service';
import { ConfirmacionService } from '../../services/confirmacion.service';
import { AdminModeracionInspeccion } from './admin-moderacion-inspeccion';
import type { EstadoPublicacionIA } from '../../services/experiencias/experiencias.models';

type AccionAdministrativa = 'REVISAR' | 'OCULTAR' | 'RESTAURAR' | 'CERRAR';

class HistorialPaginado<T> {
  readonly datos = signal<PaginaIncidentes<T> | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  paginaSolicitada = 0;
  solicitud?: Subscription;
  consultado = false;
  readonly cache = new Map<number, PaginaIncidentes<T>>();

  limpiar(): void {
    this.solicitud?.unsubscribe();
    this.datos.set(null);
    this.cargando.set(false);
    this.error.set('');
    this.paginaSolicitada = 0;
    this.consultado = false;
    this.cache.clear();
  }
}

@Component({
  selector: 'app-admin-moderacion-detalle',
  standalone: true,
  imports: [CommonModule, FormsModule, AdminModeracionInspeccion],
  templateUrl: './admin-moderacion-detalle.html',
  styleUrl: './admin-moderacion-detalle.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminModeracionDetalle {
  estadoPreventivo(estado: EstadoPublicacionIA | undefined): string {
    switch (estado) {
      case 'PENDIENTE_OPENAI': return 'Retenido · analizando con OpenAI';
      case 'PENDIENTE_GROQ': return 'Retenido · comprobación contextual adicional';
      case 'REVISION_ADMIN': return 'Retenido · pendiente de revisión ADMIN';
      case 'PUBLICADO': return 'Control preventivo liberado';
      default: return 'Estado preventivo no disponible';
    }
  }
  readonly pieAcciones = viewChild<TemplateRef<unknown>>('pieAcciones');
  readonly accionSeleccionada = signal<AccionAdministrativa | null>(null);
  private focoAccion: HTMLElement | null = null;
  private focoTrasRecarga = false;
  readonly actualizado = output<void>();
  readonly incidenteCambiado = output<void>();
  private readonly api = inject(ExperienciasIncidentesService);
  private readonly toast = inject(ToastService);
  private readonly confirmacion = inject(ConfirmacionService);
  private solicitud?: Subscription;
  private operacion?: Subscription;
  private contexto = 0;
  private destruido = false;
  private auditoriaMostrarUltimos = false;
  private id: number | null = null;
  readonly detalle = signal<IncidenteDetalle | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly mostrarFotosContexto = signal(false);
  readonly denuncias = new HistorialPaginado<DenunciaDetalle>();
  readonly auditoria = new HistorialPaginado<EventoModeracionDetalle>();
  readonly pestana = signal<'ia' | 'denuncias' | 'auditoria'>('ia');
  readonly pestanas = [
    { id: 'ia', titulo: 'Evaluación IA' }, { id: 'denuncias', titulo: 'Denuncias' }, { id: 'auditoria', titulo: 'Auditoría' }
  ] as const;
  private readonly origenIaConfirmado = signal(false);
  private readonly paginasAuditadas = signal<ReadonlySet<number>>(new Set());
  private readonly totalPaginasAuditoria = signal<number | null>(null);
  readonly auditoriaOrigenCompleta = computed(() => this.totalPaginasAuditoria() !== null &&
    this.paginasAuditadas().size === this.totalPaginasAuditoria());
  readonly origenRevision = computed(() => {
    const denuncias = (this.detalle()?.incidente.denunciasCiclo ?? 0) > 0;
    return this.origenIaConfirmado() ? denuncias ? 'IA y denuncias' : 'IA' : denuncias ? 'Denuncias' : 'Origen por confirmar';
  });
  readonly confirmando = signal(false);
  readonly guardando = signal(false);
  readonly nota = signal('');
  readonly resolucion = signal<ResolucionIncidente | ''>('');
  readonly visibilidadCierre = signal<'MANTENER' | 'OCULTAR' | 'RESTAURAR'>('MANTENER');
  readonly errorAccion = signal('');
  readonly conflicto = signal('');
  readonly accionesDisponibles = computed(() => {
    const incidente = this.detalle()?.incidente;
    const acciones: { accion: AccionAdministrativa; texto: string }[] = [];
    if (!incidente || this.cargando() || incidente.estado === 'CERRADO') return acciones;
    if (!incidente.eliminado) acciones.push(incidente.oculto
      ? { accion: 'RESTAURAR', texto: 'Restaurar contenido' }
      : { accion: 'OCULTAR', texto: 'Ocultar contenido' });
    if (incidente.estado === 'ABIERTO') acciones.push({ accion: 'REVISAR', texto: 'Pasar a revisión' });
    acciones.push({ accion: 'CERRAR', texto: 'Resolver' });
    return acciones;
  });
  readonly tituloAccion = computed(() => ({
    REVISAR: 'Pasar a revisión', OCULTAR: 'Ocultar contenido', RESTAURAR: 'Restaurar contenido', CERRAR: 'Resolver y cerrar'
  })[this.accionSeleccionada() ?? 'CERRAR']);

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.destruido = true;
      this.contexto++;
      if (this.confirmando()) this.confirmacion.responder(false);
      this.solicitud?.unsubscribe();
      this.operacion?.unsubscribe();
      this.denuncias.limpiar();
      this.auditoria.limpiar();
    });
    const ruta = inject(ActivatedRoute);
    ruta.paramMap.pipe(takeUntilDestroyed(destroyRef)).subscribe(params => {
      if (this.confirmando()) this.confirmacion.responder(false);
      this.operacion?.unsubscribe();
      this.guardando.set(false);
      this.confirmando.set(false);
      this.conflicto.set('');
      const valor = params.get('id') ?? '';
      this.pestana.set('ia');
      this.id = /^[1-9]\d*$/.test(valor) && Number.isSafeInteger(Number(valor)) ? Number(valor) : null;
      this.cargar();
      this.incidenteCambiado.emit();
    });
  }

  puedeSalir(): boolean {
    return !this.guardando() && !this.confirmando();
  }

  cargar(): void {
    if (this.guardando() || this.confirmando()) return;
    this.contexto++;
    this.mostrarFotosContexto.set(false);
    this.solicitud?.unsubscribe();
    this.denuncias.limpiar();
    this.auditoria.limpiar();
    this.auditoriaMostrarUltimos = false;
    this.origenIaConfirmado.set(false);
    this.paginasAuditadas.set(new Set());
    this.totalPaginasAuditoria.set(null);
    this.detalle.set(null);
    this.reiniciarFormulario();
    this.error.set('');
    if (this.id === null) {
      this.cargando.set(false);
      this.error.set('El identificador del incidente no es válido.');
      return;
    }
    this.cargando.set(true);
    this.solicitud = this.api.detalle(this.id).subscribe({
      next: detalle => {
        this.detalle.set(detalle);
        this.cargando.set(false);
        this.asegurarPestana();
        if (this.focoTrasRecarga) { this.focoTrasRecarga = false; this.enfocarAcciones(); }
      },
      error: error => {
        this.error.set(errorExperiencias(error));
        this.cargando.set(false);
        this.toast.error(this.error());
      }
    });
  }

  cambiarResolucion(resolucion: ResolucionIncidente | ''): void {
    this.resolucion.set(resolucion);
    if (resolucion === 'SIN_INFRACCION' && this.visibilidadCierre() === 'OCULTAR') {
      this.visibilidadCierre.set('MANTENER');
    }
    this.errorAccion.set('');
  }

  prepararAccion(accion: AccionAdministrativa, evento: Event): void {
    if (this.guardando() || this.confirmando() || !this.accionesDisponibles().some(opcion => opcion.accion === accion)) return;
    this.focoAccion = evento.currentTarget instanceof HTMLElement ? evento.currentTarget : null;
    this.reiniciarFormulario();
    this.accionSeleccionada.set(accion);
    const contexto = this.contexto;
    requestAnimationFrame(() => {
      if (this.destruido || contexto !== this.contexto || this.accionSeleccionada() !== accion) return;
      document.getElementById('incidente-nota')?.focus({ preventScroll: true });
    });
  }

  cancelarAccion(): void {
    if (this.guardando() || this.confirmando()) return;
    this.reiniciarFormulario();
    this.enfocarAcciones(true);
  }

  private enfocarAcciones(devolverAlBoton = false): void {
    const contexto = this.contexto;
    requestAnimationFrame(() => {
      if (this.destruido || contexto !== this.contexto) return;
      const boton = this.focoAccion?.isConnected ? this.focoAccion
        : this.focoAccion?.id ? document.getElementById(this.focoAccion.id) : null;
      const destino = devolverAlBoton && boton ? boton : document.getElementById('moderacion-acciones');
      destino?.focus({ preventScroll: true });
    });
  }

  async ejecutar(accion: AccionAdministrativa): Promise<void> {
    const detalle = this.detalle();
    if (!detalle || this.cargando() || this.guardando() || this.confirmando()) return;
    const incidente = detalle.incidente;
    if (incidente.estado === 'CERRADO') return;
    if (accion === 'REVISAR' && incidente.estado !== 'ABIERTO') return;
    if ((accion === 'OCULTAR' || accion === 'RESTAURAR') &&
        (incidente.eliminado || (accion === 'OCULTAR' ? incidente.oculto : !incidente.oculto))) return;

    const nota = this.nota().trim();
    const resolucion = accion === 'CERRAR' ? this.resolucion() : null;
    const oculto = accion === 'OCULTAR' ? true : accion === 'RESTAURAR' ? false :
      accion === 'CERRAR' && !incidente.eliminado && this.visibilidadCierre() !== 'MANTENER'
        ? this.visibilidadCierre() === 'OCULTAR' : null;
    this.errorAccion.set('');
    if (nota.length > 1000) {
      this.errorAccion.set('La nota no puede superar los 1000 caracteres.');
      return;
    }
    if (accion === 'CERRAR' && (!nota || !resolucion)) {
      this.errorAccion.set('Para cerrar, selecciona una resolución e indica una nota.');
      return;
    }
    if (accion === 'CERRAR' && ((resolucion === 'CONTENIDO_ELIMINADO') !== incidente.eliminado ||
        (resolucion === 'SIN_INFRACCION' && oculto === true))) {
      this.errorAccion.set('La resolución y la visibilidad deben corresponder al estado actual del contenido.');
      return;
    }

    const datos: GestionIncidenteSolicitud = {
      version: incidente.version,
      versionContenido: incidente.versionContenido,
      estado: accion === 'CERRAR' ? 'CERRADO' : 'EN_REVISION',
      resolucion: resolucion || null,
      oculto,
      nota: nota || null
    };
    const titulo = accion === 'CERRAR' ? 'Resolver y cerrar incidente' : accion === 'REVISAR' ? 'Pasar a revisión' :
      accion === 'OCULTAR' ? 'Ocultar contenido' : 'Restaurar contenido';
    const visibilidad = oculto === null ? 'Conservar la ocultación actual.' : oculto ? 'Ocultar el contenido.' :
      'Retirar la ocultación de este contenido. Su visibilidad también depende de la publicación y del hilo.';
    const resumenNota = nota.length > 160 ? nota.slice(0, 160) + '… (se registrará la nota completa)' : nota;
    const mensaje = `Incidente #${incidente.id} · Versión ${incidente.version} · Contenido versión ${incidente.versionContenido}\n` +
      (datos.resolucion ? `Resolución: ${this.etiquetaResolucion(datos.resolucion)}.\n` : 'El incidente quedará en revisión.\n') +
      visibilidad + (nota ? `\nNota: ${resumenNota}` : '');
    const contexto = this.contexto;
    this.confirmando.set(true);
    const confirmado = await this.confirmacion.confirmar({
      titulo, mensaje, variante: accion === 'CERRAR' || accion === 'OCULTAR' ? 'danger' : 'warning',
      textoConfirmar: accion === 'CERRAR' ? 'Resolver y cerrar' : 'Confirmar'
    });
    if (this.destruido || contexto !== this.contexto) return;
    this.confirmando.set(false);
    if (!confirmado || this.detalle() !== detalle) {
      requestAnimationFrame(() => {
        if (!this.destruido && contexto === this.contexto) document.getElementById('moderacion-confirmar-accion')?.focus({ preventScroll: true });
      });
      return;
    }
    this.guardando.set(true);
    this.operacion = this.api.gestionar(incidente.id, datos).subscribe({
      next: actualizado => {
        this.guardando.set(false);
        this.detalle.set(actualizado);
        this.reiniciarFormulario();
        this.conflicto.set('');
        const paginaDenuncias = this.denuncias.paginaSolicitada;
        const paginaAuditoria = this.auditoria.paginaSolicitada;
        this.denuncias.limpiar(); this.auditoria.limpiar();
        this.denuncias.paginaSolicitada = paginaDenuncias;
        this.auditoria.paginaSolicitada = paginaAuditoria;
        this.paginasAuditadas.set(new Set()); this.totalPaginasAuditoria.set(null);
        this.asegurarPestana();
        this.actualizado.emit();
        this.enfocarAcciones();
        this.toast.success(accion === 'CERRAR' ? 'Incidente resuelto y cerrado.' : 'Acción administrativa registrada.');
      },
      error: error => {
        this.guardando.set(false);
        if (error instanceof HttpErrorResponse && (error.status === 409 || error.status === 0 || error.status >= 500)) {
          const mensaje = error.status === 409 ? errorExperiencias(error) :
            'No se pudo confirmar el resultado de la operación. Se consultará el estado actual antes de permitir otro envío.';
          this.conflicto.set(mensaje + ' Revisa los datos actualizados y prepara una nueva decisión.');
          this.toast.warning(this.conflicto());
          this.focoTrasRecarga = true;
          this.cargar();
        } else {
          this.errorAccion.set(errorExperiencias(error));
          this.toast.error(this.errorAccion());
          requestAnimationFrame(() => {
            if (!this.destruido && contexto === this.contexto) document.getElementById('moderacion-confirmar-accion')?.focus({ preventScroll: true });
          });
        }
      }
    });
  }

  private reiniciarFormulario(): void {
    this.accionSeleccionada.set(null);
    this.nota.set('');
    this.resolucion.set('');
    this.visibilidadCierre.set('MANTENER');
    this.errorAccion.set('');
  }

  seleccionarPestana(pestana: 'ia' | 'denuncias' | 'auditoria'): void {
    this.pestana.set(pestana);
    this.asegurarPestana();
  }

  tecladoPestanas(evento: KeyboardEvent): void {
    const actual = this.pestanas.findIndex(opcion => opcion.id === this.pestana());
    const indice = evento.key === 'Home' ? 0 : evento.key === 'End' ? 2 :
      evento.key === 'ArrowRight' ? (actual + 1) % 3 : evento.key === 'ArrowLeft' ? (actual + 2) % 3 : -1;
    if (indice < 0) return;
    const seleccion = this.pestanas[indice];
    if (!seleccion) return;
    evento.preventDefault();
    this.seleccionarPestana(seleccion.id);
    document.getElementById('moderacion-tab-' + this.pestana())?.focus({ preventScroll: true });
  }

  private asegurarPestana(): void {
    if (!this.detalle()) return;
    if (this.pestana() === 'denuncias' && !this.denuncias.consultado) this.cargarDenuncias();
    if (this.pestana() === 'auditoria' && !this.auditoria.consultado) this.cargarAuditoria();
  }

  cargarDenuncias(pagina = this.denuncias.paginaSolicitada): void {
    this.cargarHistorial(this.denuncias, (id, numero) => this.api.denuncias(id, numero), pagina);
  }

  cargarAuditoria(pagina = this.auditoria.paginaSolicitada, mostrarUltimos = this.auditoriaMostrarUltimos): void {
    this.auditoriaMostrarUltimos = mostrarUltimos;
    this.cargarHistorial(this.auditoria, (id, numero) => this.api.eventos(id, numero).pipe(tap(datos => {
      const total = Math.max(1, Math.ceil(datos.total / datos.tamanio));
      const paginas = this.totalPaginasAuditoria() === total ? new Set(this.paginasAuditadas()) : new Set<number>();
      paginas.add(datos.pagina);
      this.totalPaginasAuditoria.set(total);
      this.paginasAuditadas.set(paginas);
      if (datos.elementos.some(evento => evento.ciclo === this.detalle()?.incidente.ciclo && evento.origen === 'IA')) {
        this.origenIaConfirmado.set(true);
      }
    })), pagina, mostrarUltimos);
  }

  paginar(tipo: 'denuncias' | 'auditoria', direccion: -1 | 1): void {
    const panel = tipo === 'denuncias' ? this.denuncias : this.auditoria;
    const datos = panel.datos();
    if (!datos || panel.cargando() || (direccion === -1 ? datos.pagina === 0 : !datos.haySiguiente)) return;
    if (tipo === 'denuncias') this.cargarDenuncias(datos.pagina + direccion);
    else this.cargarAuditoria(datos.pagina + direccion, false);
  }

  paginas(datos: PaginaIncidentes<unknown>): number { return Math.max(1, Math.ceil(datos.total / datos.tamanio)); }

  etiquetaEstado(estado: EstadoIncidente | null): string {
    return estado === null ? 'Sin registro' : { ABIERTO: 'Abierto', EN_REVISION: 'En revisión', CERRADO: 'Cerrado' }[estado];
  }
  claseEstado(estado: EstadoIncidente): string {
    return { ABIERTO: 'bg-sky-50 text-sky-700', EN_REVISION: 'bg-amber-50 text-amber-700', CERRADO: 'bg-slate-100 text-slate-600' }[estado];
  }
  etiquetaTipo(tipo: TipoContenidoIncidente): string {
    return { PUBLICACION: 'Publicación', COMENTARIO: 'Comentario', RESPUESTA: 'Respuesta' }[tipo];
  }
  etiquetaResolucion(resolucion: ResolucionIncidente): string {
    return { INFRACCION_CONFIRMADA: 'Infracción confirmada', SIN_INFRACCION: 'Sin infracción', CONTENIDO_ELIMINADO: 'Contenido eliminado' }[resolucion];
  }
  etiquetaMotivo(motivo: MotivoDenuncia): string {
    return MOTIVOS_DENUNCIA.find(opcion => opcion.valor === motivo)?.etiqueta ?? motivo;
  }
  etiquetaAccion(accion: AccionEventoModeracion): string {
    return { ABIERTO: 'Apertura', DENUNCIA_REGISTRADA: 'Denuncia registrada', EN_REVISION: 'En revisión', CERRADO: 'Cierre', REABIERTO: 'Reapertura', OCULTADO: 'Ocultación', RESTAURADO: 'Restauración' }[accion];
  }
  ocultacion(valor: boolean | null): string { return valor === null ? 'Sin registro' : valor ? 'Oculto' : 'No oculto'; }

  private cargarHistorial<T>(panel: HistorialPaginado<T>, leer: (id: number, pagina: number) => Observable<PaginaIncidentes<T>>, pagina: number, mostrarUltimos = false): void {
    if (this.id === null || !this.detalle()) return;
    if (panel.cargando() && panel.paginaSolicitada === pagina) return;
    panel.solicitud?.unsubscribe();
    panel.consultado = true;
    panel.paginaSolicitada = pagina;
    const cache = panel.cache.get(pagina);
    if (cache && !mostrarUltimos && !panel.error()) {
      panel.datos.set(cache); panel.cargando.set(false); return;
    }
    panel.datos.set(null);
    panel.error.set('');
    panel.cargando.set(true);
    const contexto = this.contexto;
    panel.solicitud = leer(this.id, pagina).subscribe({
      next: datos => {
        if (contexto !== this.contexto || this.destruido) return;
        panel.cargando.set(false);
        const ultima = Math.max(0, Math.ceil(datos.total / datos.tamanio) - 1);
        if ((mostrarUltimos && datos.pagina !== ultima) || (datos.pagina > 0 && datos.elementos.length === 0)) {
          this.cargarHistorial(panel, leer, mostrarUltimos ? ultima : Math.max(0, Math.min(datos.pagina - 1, ultima)));
          return;
        }
        panel.datos.set(datos);
        panel.cache.set(datos.pagina, datos);
        panel.paginaSolicitada = datos.pagina;
        panel.cargando.set(false);
      },
      error: error => {
        if (contexto !== this.contexto || this.destruido) return;
        panel.error.set(errorExperiencias(error));
        panel.cargando.set(false);
        this.toast.error(panel.error());
      }
    });
  }
}
