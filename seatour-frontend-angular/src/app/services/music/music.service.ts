import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { API_URL } from '../auth.service';
import { CancionMusic, CancionesMusicPagina } from './music.models';

@Injectable({ providedIn: 'root' })
export class MusicService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_URL}/music`;

  buscar(q = '', clasificacion = '', pagina = 0, tamanio = 20) {
    const params = new HttpParams().set('q', q).set('clasificacion', clasificacion)
      .set('pagina', pagina).set('tamanio', tamanio);
    return this.http.get<CancionesMusicPagina>(`${this.base}/canciones`, { params });
  }
  consultar(id: number) { return this.http.get<CancionMusic>(`${this.base}/canciones/${id}`); }
  clasificaciones() { return this.http.get<string[]>(`${this.base}/clasificaciones`); }

  // El reproductor compartido usa la URL directamente para conservar HTTP Range.
  urlRecurso(ruta: string): string {
    return ruta.startsWith('/api/music/') ? API_URL.replace(/\/api\/?$/, '') + ruta : ruta;
  }
}
