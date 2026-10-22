import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../auth.service';
import { ComentarioExperiencia, ComentariosPagina, MeGustaRespuesta, EstadoPreventivoRespuesta } from './experiencias.models';

@Injectable({ providedIn: 'root' })
export class ExperienciasInteraccionesService {
  private readonly http = inject(HttpClient);
  private readonly base = API_URL + '/experiencias';
  darMeGusta(id: number) { return this.http.put<MeGustaRespuesta>(this.base + '/' + id + '/me-gusta', {}); }
  quitarMeGusta(id: number) { return this.http.delete<MeGustaRespuesta>(this.base + '/' + id + '/me-gusta'); }
  comentarios(id: number, pagina = 0, tamanio = 20, principalId: number | null = null) {
    const params: Record<string, number> = { pagina, tamanio };
    if (principalId !== null) params['principalId'] = principalId;
    return this.http.get<ComentariosPagina>(this.base + '/' + id + '/comentarios', { params });
  }
  comentar(id: number, texto: string, principalId: number | null = null, enRespuestaAId: number | null = null) {
    return this.http.post<ComentarioExperiencia>(this.base + '/' + id + '/comentarios', { texto: texto.trim(), principalId, enRespuestaAId });
  }
  editarComentario(id: number, comentario: ComentarioExperiencia, texto: string) {
    return this.http.put<ComentarioExperiencia>(this.base + '/' + id + '/comentarios/' + comentario.id,
      { texto: texto.trim(), version: comentario.version });
  }
  eliminarComentario(id: number, comentarioId: number) {
    return this.http.delete<void>(this.base + '/' + id + '/comentarios/' + comentarioId);
  }
  estadoComentario(id: number, comentarioId: number) {
    return this.http.get<EstadoPreventivoRespuesta>(`${this.base}/${id}/comentarios/${comentarioId}/estado-publicacion`);
  }
}
