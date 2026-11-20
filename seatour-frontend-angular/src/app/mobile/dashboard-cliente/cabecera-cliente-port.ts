import { InjectionToken, Signal } from '@angular/core';

/** Acceso de presentación a la única instancia de navegación del cliente. */
export interface CabeceraClientePort {
  readonly noLeidas: Signal<number>;
  readonly notificacionesAbiertas: Signal<boolean>;
  readonly guardandoLectura: Signal<boolean>;
  solicitarCabeceraExterna(activa: boolean): void;
  alternarNotificaciones(disparador: HTMLButtonElement): void;
}

export const CABECERA_CLIENTE_PORT = new InjectionToken<CabeceraClientePort>('CabeceraClientePort');
