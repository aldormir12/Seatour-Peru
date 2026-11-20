import type { IncidenteResumen } from '../../services/experiencias/experiencias-incidentes.models';

export function origenComprensible(origen: string): string {
  return ({ USUARIO: 'Denuncia de usuario', ADMIN: 'Moderador', IA: 'Revisión automática', SISTEMA: 'Sistema' } as Record<string, string>)[origen] ?? 'Sin origen identificado';
}

// Presentación únicamente: el cierre y la visibilidad son datos independientes.
export function estadoDelCaso(incidente: IncidenteResumen): string {
  if (incidente.estado === 'CERRADO') return incidente.cierreAutomaticoIa ? 'Cerrado automáticamente' : 'Cerrado';
  return 'Pendiente de revisión';
}

export function visibilidadDelContenido(incidente: IncidenteResumen): string {
  if (incidente.eliminado) return 'Contenido eliminado de la vista pública';
  if (incidente.oculto) return 'Contenido oculto';
  return incidente.visiblePublicamente ? 'Visible para la comunidad' : 'Sin visibilidad pública';
}
