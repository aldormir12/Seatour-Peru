import { HttpErrorResponse } from '@angular/common/http';

/** Solo presenta mensajes de negocio; nunca respuestas técnicas del servidor. */
export function mensajeCheckout(valor: unknown, respaldo: string): string {
  if (typeof valor !== 'string') return respaldo;
  const texto = valor.trim();
  return !texto || texto.length > 400
    || /[<>\r\n]|exception|stacktrace|\bSQL\b|hibernate|jdbc|java\.|org\.|Http failure|\/api\/|status code/i.test(texto)
    ? respaldo : texto;
}

export function errorCheckoutHttp(error: HttpErrorResponse, respaldo: string): string {
  if (error.status === 0 || error.status === 408 || error.status >= 500)
    return 'No pudimos completar la operación. Comprueba tu conexión e inténtalo nuevamente.';
  if (error.status === 401) return 'Tu sesión terminó. Inicia sesión para continuar.';
  if (error.status === 403) return 'No tienes permiso para realizar esta operación.';
  return mensajeCheckout(error.error?.detail || error.error?.message, respaldo);
}
