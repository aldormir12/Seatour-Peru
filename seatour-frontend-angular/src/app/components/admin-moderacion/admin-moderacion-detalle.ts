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
  GestionIncidenteSolicitud, IncidenteDetalle, PaginaIncidentes, ResolucionIncidente, TipoContenidoIncidente,
  EvaluacionIaDetalle, ContextualDetalle
} from '../../services/experiencias/experiencias-incidentes.models';
import { MOTIVOS_DENUNCIA } from '../../services/experiencias/experiencias-denuncias.service';
import type { MotivoDenuncia } from '../../services/experiencias/experiencias-denuncias.service';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { ToastService } from '../../services/toast.service';
import { ConfirmacionService } from '../../services/confirmacion.service';
import { AdminModeracionInspeccion } from './admin-moderacion-inspeccion';
import type { EstadoPublicacionIA } from '../../services/experiencias/experiencias.models';
import { estadoDelCaso, visibilidadDelContenido, origenComprensible } from './moderacion-presentacion';

type AccionAdministrativa = 'CONFIRMAR' | 'DESCARTAR' | 'OCULTAR_TEMPORALMENTE';
type RegistroCronologia = { clave: string; fecha: string; historico: boolean } & (
  { tipo: 'denuncia'; denuncia: DenunciaDetalle } |
  { tipo: 'evento'; evento: EventoModeracionDetalle } |
  { tipo: 'evaluacion'; evaluacion: EvaluacionIaDetalle } |
  { tipo: 'contexto'; evaluacion: EvaluacionIaDetalle; contextual: ContextualDetalle }
);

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
  readonly estadoDelCaso = estadoDelCaso;
  readonly origenComprensible = origenComprensible;
  readonly visibilidadDelContenido = visibilidadDelContenido;
  estadoPreventivo(estado: EstadoPublicacionIA | undefined): string {
    switch (estado) {
      case 'PENDIENTE_OPENAI': return 'En espera del análisis automático';
      case 'PENDIENTE_GROQ': return 'En espera del análisis de contexto';
      case 'REVISION_ADMIN': return 'Pendiente de revisión humana';
      case 'PUBLICADO': return 'Análisis preventivo finalizado';
      default: return 'Estado preventivo no disponible';
    }
  }
  readonly pieAcciones = viewChild<TemplateRef<unknown>>('pieAcciones');
  readonly inspeccionIa = viewChild<AdminModeracionInspeccion>('ia');
  readonly denunciasConsultadas = computed(() => {
    const registros = new Map<number, DenunciaDetalle>();
    const actual = this.denuncias.datos();
    for (const pagina of this.denuncias.cache.values()) for (const denuncia of pagina.elementos) registros.set(denuncia.id, denuncia);
    for (const denuncia of actual?.elementos ?? []) registros.set(denuncia.id, denuncia);
    return [...registros.values()];
  });
  readonly eventosConsultados = computed(() => {
    const registros = new Map<number, EventoModeracionDetalle>();
    // Leer la señal para actualizar también cuando cambie una página en caché.
    const actual = this.auditoria.datos();
    for (const pagina of this.auditoria.cache.values()) for (const evento of pagina.elementos) registros.set(evento.id, evento);
    for (const evento of actual?.elementos ?? []) registros.set(evento.id, evento);
    return [...registros.values()].sort((a, b) => Date.parse(a.creadaEn) - Date.parse(b.creadaEn) || a.id - b.id);
  });
  readonly sancionAutomaticaOriginal = computed(() => this.eventosConsultados().find(e => e.origen === 'IA' && e.accion === 'OCULTADO'));
  readonly cierreAutomaticoOriginal = computed(() => {
    const sancion = this.sancionAutomaticaOriginal();
    return sancion ? this.eventosConsultados().find(e => e.origen === 'IA' && e.accion === 'CERRADO'
      && ((e.ciclo !== null && sancion.ciclo !== null && e.ciclo === sancion.ciclo)
        || (e.evaluacionIaId !== null && e.evaluacionIaId === sancion.evaluacionIaId))
      && Date.parse(e.creadaEn) >= Date.parse(sancion.creadaEn)) : undefined;
  });
  readonly responsableResolucion = computed(() => {
    const incidente = this.detalle()?.incidente;
    if (!incidente || incidente.estado !== 'CERRADO') return '';
    if (incidente.cierreAutomaticoIa) return 'Resolución automática';
    const cierre = [...this.eventosConsultados()].reverse().find(e => e.accion === 'CERRADO' && e.ciclo === incidente.ciclo);
    return cierre ? `Registrada por: ${origenComprensible(cierre.origen).toLowerCase()}` : '';
  });
  readonly analisisPresentado = computed(() => {
    const ia = this.inspeccionIa();
    const registros = ia?.evaluacionesConsultadas() ?? [];
    const sancion = this.sancionAutomaticaOriginal();
    const asociado = sancion?.evaluacionIaId != null ? registros.find(r => r.inicial.id === sancion.evaluacionIaId) : undefined;
    const aplicado = asociado ?? (sancion?.evaluacionIaId != null ? undefined : [...registros].filter(r => r.inicial.aplicadaEn || r.contextuales.some(c => c.bloqueoAutomaticoAplicado))
      .sort((a, b) => Date.parse(a.inicial.aplicadaEn ?? a.contextuales.find(c => c.bloqueoAutomaticoAplicado)?.aplicadaEn ?? a.inicial.solicitadaEn)
        - Date.parse(b.inicial.aplicadaEn ?? b.contextuales.find(c => c.bloqueoAutomaticoAplicado)?.aplicadaEn ?? b.inicial.solicitadaEn))[0]);
    const elegido = aplicado ?? registros.find(r => r.inicial.id === ia?.resumenIa()?.id);
    if (!elegido) return null;
    const contextuales = elegido.contextuales.filter(c => c.evaluacionInicialId === elegido.inicial.id);
    const contextual = contextuales.find(c => c.bloqueoAutomaticoAplicado) ?? [...contextuales].sort((a, b) => Date.parse(b.creadaEn) - Date.parse(a.creadaEn))[0];
    return { evaluacion: elegido.inicial, contextual, sustentacion: !!aplicado };
  });
  readonly cronologia = computed(() => {
    const incidente = this.detalle()?.incidente;
    if (!incidente) return [];
    const registros: RegistroCronologia[] = [];
    for (const denuncia of this.denunciasConsultadas()) {
      registros.push({ clave: `denuncia-${denuncia.id}`, fecha: denuncia.creadaEn, tipo: 'denuncia', denuncia,
        historico: denuncia.ciclo !== incidente.ciclo || denuncia.versionContenido !== incidente.versionContenido });
    }
    for (const evento of this.eventosConsultados()) {
      registros.push({ clave: `evento-${evento.id}`, fecha: evento.creadaEn, tipo: 'evento', evento,
        historico: (evento.ciclo !== null && evento.ciclo !== incidente.ciclo) || evento.versionContenido !== incidente.versionContenido });
    }
    const ia = this.inspeccionIa();
    for (const coordinada of ia?.evaluacionesConsultadas() ?? []) {
      const evaluacion = coordinada.inicial;
      const historico = !evaluacion.coincideVersionActual || evaluacion.estado === 'OBSOLETA';
      registros.push({ clave: `evaluacion-${evaluacion.id}`, fecha: evaluacion.evaluadaEn ?? evaluacion.solicitadaEn,
        tipo: 'evaluacion', evaluacion, historico });
      for (const contextual of coordinada.contextuales) {
        registros.push({ clave: `contexto-${contextual.id}`, fecha: contextual.evaluadaEn ?? contextual.creadaEn,
          tipo: 'contexto', evaluacion, contextual,
          historico: historico || contextual.evaluacionInicialId !== evaluacion.id || contextual.estado === 'OBSOLETA' || contextual.estado === 'ADMIN_PRIORITARIO' });
      }
    }
    // Ordenar la unión de páginas, nunca concatenar bloques en el orden de llegada.
    // Instant puede incluir precisión inferior al milisegundo que Date.parse descarta.
    return registros.sort((a, b) => this.compararFechaRegistro(a.fecha, b.fecha)
      || this.secuenciaRegistro(a) - this.secuenciaRegistro(b)
      || a.tipo.localeCompare(b.tipo));
  });
  private compararFechaRegistro(a: string, b: string): number {
    const milisegundos = Date.parse(a) - Date.parse(b);
    if (milisegundos) return milisegundos;
    const fraccion = (fecha: string) => Number((fecha.match(/\.(\d+)(?:Z|[+-]\d{2}:\d{2})$/)?.[1] ?? '')
      .padEnd(9, '0').slice(3, 9));
    return fraccion(a) - fraccion(b);
  }
  private secuenciaRegistro(registro: RegistroCronologia): number {
    switch (registro.tipo) {
      case 'evento': return registro.evento.id;
      case 'denuncia': return registro.denuncia.id;
      case 'evaluacion': return registro.evaluacion.id;
      case 'contexto': return registro.contextual.id;
    }
  }
  readonly accionesRelevantes = computed(() => this.cronologia().filter(r =>
    r.tipo === 'evento' ? r.evento.accion !== 'EVIDENCIA_REVELADA' :
    r.tipo === 'evaluacion' ? r.evaluacion.decision !== null :
    r.tipo === 'contexto' ? r.contextual.decisionContextual !== null : true));
  tituloRegistro(registro: RegistroCronologia): string {
    const ia = this.inspeccionIa();
    if (registro.tipo === 'denuncia') return `Denuncia de usuario: ${this.etiquetaMotivo(registro.denuncia.motivo)}`;
    if (registro.tipo === 'evaluacion') return ia?.hallazgoOpenai(registro.evaluacion) ?? 'Análisis de OpenAI';
    if (registro.tipo === 'contexto') return ia?.hallazgoGroq(registro.contextual) ?? 'Análisis de contexto de Groq';
    const evento = registro.evento;
    const responsable = evento.origen === 'IA' ? 'La IA' : evento.origen === 'ADMIN' ? 'El moderador' : evento.origen === 'USUARIO' ? 'El usuario' : 'El sistema';
    const acciones: Record<AccionEventoModeracion, string> = {
      ABIERTO: 'abrió el caso', DENUNCIA_REGISTRADA: 'registró una denuncia', EN_REVISION: 'pasó el caso a revisión',
      CERRADO: 'cerró el caso', REABIERTO: 'reabrió el caso', OCULTADO: 'ocultó el contenido', RESTAURADO: 'restauró o liberó el contenido', EVIDENCIA_REVELADA: 'consultó la fotografía original'
    };
    return `${responsable} ${acciones[evento.accion]}${evento.resolucion ? ': ' + this.etiquetaResolucion(evento.resolucion).toLowerCase() : ''}.`;
  }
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
  private readonly origenIaConfirmado = signal(false);
  private readonly paginasAuditadas = signal<ReadonlySet<number>>(new Set());
  private readonly totalPaginasAuditoria = signal<number | null>(null);
  readonly auditoriaOrigenCompleta = computed(() => this.totalPaginasAuditoria() !== null &&
    this.paginasAuditadas().size === this.totalPaginasAuditoria());
  readonly origenRevision = computed(() => {
    const denuncias = (this.detalle()?.incidente.denunciasTotal ?? 0) > 0;
    const automatico = this.origenIaConfirmado() || this.eventosConsultados().some(e => e.origen === 'IA');
    return automatico ? denuncias ? 'Revisión automática y denuncia de usuario' : 'Revisión automática'
      : denuncias ? 'Denuncia de usuario' : this.eventosConsultados().some(e => e.origen === 'ADMIN') ? 'Intervención del moderador' : 'Origen por confirmar';
  });
  readonly motivosDenunciados = computed(() => {
    const ciclo = this.detalle()?.incidente.ciclo;
    return [...new Set(this.denunciasConsultadas().filter(d => d.ciclo === ciclo)
      .map(d => this.etiquetaMotivo(d.motivo)))];
  });
  readonly confirmando = signal(false);
  readonly guardando = signal(false);
  readonly motivoRetiro = signal<Exclude<MotivoDenuncia, 'OTRO'> | ''>('');
  readonly motivosRetiro = MOTIVOS_DENUNCIA.filter(motivo => motivo.valor !== 'OTRO');
  readonly errorAccion = signal('');
  readonly conflicto = signal('');
  readonly accionesDisponibles = computed(() => {
    const incidente = this.detalle()?.incidente;
    const acciones: { accion: AccionAdministrativa; texto: string }[] = [];
    if (!incidente || this.cargando()) return acciones;
    if (incidente.estado !== 'CERRADO' && incidente.denunciasCiclo > 0
        && incidente.visiblePublicamente && !incidente.eliminado && !incidente.oculto
        && incidente.contenido.estadoPublicacionIA === 'PUBLICADO')
      acciones.push({ accion: 'OCULTAR_TEMPORALMENTE', texto: 'Ocultar temporalmente' });
    acciones.push({ accion: 'CONFIRMAR', texto: 'Confirmar infracción y retirar contenido' },
      { accion: 'DESCARTAR', texto: 'Descartar infracción' });
    return acciones;
  });
  readonly tituloAccion = computed(() => ({
    CONFIRMAR: 'Confirmar infracción y retirar contenido', DESCARTAR: 'Descartar infracción',
    OCULTAR_TEMPORALMENTE: 'Ocultar temporalmente'
  })[this.accionSeleccionada() ?? 'CONFIRMAR']);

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
        if (!this.denuncias.consultado) this.cargarDenuncias(0);
        if (!this.auditoria.consultado) this.cargarAuditoria(0);
        if (this.focoTrasRecarga) { this.focoTrasRecarga = false; this.enfocarAcciones(); }
      },
      error: error => {
        this.error.set(errorExperiencias(error));
        this.cargando.set(false);
        this.toast.error(this.error());
      }
    });
  }

  prepararAccion(accion: AccionAdministrativa, evento: Event): void {
    if (this.guardando() || this.confirmando() || !this.accionesDisponibles().some(opcion => opcion.accion === accion)) return;
    this.focoAccion = evento.currentTarget instanceof HTMLElement ? evento.currentTarget : null;
    this.reiniciarFormulario();
    this.accionSeleccionada.set(accion);
    const contexto = this.contexto;
    requestAnimationFrame(() => {
      if (this.destruido || contexto !== this.contexto || this.accionSeleccionada() !== accion) return;
      document.getElementById(accion === 'CONFIRMAR' ? 'incidente-motivo' : 'moderacion-confirmar-accion')?.focus({ preventScroll: true });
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
    if (!this.accionesDisponibles().some(opcion => opcion.accion === accion)) return;
    const confirmar = accion === 'CONFIRMAR';
    const temporal = accion === 'OCULTAR_TEMPORALMENTE';
    const motivo = confirmar ? this.motivoRetiro() : null;
    if (confirmar && !motivo) {
      this.errorAccion.set('Selecciona un motivo predefinido de retiro.');
      return;
    }
    this.errorAccion.set('');
    const datos: GestionIncidenteSolicitud = {
      version: incidente.version,
      versionContenido: incidente.versionContenido,
      resolucion: confirmar ? 'INFRACCION_CONFIRMADA' : 'SIN_INFRACCION',
      motivo: motivo || null,
      correccionExcepcional: incidente.estado === 'CERRADO'
    };
    const titulo = this.tituloAccion();
    const mensaje = (datos.correccionExcepcional ? 'Corrección excepcional de una resolución cerrada. Se conservará la decisión anterior en auditoría.\n' : '')
      + (temporal ? 'El contenido dejará de mostrarse públicamente mientras se revisa la denuncia. '
          + 'El incidente seguirá en revisión, sin confirmar infracción, eliminar contenido ni liberar la reserva.'
        : confirmar
        ? 'Se retirará lógicamente el contenido, se cerrará el incidente y se notificará al autor si se aplica un nuevo retiro. '
          + (incidente.tipoContenido === 'PUBLICACION' ? 'La reserva quedará disponible para publicar nuevamente. ' : '')
          + 'Las fotografías y el historial se conservarán. Motivo: ' + this.etiquetaMotivo(motivo as MotivoDenuncia) + '.'
        : 'El incidente se cerrará sin sanción. Se permitirá la visibilidad si cumple las demás condiciones. '
          + 'No se restauran eliminaciones del autor ni publicaciones cuya reserva ya esté ocupada.');
    const contexto = this.contexto;
    this.confirmando.set(true);
    const confirmado = await this.confirmacion.confirmar({
      titulo, mensaje, variante: confirmar ? 'danger' : 'warning',
      textoConfirmar: temporal ? 'Ocultar temporalmente' : confirmar ? 'Confirmar y retirar' : 'Descartar infracción'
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
    const operacion = temporal
      ? this.api.ocultarTemporalmente(incidente.id, { version: incidente.version, versionContenido: incidente.versionContenido })
      : this.api.gestionar(incidente.id, datos);
    this.operacion = operacion.subscribe({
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
        if (!this.denuncias.consultado) this.cargarDenuncias(paginaDenuncias);
        if (!this.auditoria.consultado) this.cargarAuditoria(paginaAuditoria);
        this.actualizado.emit();
        this.enfocarAcciones();
        this.toast.success(temporal ? 'Contenido oculto temporalmente. El incidente sigue en revisión.' : 'Incidente resuelto y cerrado.');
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
    this.motivoRetiro.set('');
    this.errorAccion.set('');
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
    if (!datos || panel.cargando() || this.paginas(datos) <= 1 || (direccion === -1 ? datos.pagina === 0 : !datos.haySiguiente || datos.pagina + 1 >= this.paginas(datos))) return;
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
    return { ABIERTO: 'Apertura', DENUNCIA_REGISTRADA: 'Denuncia registrada', EN_REVISION: 'En revisión', CERRADO: 'Cierre', REABIERTO: 'Reapertura', OCULTADO: 'Ocultación', RESTAURADO: 'Restauración', EVIDENCIA_REVELADA: 'Fotografía original consultada por el moderador' }[accion];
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
