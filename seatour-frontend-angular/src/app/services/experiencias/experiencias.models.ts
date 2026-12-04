import { MusicaPublicacion } from '../music/music.models';
export interface FotografiaExperiencia { id: number; posicion: number; url: string; protegida?: boolean; }
export type EstadoPublicacionIA = 'PUBLICADO' | 'PENDIENTE_OPENAI' | 'PENDIENTE_GROQ' | 'REVISION_ADMIN';
export interface EstadoPreventivoRespuesta {
  publicacionId: number; comentarioId: number | null; version: number; estado: EstadoPublicacionIA;
  retenido: boolean; oculto: boolean; visiblePublicamente: boolean; contextoRetenido: boolean;
}
export interface PublicacionExperiencia {
  musica?: MusicaPublicacion | null;
  id: number; autorId: number | null; autorNombre: string; tourId: number; tourNombre: string;
  zonaMaritima: string | null;
  descripcion: string; creadaEn: string; actualizadaEn: string; fotografias: FotografiaExperiencia[];
  meGusta: number; comentarios: number; version: number;
  meGustaUsuario: boolean;
  estadoPublicacionIA: EstadoPublicacionIA;
}
export interface ComentarioExperiencia {
  id: number; autorId: number | null; autorNombre: string; texto: string;
  creadaEn: string; actualizadaEn: string; version: number; principalId?: number | null; totalRespuestas?: number;
  enRespuestaAId?: number | null; enRespuestaAAutorNombre?: string | null;
  estadoPublicacionIA: EstadoPublicacionIA;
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
