import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../auth.service';
import { ReservasService } from '../reservas.service';
import { map, Observable, of, switchMap, throwError } from 'rxjs';
import { PublicacionExperiencia, PublicacionesPagina, TourMasCompartido, EstadoPreventivoRespuesta } from './experiencias.models';

@Injectable({ providedIn: 'root' })
export class ExperienciasService {
  private readonly http = inject(HttpClient);
  private readonly reservas = inject(ReservasService);
  private readonly base = API_URL + '/experiencias';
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
  crear(reservaId: number, descripcion: string) {
    return this.http.post<PublicacionExperiencia>(this.base, { reservaId, descripcion: descripcion.trim() });
  }
  editar(publicacion: PublicacionExperiencia, descripcion: string) {
    return this.http.put<PublicacionExperiencia>(this.base + '/' + publicacion.id,
      { descripcion: descripcion.trim(), version: publicacion.version });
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
    // El backend comprueba además unicidad activa al crear; no hay endpoint de reservas elegibles.
    return this.reservas.listar().pipe(map(reservas => reservas.filter(
      r => r.estado === 'CONFIRMADA' && r.estadoSalida === 'COMPLETADA')));
  }
}
