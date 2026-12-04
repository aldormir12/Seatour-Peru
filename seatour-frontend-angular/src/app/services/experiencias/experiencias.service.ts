import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../auth.service';
import { ReservasService } from '../reservas.service';
import { MusicaPublicacionCambio } from '../music/music.models';
import { forkJoin, map, Observable, of, switchMap, throwError } from 'rxjs';
import { PublicacionExperiencia, PublicacionesPagina, TourMasCompartido, EstadoPreventivoRespuesta } from './experiencias.models';

export type FiltroActividad = 'TODAS' | 'PUBLICACION' | 'LIKE_DADO' | 'COMENTARIO' | 'RECIBIDAS';
export interface ActividadExperiencia {
  id: number; tipo: 'PUBLICACION' | 'LIKE_DADO' | 'COMENTARIO' | 'LIKE_RECIBIDO' | 'COMENTARIO_RECIBIDO';
  fecha: string; publicacionId: number | null; extracto: string | null;
}
export interface ActividadPagina {
  elementos: ActividadExperiencia[]; pagina: number; tamanio: number; haySiguiente: boolean;
}

@Injectable({ providedIn: 'root' })
export class ExperienciasService {
  private readonly http = inject(HttpClient);
  private readonly reservas = inject(ReservasService);
  private readonly base = API_URL + '/experiencias';
  miActividad(filtro: FiltroActividad, antiguas: boolean, pagina = 0) {
    return this.http.get<ActividadPagina>(this.base + '/mi-actividad', { params: { filtro, antiguas, pagina, tamanio: 20 } });
  }
  feed(pagina = 0, tamanio = 20, soloMias = false) {
    return this.http.get<PublicacionesPagina>(this.base, { params: { pagina, tamanio, soloMias } });
  }
  toursMasCompartidos() {
    return this.http.get<TourMasCompartido[]>(this.base + '/tours-mas-compartidos');
  }
  detalle(id: number) { return this.http.get<PublicacionExperiencia>(this.base + '/' + id); }
  estadoPublicacion(id: number) { return this.http.get<EstadoPreventivoRespuesta>(this.base + '/' + id + '/estado-publicacion'); }
  propia(id: number, pagina = 0): Observable<PublicacionExperiencia> {
    return this.feed(pagina, 50, true).pipe(switchMap(r => {
      const p = r.publicaciones.find(p => p.id === id);
      if (p) return of(p);
      return r.haySiguiente && pagina < 19 ? this.propia(id, pagina + 1)
        : throwError(() => new Error('PUBLICACION_PROPIA_NO_DISPONIBLE'));
    }));
  }
  crear(reservaId: number, descripcion: string, musica?: MusicaPublicacionCambio) {
    return this.http.post<PublicacionExperiencia>(this.base, { reservaId, descripcion: descripcion.trim(), musica });
  }
  editar(publicacion: PublicacionExperiencia, descripcion: string, musica?: MusicaPublicacionCambio) {
    return this.http.put<PublicacionExperiencia>(this.base + '/' + publicacion.id,
      { descripcion: descripcion.trim(), version: publicacion.version, musica });
  }
  eliminar(id: number) { return this.http.delete<void>(this.base + '/' + id); }
  subirFoto(id: number, archivo: File) {
    const datos = new FormData(); datos.append('archivo', archivo);
    return this.http.post<PublicacionExperiencia>(this.base + '/' + id + '/fotos', datos);
  }
  eliminarFoto(id: number, fotoId: number) {
    return this.http.delete<PublicacionExperiencia>(this.base + '/' + id + '/fotos/' + fotoId);
  }
  reservasCompletadas() {
    // Consultar disponibilidad real: una publicación oculta o retenida también ocupa la reserva.
    return forkJoin({
      reservas: this.reservas.listar(),
      disponibles: this.http.get<number[]>(this.base + '/reservas-disponibles')
    }).pipe(map(({ reservas, disponibles }) => {
      const ids = new Set(disponibles);
      return reservas.filter(r => ids.has(r.id)
        && r.estado === 'CONFIRMADA' && r.estadoSalida === 'COMPLETADA');
    }));
  }
}
