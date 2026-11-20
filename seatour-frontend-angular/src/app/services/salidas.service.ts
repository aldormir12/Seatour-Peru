import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, finalize, map, Observable, shareReplay, tap, timeout } from 'rxjs';
import { UsuariosService } from './usuarios.service';
import { API_URL, AuthService } from './auth.service';
import { SimulacionMeteorologicaService } from './simulacion-meteorologica.service';
import type { ActualizacionMeteorologicaConAvisos, DestinatariosMeteorologicos, EvaluacionMeteorologicaRespuesta } from './evaluacion-meteorologica.models';
import type { UsuarioAdministrable } from './usuarios.service';
import type { Reserva } from './reservas.service';

export type EstadoSalida =
  | 'PROGRAMADA'
  | 'EN_CURSO'
  | 'COMPLETADA'
  | 'CANCELADA'
  | 'NO_REALIZADA';

export interface SalidaProgramada {
  esDemo: boolean;
  tieneReservas: boolean;
  cambioOperativoConsumido: boolean;
  pasajerosReservados: number;
  fechaOriginal: string | null;
  horaOriginal: string | null;
  fechaAnterior: string | null;
  horaAnterior: string | null;
  motivoReprogramacion: string | null;
  id: number;
  fecha: string;
  horaSalida: string;
  inicioReal: string | null;
  finReal: string | null;
  cuposDisponibles: number;
  estado: EstadoSalida;

  tourId: number;
  tourNombre: string;
  duracionMinutos: number | null;

  embarcacionId: number;
  embarcacionNombre: string;

  operadorId: number | null;
  operadorNombre: string | null;
  operadorApellido: string | null;

  precioPorPasajero: number;
  reservable: boolean;
}

export interface SalidaSolicitud {
  esDemo?: boolean;
  motivoReprogramacion?: string;
  fecha: string;
  horaSalida: string;
  tourId: number;
  embarcacionId: number;
  operadorId: number;
}

export interface SalidasLoteSolicitud {
  tourId: number;
  esDemo: boolean;
  salidas: {
    fecha: string;
    horaSalida: string;
    embarcacionId: number;
    operadorId: number;
  }[];
}

export interface SalidasLoteResultado {
  ids: number[];
  esDemo: boolean;
}

export interface CambioEstadoSalida {
  estado: EstadoSalida;
}

export interface EmbarcacionActivaSalida {
  id: number;
  nombre: string;
  matricula: string;
  tipo: string;
  capacidad: number;
  activo: boolean;
  imagenUrl: string;
}

export interface RecursoDisponibilidad {
  id: number;
  nombre: string;
  activo: boolean;
  disponible: boolean;
  ocupado: boolean;
  motivo: string | null;
}

export interface OperadorDisponibilidad extends RecursoDisponibilidad {
  apellido: string;
}

export interface EmbarcacionDisponibilidad extends RecursoDisponibilidad {
  capacidad: number | null;
}

export interface DisponibilidadRecursos {
  tourId: number;
  inicio: string;
  finTour: string;
  finOcupacionEmbarcacion: string;
  zonaHoraria: string;
  operadores: OperadorDisponibilidad[];
  embarcaciones: EmbarcacionDisponibilidad[];
}

@Injectable({
  providedIn: 'root'
})
export class SalidasService {

  private readonly apiUrl = `${API_URL}/salidas`;
  private readonly usuarios = inject(UsuariosService);
  private readonly auth = inject(AuthService);
  private readonly simulacion = inject(SimulacionMeteorologicaService);
  private readonly evaluacionesEnCurso = new Map<string, Observable<EvaluacionMeteorologicaRespuesta>>();

  constructor(private http: HttpClient) {}

  previsualizarEvaluacion(tourId: number, fecha: string, horaSalida: string): Observable<EvaluacionMeteorologicaRespuesta> {
    const params = new HttpParams().set('tourId', tourId).set('fecha', fecha).set('horaSalida', horaSalida);
    return this.compartirEvaluacion(`previa:${tourId}:${fecha}:${horaSalida}`,
      `${API_URL}/admin/salidas/evaluacion-meteorologica/previsualizacion`, params);
  }

  evaluarMeteorologia(id: number): Observable<EvaluacionMeteorologicaRespuesta> {
    return this.compartirEvaluacion(`salida:${id}`, `${this.apiUrl}/${id}/evaluacion-meteorologica`);
  }

  destinatariosMeteorologicos(id: number): Observable<DestinatariosMeteorologicos> {
    return this.http.get<DestinatariosMeteorologicos>(`${this.apiUrl}/${id}/evaluacion-meteorologica/destinatarios`).pipe(timeout(15_000));
  }

  actualizarMeteorologiaConAvisos(id: number, administradorResponsableId: number): Observable<ActualizacionMeteorologicaConAvisos> {
    // Acción explícita: no se comparte, reintenta ni ejecuta desde las consultas GET.
    return this.http.post<ActualizacionMeteorologicaConAvisos>(`${this.apiUrl}/${id}/evaluacion-meteorologica/actualizar-con-avisos`,
      { administradorResponsableId }).pipe(timeout(25_000));
  }

