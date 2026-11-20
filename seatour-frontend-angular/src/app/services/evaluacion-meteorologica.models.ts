import type { ActividadMaritima, ZonaMaritimaTour } from './tours';
import type { MejorOpcionCondiciones, MejorOpcionVentana } from './intelligence.service';
import type { InformacionPronostico } from './ocean.service';

export type ClasificacionMeteorologica =
  'ORIENTATIVA_IDEAL' | 'ORIENTATIVA_FAVORABLE' | 'MENOS_FAVORABLE' | 'INDETERMINADA';

export function esEvaluacionSimulada(evaluacion: EvaluacionMeteorologicaRespuesta | null): boolean {
  return evaluacion?.datos.fuentes.some(fuente => fuente === 'SIMULACION_DEMO' || fuente === 'SIMULACION_VALIDACION') === true;
}

interface ReferenciasMarinas {
  oleajeMaximoMetros: number;
  vientoMaximoKmh: number;
  visibilidadMinimaMetros: number;
}

export interface EvaluacionMeteorologicaRespuesta {
  salidaId: number | null;
  tourId: number;
  actividadMaritima: ActividadMaritima | null;
  zonaMaritima: ZonaMaritimaTour | null;
  fecha: string;
  horaSalida: string;
  duracionMinutos: number | null;
  ventana: MejorOpcionVentana | null;
  perfil: {
    codigo: string;
    criteriosEspecificos: boolean;
    fundamento: string;
    criterios: { ideales: ReferenciasMarinas; favorables: ReferenciasMarinas };
  };
  clasificacion: ClasificacionMeteorologica;
  motivos: string[];
  mediciones: {
    variable: string;
    valor: number | null;
    unidad: string;
    comparacion: string;
    referenciaIdeal: number;
    referenciaFavorable: number;
    resultado: string;
  }[];
  datos: MejorOpcionCondiciones & InformacionPronostico & { horasEsperadas: number; horasCompletas: number };
  evaluadoEn: string;
  alcance: string;
}

export interface DestinatarioMeteorologico { id: number; nombre: string; rol: 'ADMIN' | 'OPERADOR'; }
export interface DestinatariosMeteorologicos {
  administradores: DestinatarioMeteorologico[];
  operador: DestinatarioMeteorologico | null;
}
export interface ActualizacionMeteorologicaConAvisos {
  evaluacion: EvaluacionMeteorologicaRespuesta;
  estadoAvisos: 'SIN_AVISOS' | 'GENERADOS' | 'YA_NOTIFICADO';
  nuevos: number;
  existentes: number;
  destinatarios: DestinatarioMeteorologico[];
  mensaje: string;
}
