import type { MotivoDenuncia } from './experiencias-denuncias.service';
import type { EstadoPublicacionIA, EstadoPreventivoRespuesta } from './experiencias.models';

// Contratos de IncidentesDtos.java.
export type EstadoIncidente = 'ABIERTO' | 'EN_REVISION' | 'CERRADO';
export type TipoContenidoIncidente = 'PUBLICACION' | 'COMENTARIO' | 'RESPUESTA';
export type ResolucionIncidente = 'INFRACCION_CONFIRMADA' | 'SIN_INFRACCION' | 'CONTENIDO_ELIMINADO';

export interface IndicadoresIncidentes {
  abiertos: number;
  enRevision: number;
  cerrados: number;
  pendientesAtencion: number;
  reporte?: {
    consultadoEn: string;
    decisiones: { proveedor: string; estado: string; decision: string | null; total: number }[];
    motivos: { proveedor: string; categoria: string; total: number }[];
    acciones: { origen: OrigenEventoModeracion; accion: AccionEventoModeracion; total: number }[];
    resoluciones: { resolucion: ResolucionIncidente; total: number }[];
  };
}
export interface FiltrosIncidentes {
  pendientes?: boolean;
  tipo?: TipoContenidoIncidente | null;
  origen?: OrigenEventoModeracion | null;
  desde?: string | null;
  hasta?: string | null;
}

export interface GestionIncidenteSolicitud {
  version: number;
  versionContenido: number;
  resolucion: 'INFRACCION_CONFIRMADA' | 'SIN_INFRACCION';
  motivo: Exclude<MotivoDenuncia, 'OTRO'> | null;
  correccionExcepcional: boolean;
}

export interface ReferenciaContenido {
  id: number;
  autorNombre: string;
  extracto: string | null;
  eliminado: boolean;
  oculto: boolean;
  estadoPublicacionIA: EstadoPublicacionIA;
}

export interface IncidenteResumen {
  id: number;
  publicacionId: number;
  comentarioId: number | null;
  tipoContenido: TipoContenidoIncidente;
  estado: EstadoIncidente;
  ciclo: number;
  version: number;
  versionContenido: number;
  resolucion: ResolucionIncidente | null;
  versionRevisada: number | null;
  medidasTomadas: boolean;
  oculto: boolean;
  ocultadoAutomaticamenteIa?: boolean;
  cierreAutomaticoIa?: boolean;
  visiblePublicamente: boolean;
  eliminado: boolean;
  denunciasCiclo: number;
  denunciasTotal: number;
  creadaEn: string;
  actualizadaEn: string;
  cerradaEn: string | null;
  contenido: ReferenciaContenido;
  publicacionAsociada: ReferenciaContenido;
  comentarioPadre: ReferenciaContenido | null;
}

export interface PaginaIncidentes<T> {
  elementos: T[];
  pagina: number;
  tamanio: number;
  haySiguiente: boolean;
  total: number;
}

export interface IncidenteDetalle {
  incidente: IncidenteResumen;
  contenidoActual: string;
  huellaActual: string;
  autorId: number;
  autorNombre: string;
}

export interface DenunciaDetalle {
  id: number;
  denuncianteId: number;
  ciclo: number;
  motivo: MotivoDenuncia;
  detalle: string | null;
  evidencia: string;
  huellaContenido: string;
  versionContenido: number;
  creadaEn: string;
}

export type OrigenEventoModeracion = 'USUARIO' | 'ADMIN' | 'SISTEMA' | 'IA';
export type AccionEventoModeracion = 'ABIERTO' | 'DENUNCIA_REGISTRADA' | 'EN_REVISION' | 'CERRADO' | 'REABIERTO' | 'OCULTADO' | 'RESTAURADO' | 'EVIDENCIA_REVELADA';