  private compartirEvaluacion(clave: string, url: string, params = new HttpParams()): Observable<EvaluacionMeteorologicaRespuesta> {
    return defer(() => {
      const usuario = this.auth.usuario();
      const claveSesion = `${usuario?.id}:${usuario?.rol}:${this.simulacion.revision()}:${clave}`;
      const existente = this.evaluacionesEnCurso.get(claveSesion);
      if (existente) return existente;
      // Solo comparte peticiones simultáneas; no conserva respuestas ni errores después de terminar.
      const consulta: Observable<EvaluacionMeteorologicaRespuesta> = this.http.get<EvaluacionMeteorologicaRespuesta>(url, { params }).pipe(
        timeout(20_000),
        finalize(() => {
          if (this.evaluacionesEnCurso.get(claveSesion) === consulta) this.evaluacionesEnCurso.delete(claveSesion);
        }),
        shareReplay({ bufferSize: 1, refCount: true })
      );
      this.evaluacionesEnCurso.set(claveSesion, consulta);
      return consulta;
    });
  }

  listarMisSalidas(): Observable<SalidaProgramada[]> {
    return this.http.get<SalidaProgramada[]>(`${this.apiUrl}/mis-salidas`);
  }

  obtenerSalidaPropia(id: number): Observable<SalidaProgramada> {
    return this.http.get<SalidaProgramada>(`${this.apiUrl}/mis-salidas/${id}`);
  }

  obtenerReservasSalidaPropia(id: number): Observable<Reserva[]> {
    return this.http.get<Reserva[]>(`${this.apiUrl}/mis-salidas/${id}/reservas`);
  }

  listarDemo(): Observable<SalidaProgramada[]> {
    return this.http.get<SalidaProgramada[]>(`${this.apiUrl}/demo`);
  }

  listar(): Observable<SalidaProgramada[]> {
    return this.http.get<SalidaProgramada[]>(this.apiUrl);
  }

  consultarDisponibilidad(tourId: number, fecha: string, horaSalida: string): Observable<DisponibilidadRecursos> {
    const params = new HttpParams().set('tourId', tourId).set('fecha', fecha).set('horaSalida', horaSalida);
    return this.http.get<DisponibilidadRecursos>(`${API_URL}/admin/salidas/disponibilidad`, { params });
  }

  obtenerPorId(id: number): Observable<SalidaProgramada> {
    return this.http.get<SalidaProgramada>(
      `${this.apiUrl}/${id}`
    );
  }

  listarPorTour(tourId: number): Observable<SalidaProgramada[]> {
    return this.http.get<SalidaProgramada[]>(
      `${this.apiUrl}/tour/${tourId}`
    );
  }

  listarDisponiblesPorTour(
    tourId: number
  ): Observable<SalidaProgramada[]> {
    return this.http.get<SalidaProgramada[]>(
      `${this.apiUrl}/tour/${tourId}/disponibles`
    );
  }

  crear(
    datos: SalidaSolicitud
  ): Observable<SalidaProgramada> {
    return this.http.post<SalidaProgramada>(
      this.apiUrl,
      datos
    ).pipe(tap(salida => { if (salida.esDemo) this.simulacion.actualizarDespuesDeSalida(); }));
  }

  crearLote(datos: SalidasLoteSolicitud): Observable<SalidasLoteResultado> {
    return this.http.post<SalidasLoteResultado>(`${this.apiUrl}/lote`, datos).pipe(
      tap(resultado => { if (resultado.esDemo) this.simulacion.actualizarDespuesDeSalida(); })
    );
  }

  actualizar(
    id: number,
    datos: SalidaSolicitud
  ): Observable<SalidaProgramada> {
    return this.http.put<SalidaProgramada>(
      `${this.apiUrl}/${id}`,
      datos
    ).pipe(tap(salida => { if (salida.esDemo) this.simulacion.actualizarDespuesDeSalida(); }));
  }

  cambiarEstado(
    id: number,
    estado: EstadoSalida,
    motivoCancelacion?: string
  ): Observable<SalidaProgramada> {
    return this.http.patch<SalidaProgramada>(
      `${this.apiUrl}/${id}/estado`,
      motivoCancelacion === undefined ? { estado } : { estado, motivoCancelacion }
    ).pipe(tap(salida => { if (salida.esDemo) this.simulacion.actualizarDespuesDeSalida(); }));
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(
      `${this.apiUrl}/${id}`
    ).pipe(tap(() => this.simulacion.actualizarDespuesDeSalida()));
  }

  cambiarEmbarcacion(id: number, embarcacionId: number, motivo: string): Observable<SalidaProgramada> {
    return this.http.patch<SalidaProgramada>(`${this.apiUrl}/${id}/embarcacion`, { embarcacionId, motivo }).pipe(
      tap(salida => { if (salida.esDemo) this.simulacion.actualizarDespuesDeSalida(); })
    );
  }

  listarEmbarcacionesActivas():
    Observable<EmbarcacionActivaSalida[]> {
    return this.http.get<EmbarcacionActivaSalida[]>(
      `${this.apiUrl}/embarcaciones/activas`
    );
  }

  listarOperadoresActivos(): Observable<UsuarioAdministrable[]> {
    return this.usuarios.listar().pipe(
      map(usuarios => usuarios.filter(usuario => usuario.rol === 'OPERADOR' && usuario.activo))
    );
  }
}
