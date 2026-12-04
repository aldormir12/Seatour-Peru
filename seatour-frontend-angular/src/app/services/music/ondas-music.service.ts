import { Injectable } from '@angular/core';
import { resumirAudio } from './ondas-music.procesamiento';

export interface OndaMusic {
  picos: number[];
}
interface TrabajoOnda {
  control: AbortController;
  usuarios: number;
  decodificando: boolean;
  resultado: Promise<OndaMusic>;
}

/** LRU de cinco envolventes; nunca conserva archivos ni PCM decodificado. */
@Injectable({ providedIn: 'root' })
export class OndasMusicService {
  private readonly cache = new Map<string, OndaMusic>();
  private readonly pendientes = new Map<string, TrabajoOnda>();
  private cola: Promise<unknown> = Promise.resolve();

  obtener(clave: string, url: string, signal: AbortSignal): Promise<OndaMusic> {
    if (signal.aborted) return Promise.reject(new DOMException('Cancelado', 'AbortError'));
    const guardada = this.cache.get(clave);
    if (guardada) {
      this.cache.delete(clave);
      this.cache.set(clave, guardada);
      return Promise.resolve(guardada);
    }
    let trabajo = this.pendientes.get(clave);
    if (!trabajo) {
      // Como maximo dos archivos en vuelo y una decodificacion simultanea.
      if (this.pendientes.size >= 2) return Promise.reject(new Error('Analisis ocupado'));
      const nuevo: TrabajoOnda = {
        control: new AbortController(), usuarios: 0, decodificando: false,
        resultado: Promise.resolve({ picos: [] })
      };
      nuevo.resultado = this.analizar(url, nuevo).then(onda => {
        this.cache.set(clave, onda);
        if (this.cache.size > 5) this.cache.delete(this.cache.keys().next().value!);
        return onda;
      }).finally(() => {
        if (this.pendientes.get(clave) === nuevo) this.pendientes.delete(clave);
      });
      trabajo = nuevo;
      this.pendientes.set(clave, trabajo);
    }
    const actual = trabajo;
    ++actual.usuarios;
    return new Promise((resolve, reject) => {
      let terminado = false;
      const liberar = () => {
        if (terminado) return false;
        terminado = true;
        signal.removeEventListener('abort', cancelar);
        --actual.usuarios;
        return true;
      };
      const cancelar = () => {
        if (!liberar()) return;
        // decodeAudioData no admite cancelacion: se comparte y se guarda solo su resumen.
        if (!actual.usuarios && !actual.decodificando) {
          actual.control.abort();
          if (this.pendientes.get(clave) === actual) this.pendientes.delete(clave);
        }
        reject(new DOMException('Cancelado', 'AbortError'));
      };
      signal.addEventListener('abort', cancelar, { once: true });
      actual.resultado.then(onda => { if (liberar()) resolve(onda); }, error => { if (liberar()) reject(error); });
    });
  }

  private async analizar(url: string, trabajo: TrabajoOnda): Promise<OndaMusic> {
    if (typeof OfflineAudioContext === 'undefined') throw new Error('Decodificacion no disponible');
    const respuesta = await fetch(url, { signal: trabajo.control.signal });
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    let datos: ArrayBuffer | undefined = await respuesta.arrayBuffer();
    trabajo.control.signal.throwIfAborted();
    const liberarDatos = () => { datos = undefined; };
    trabajo.control.signal.addEventListener('abort', liberarDatos, { once: true });
    const tarea = this.cola.then(async () => {
      trabajo.control.signal.throwIfAborted();
      trabajo.decodificando = true;
      trabajo.control.signal.removeEventListener('abort', liberarDatos);
      const entrada = datos!;
      datos = undefined;
      const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(entrada);
      const canales = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
      return { picos: await resumirAudio(canales) };
    });
    this.cola = tarea.catch(() => undefined);
    return tarea;
  }
}
