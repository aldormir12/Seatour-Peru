// Puntos costeros de referencia; Marine selecciona la celda de mar más cercana.
export const ZONAS_MARITIMAS = [
  { id: 'mancora', codigo: 'MANCORA', nombre: 'Máncora', latitud: -4.107, longitud: -81.05 },
  { id: 'los-organos', codigo: 'LOS_ORGANOS', nombre: 'Los Órganos', latitud: -4.179, longitud: -81.131 },
  { id: 'el-nuro', codigo: 'EL_NURO', nombre: 'El Ñuro', latitud: -4.213, longitud: -81.173 },
  { id: 'cabo-blanco', codigo: 'CABO_BLANCO', nombre: 'Cabo Blanco', latitud: -4.25, longitud: -81.231 },
  { id: 'talara', codigo: 'TALARA', nombre: 'Talara', latitud: -4.58, longitud: -81.28 }
] as const;
export type ZonaMaritima = typeof ZONAS_MARITIMAS[number];
export type CodigoZonaMaritima = ZonaMaritima['codigo'];
export const OPCIONES_ZONAS = ZONAS_MARITIMAS.map(zona => ({ valor: zona.codigo, nombre: zona.nombre }));
export const ETIQUETAS_ZONAS = Object.fromEntries(
  ZONAS_MARITIMAS.map(zona => [zona.codigo, zona.nombre])
) as Record<CodigoZonaMaritima, string>;
export const ZONA_STORAGE_KEY = 'seatour_zona_maritima';
