import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../auth.service';
import type { DenunciaDetalle, EstadoIncidente, EvaluacionIaDetalle, EventoModeracionDetalle, GestionIncidenteSolicitud, IncidenteDetalle, IncidenteResumen, PaginaIncidentes } from './experiencias-incidentes.models';
import type { FotografiaExperiencia } from './experiencias.models';
import type { FiltrosIncidentes, IndicadoresIncidentes } from './experiencias-incidentes.models';
import type { LecturaCoordinada } from './experiencias-incidentes.models';

@Injectable({ providedIn: 'root' })
export class ExperienciasIncidentesService {
  private readonly http = inject(HttpClient);
  private readonly ruta = API_URL + '/admin/experiencias/incidentes';

  listar(estado: EstadoIncidente | null, pagina = 0, tamanio = 20, filtros: FiltrosIncidentes = {}) {
    let params = new HttpParams().set('pagina', pagina).set('tamanio', tamanio);
    if (estado !== null) params = params.set('estado', estado);
    if (filtros.pendientes) params = params.set('pendientes', true);
    if (filtros.tipo) params = params.set('tipo', filtros.tipo);
    if (filtros.origen) params = params.set('origen', filtros.origen);
    if (filtros.desde) params = params.set('desde', filtros.desde);
    if (filtros.hasta) params = params.set('hasta', filtros.hasta);
    return this.http.get<PaginaIncidentes<IncidenteResumen>>(
      this.ruta, { params }
    );
  }

  indicadores() { return this.http.get<IndicadoresIncidentes>(`${this.ruta}/indicadores`); }

  detalle(id: number) {
    return this.http.get<IncidenteDetalle>(`${this.ruta}/${id}`);
  }

  gestionar(id: number, datos: GestionIncidenteSolicitud) {
    return this.http.patch<IncidenteDetalle>(`${this.ruta}/${id}`, datos);
  }
  ocultarTemporalmente(id: number, datos: Pick<GestionIncidenteSolicitud, 'version' | 'versionContenido'>) {
    return this.http.patch<IncidenteDetalle>(`${this.ruta}/${id}/ocultacion-temporal`, datos);
  }

  denuncias(id: number, pagina = 0, tamanio = 20) {
    const params = new HttpParams().set('pagina', pagina).set('tamanio', tamanio);
    return this.http.get<PaginaIncidentes<DenunciaDetalle>>(`${this.ruta}/${id}/denuncias`, { params });
  }

  eventos(id: number, pagina = 0, tamanio = 20) {
    const params = new HttpParams().set('pagina', pagina).set('tamanio', tamanio);
    return this.http.get<PaginaIncidentes<EventoModeracionDetalle>>(`${this.ruta}/${id}/eventos`, { params });
  }

  evaluaciones(id: number, pagina = 0, tamanio = 20) {
    const params = new HttpParams().set('pagina', pagina).set('tamanio', tamanio);
    return this.http.get<PaginaIncidentes<EvaluacionIaDetalle>>(`${this.ruta}/${id}/evaluaciones`, { params });
  }

  evaluacionesCoordinadas(id: number, pagina = 0, tamanio = 20) {
    const params = new HttpParams().set('pagina', pagina).set('tamanio', tamanio);
    return this.http.get<LecturaCoordinada>(`${this.ruta}/${id}/evaluaciones-coordinadas`, { params });
  }

  fotografias(publicacionId: number) {
    return this.http.get<FotografiaExperiencia[]>(`${API_URL}/admin/experiencias/${publicacionId}/fotos`);
  }

  fotografia(publicacionId: number, fotoId: number) {
    // HttpClient aplica el interceptor; nunca poner el token en la URL de un <img>.
    return this.http.get(`${API_URL}/admin/experiencias/${publicacionId}/fotos/${fotoId}`, { responseType: 'blob' });
  }
  revelarFotografia(publicacionId: number, fotoId: number) {
    return this.http.post(`${API_URL}/admin/experiencias/${publicacionId}/fotos/${fotoId}/revelar`, {}, { responseType: 'blob' });
  }
}
