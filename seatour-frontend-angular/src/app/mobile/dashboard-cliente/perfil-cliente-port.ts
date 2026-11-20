import { InjectionToken } from '@angular/core';

/** Contrato de presentación: el consumidor no conoce el layout ni el diálogo. */
export interface PerfilClientePort {
  abrirPerfil(): void;
}

export const PERFIL_CLIENTE_PORT = new InjectionToken<PerfilClientePort>('PerfilClientePort');
