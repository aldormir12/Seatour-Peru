export interface CancionMusic {
  id: number;
  titulo: string;
  artista: string;
  album: string | null;
  clasificacion: string | null;
  duracionMs: number;
  audioUrl: string;
  portadaUrl: string | null;
}

export interface CancionesMusicPagina {
  canciones: CancionMusic[];
  pagina: number;
  tamanio: number;
  haySiguiente: boolean;
}

export interface MusicaPublicacion {
  cancionId: number;
  titulo: string;
  artista: string;
  duracionMs: number;
  inicioSegundo: number;
  audioUrl: string;
}

export interface MusicaPublicacionCambio {
  cancionId: number | null;
  inicioSegundo: number | null;
}
