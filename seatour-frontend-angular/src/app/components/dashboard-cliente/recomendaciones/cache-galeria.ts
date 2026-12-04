import { Observable, ReplaySubject, Subscription } from 'rxjs';

/** Una descarga por URL, limitada a la vida del detalle abierto. */
export class CacheGaleria {
  private readonly entradas = new Map<string, {
    resultado: ReplaySubject<string>;
    imagen: HTMLImageElement;
    descarga?: Subscription;
    local?: string;
  }>();

  cargar(url: string, obtener?: () => Observable<Blob>): Observable<string> {
    const existente = this.entradas.get(url);
    if (existente) return existente.resultado.asObservable();

    const entrada = {
      resultado: new ReplaySubject<string>(1),
      imagen: new Image(),
      descarga: undefined as Subscription | undefined,
      local: undefined as string | undefined
    };
    this.entradas.set(url, entrada);
    entrada.imagen.onload = () => {
      entrada.resultado.next(entrada.local ?? url);
      entrada.resultado.complete();
    };
    const fallo = () => {
      this.entradas.delete(url);
      if (entrada.local) URL.revokeObjectURL(entrada.local);
      entrada.resultado.error(new Error('Imagen no disponible'));
    };
    entrada.imagen.onerror = fallo;
    if (obtener) {
      entrada.descarga = obtener().subscribe({
        next: blob => {
          entrada.local = URL.createObjectURL(blob);
          entrada.imagen.src = entrada.local;
        },
        error: fallo
      });
    } else {
      entrada.imagen.src = url;
    }
    return entrada.resultado.asObservable();
  }

  precargar(url: string, obtener?: () => Observable<Blob>): void {
    this.cargar(url, obtener).subscribe({ error: () => {} });
  }

  limpiar(): void {
    for (const entrada of this.entradas.values()) {
      entrada.descarga?.unsubscribe();
      entrada.imagen.onload = null;
      entrada.imagen.onerror = null;
      entrada.imagen.removeAttribute('src');
      if (entrada.local) URL.revokeObjectURL(entrada.local);
      entrada.resultado.complete();
    }
    this.entradas.clear();
  }
}
