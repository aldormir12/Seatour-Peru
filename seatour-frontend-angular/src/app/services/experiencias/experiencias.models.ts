export interface FotografiaExperiencia { id: number; posicion: number; url: string; }
export interface PublicacionExperiencia {
  id: number; autorId: number | null; autorNombre: string; tourId: number; tourNombre: string;
  zonaMaritima: string | null;
  descripcion: string; creadaEn: string; actualizadaEn: string; fotografias: FotografiaExperiencia[];
  meGusta: number; comentarios: number; version: number;
  meGustaUsuario: boolean;
}
export interface ComentarioExperiencia {
  id: number; autorId: number | null; autorNombre: string; texto: string;
  creadaEn: string; actualizadaEn: string; version: number; principalId?: number | null; totalRespuestas?: number;
}
export interface PublicacionesPagina {
  publicaciones: PublicacionExperiencia[]; pagina: number; tamanio: number; haySiguiente: boolean;
}
export interface ComentariosPagina {
  comentarios: ComentarioExperiencia[]; pagina: number; tamanio: number; haySiguiente: boolean;
}
export interface MeGustaRespuesta { publicacionId: number; meGusta: boolean; total: number; }
export interface FotoPendiente { archivo: File; preview: string; }

export interface TourMasCompartido {
  tourId: number;
  tourNombre: string;
  imagenUrl: string | null;
  cantidadExperiencias: number;
}