export interface EventoModeracionDetalle {
  id: number;
  actorId: number | null;
  evaluacionIaId: number | null;
  ciclo: number | null;
  origen: OrigenEventoModeracion;
  accion: AccionEventoModeracion;
  estadoAnterior: EstadoIncidente | null;
  estadoNuevo: EstadoIncidente | null;
  resolucion: ResolucionIncidente | null;
  medidasTomadas: boolean | null;
  ocultoAnterior: boolean | null;
  ocultoNuevo: boolean | null;
  detalle: string | null;
  evidencia: string;
  huellaContenido: string;
  versionContenido: number;
  creadaEn: string;
}

export type EstadoEvaluacionIa = 'PENDIENTE' | 'EN_PROCESO' | 'COMPLETADA' | 'OBSOLETA';
export type DecisionEvaluacionIa = 'APROBADO' | 'REVISION' | 'BLOQUEADO';
export interface CategoriaIaDetalle {
  categoria: string;
  marcada: boolean;
  puntuacion: number;
  aplicaTexto: boolean;
  aplicaImagen: boolean;
}
export interface EvaluacionIaDetalle {
  id: number;
  publicacionId: number;
  comentarioId: number | null;
  fotografiaId: number | null;
  tipo: 'TEXTO_PUBLICACION' | 'TEXTO_COMENTARIO' | 'IMAGEN';
  modelo: string;
  modeloRespuesta: string | null;
  politica: string;
  estado: EstadoEvaluacionIa;
  decision: DecisionEvaluacionIa | null;
  marcado: boolean | null;
  versionContenido: number;
  versionPublicacion: number;
  coincideVersionActual: boolean;
  solicitadaEn: string;
  iniciadaEn: string | null;
  evaluadaEn: string | null;
  aplicadaEn: string | null;
  intentos: number;
  reintentosAgotados: boolean;
  reintentarEn: string | null;
  ultimaFallaEn: string | null;
  ultimoError: string | null;
  motivoNoAplicacion: string | null;
  categorias: CategoriaIaDetalle[];
}

// ModeracionCoordinadaDtos.java: historial contextual asociado a cada evaluación inicial.
export type EstadoContextual = 'PENDIENTE' | 'EN_PROCESO' | 'COMPLETADA' | 'OBSOLETA' | 'ADMIN_PRIORITARIO' | 'SUSPENDIDA';
export type CategoriaContextual = 'AMENAZA_DIRECTA' | 'ACOSO_GRAVE' | 'INSULTO_PERSONAL_GRAVE' | 'CITA_DENUNCIA' | 'ACOSO' | 'CRITICA_LEGITIMA' |
  'HUMOR_FIGURADO' | 'INTIMIDACION_AMBIGUA' | 'LEGITIMO' | 'OTRO';
export interface ContextualDetalle {
  id: number;
  evaluacionInicialId: number;
  modelo: string;
  modeloRespuesta: string | null;
  politica: string;
  estado: EstadoContextual;
  decisionContextual: DecisionEvaluacionIa | null;
  categoria: CategoriaContextual | null;
  explicacion: string | null;
  revisionHumana: boolean | null;
  decisionFinalRegistrada: DecisionEvaluacionIa;
  motivo: string | null;
  pendientePorCuota: boolean;
  ultimoError: string | null;
  creadaEn: string;
  evaluadaEn: string | null;
  reintentarEn: string | null;
  ultimaFallaEn: string | null;
  intentos: number;
  fallos: number;
  bloqueoAutomaticoAplicado?: boolean;
  aplicadaEn?: string | null;
}
export interface EvaluacionCoordinadaDetalle {
  inicial: EvaluacionIaDetalle;
  contextuales: ContextualDetalle[];
}
export interface LecturaCoordinada {
  visibilidad: EstadoPreventivoRespuesta;
  administracion: {
    estado: EstadoIncidente;
    resolucion: ResolucionIncidente | null;
    versionRevisada: number | null;
    medidasTomadas: boolean;
  };
  evaluaciones: PaginaIncidentes<EvaluacionCoordinadaDetalle>;
}
