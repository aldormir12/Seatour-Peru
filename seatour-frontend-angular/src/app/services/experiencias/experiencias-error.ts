import { HttpErrorResponse } from '@angular/common/http';
export const MENSAJE_LENGUAJE_OFENSIVO = 'No pudimos publicar tu contenido. Detectamos lenguaje ofensivo; revísalo e inténtalo nuevamente';
export function esLenguajeOfensivo(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 400 && error.error?.codigo === 'LENGUAJE_OFENSIVO';
}
export function errorExperiencias(error: unknown): string {
  if (esLenguajeOfensivo(error)) return MENSAJE_LENGUAJE_OFENSIVO;
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'No se pudo conectar con SeaTour.';
    if (error.status === 401) return 'Inicia sesión para continuar.';
    if (error.status === 403) return 'No tienes permiso para realizar esta acción.';
    if (error.status === 404) return 'El contenido no está disponible o fue retirado.';
    if (error.status === 413) return 'Cada fotografía puede ocupar como máximo 5 MB.';
    if (typeof error.error?.detail === 'string') return error.error.detail;
    if (typeof error.error?.mensaje === 'string') return error.error.mensaje;
  }
  return 'No se pudo completar la operación. Vuelve a intentarlo.';
}
