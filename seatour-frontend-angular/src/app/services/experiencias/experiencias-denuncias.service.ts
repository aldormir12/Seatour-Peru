import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { defer, finalize, throwError } from 'rxjs';
import { API_URL, AuthService } from '../auth.service';

// Valores de DenunciaExperiencia.Motivo y contratos públicos de IncidentesDtos.java.
export type MotivoDenuncia = 'SPAM' | 'ACOSO' | 'ODIO' | 'VIOLENCIA' | 'CONTENIDO_SEXUAL' | 'FRAUDE' | 'OTRO';
export interface DenunciaSolicitud { motivo: MotivoDenuncia; detalle: string | null; }
export interface DenunciaConfirmacion {
  codigo: 'DENUNCIA_REGISTRADA' | 'YA_DENUNCIADO' | 'YA_REVISADO';
  mensaje: string;
  registrada: boolean;
  yaRevisado: boolean;
  medidasTomadas: boolean;
}
export const MOTIVOS_DENUNCIA: ReadonlyArray<{ valor: MotivoDenuncia; etiqueta: string }> = [
  { valor: 'SPAM', etiqueta: 'Spam o publicidad no deseada' },
  { valor: 'ACOSO', etiqueta: 'Acoso' },
  { valor: 'ODIO', etiqueta: 'Lenguaje de odio' },
  { valor: 'VIOLENCIA', etiqueta: 'Violencia' },
  { valor: 'CONTENIDO_SEXUAL', etiqueta: 'Contenido sexual' },
  { valor: 'FRAUDE', etiqueta: 'Fraude' },
  { valor: 'OTRO', etiqueta: 'Otro motivo' }
];

@Injectable({ providedIn: 'root' })
export class ExperienciasDenunciasService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly pendientes = signal<ReadonlySet<string>>(new Set());
  readonly formularioAbierto = signal(false);
  ocupado(publicacionId: number, comentarioId: number | null): boolean {
    return this.pendientes().has(this.clave(publicacionId, comentarioId));
  }
  reservarFormulario(): boolean {
    if (this.formularioAbierto()) return false;
    this.formularioAbierto.set(true);
    return true;
  }
  enviar(publicacionId: number, comentarioId: number | null, datos: DenunciaSolicitud) {
    return defer(() => {
      const clave = this.clave(publicacionId, comentarioId);
      if (this.pendientes().has(clave)) return throwError(() => new Error('La denuncia ya se está enviando.'));
      this.pendientes.update(actual => new Set([...actual, clave]));
      const ruta = API_URL + '/experiencias/' + publicacionId
        + (comentarioId === null ? '/denuncias' : '/comentarios/' + comentarioId + '/denuncias');
      return this.http.post<DenunciaConfirmacion>(ruta, datos).pipe(finalize(() => {
        this.pendientes.update(actual => { const siguiente = new Set(actual); siguiente.delete(clave); return siguiente; });
      }));
    });
  }
  private clave(publicacionId: number, comentarioId: number | null): string {
    return [this.auth.usuario()?.id ?? 'anonimo', publicacionId, comentarioId ?? 'publicacion'].join(':');
  }
}
