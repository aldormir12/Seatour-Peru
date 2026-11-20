import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Subscription, timeout } from 'rxjs';
import { API_URL, AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class FotoPerfilService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = API_URL + '/usuarios/me/foto';
  readonly imagen = signal<string | null>(null);
  readonly tieneFoto = signal(false);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly exito = signal('');
  readonly previsualizacion = signal<string | null>(null);
  readonly vistaLista = signal(false);
  private archivoPendiente: File | null = null;
  private lectura?: Subscription;
  private escritura?: Subscription;

  constructor() {
    effect(onCleanup => {
      const usuario = this.auth.usuario();
      untracked(() => {
        this.ocultarImagen();
        this.tieneFoto.set(false);
        this.error.set('');
        this.exito.set('');
        this.limpiarPrevisualizacion();
        this.guardando.set(false);
        this.cargando.set(false);
        if (usuario?.rol === 'CLIENTE') {
          this.cargando.set(true);
          this.lectura = this.http.get(this.url, { responseType: 'blob' }).pipe(timeout(15000)).subscribe({
            next: foto => { this.actualizar(foto); this.cargando.set(false); },
            error: () => { this.cargando.set(false); this.error.set('No se pudo cargar tu foto de perfil.'); }
          });
        }
      });
      onCleanup(() => untracked(() => { this.lectura?.unsubscribe(); this.escritura?.unsubscribe(); this.ocultarImagen(); this.limpiarPrevisualizacion(); }));
    });
    inject(DestroyRef).onDestroy(() => { this.ocultarImagen(); this.limpiarPrevisualizacion(); });
  }

  previsualizar(archivo: File): void {
    if (this.guardando() || this.cargando() || this.auth.usuario()?.rol !== 'CLIENTE') return;
    this.error.set(''); this.exito.set('');
    this.limpiarPrevisualizacion();
    if (!/\.(jpe?g|png|webp)$/i.test(archivo.name)) { this.error.set('Selecciona una foto JPG, JPEG, PNG o WebP.'); return; }
    if (archivo.size === 0) { this.error.set('El archivo está vacío. Selecciona otra foto.'); return; }
    if (archivo.size > 5 * 1024 * 1024) { this.error.set('La foto no puede superar los 5 MB.'); return; }
    this.archivoPendiente = archivo;
    this.previsualizacion.set(URL.createObjectURL(archivo));
  }

  validarVista(evento: Event): void {
    const imagen = evento.target as HTMLImageElement;
    if (imagen.src !== this.previsualizacion()) return;
    if (!imagen.naturalWidth || !imagen.naturalHeight || imagen.naturalWidth * imagen.naturalHeight > 16_000_000) {
      this.limpiarPrevisualizacion();
      this.error.set('La foto no es válida o supera los 16 megapíxeles. Selecciona otra imagen.');
      return;
    }
    this.vistaLista.set(true);
  }

  falloVista(evento: Event): void {
    if ((evento.target as HTMLImageElement).src !== this.previsualizacion()) return;
    this.limpiarPrevisualizacion();
    this.error.set('No se pudo abrir la imagen. Selecciona una foto JPG, JPEG, PNG o WebP válida.');
  }

  cancelarPrevisualizacion(): void {
    if (this.guardando()) return;
    this.limpiarPrevisualizacion();
    this.error.set(''); this.exito.set('');
  }

  guardar(): void {
    const archivo = this.archivoPendiente;
    if (!archivo || !this.vistaLista() || this.guardando() || this.cargando() || this.auth.usuario()?.rol !== 'CLIENTE') return;
    const datos = new FormData(); datos.append('archivo', archivo);
    this.guardando.set(true); this.error.set(''); this.exito.set('');
    this.escritura = this.http.put(this.url, datos, { responseType: 'blob' }).pipe(timeout(30000)).subscribe({
      next: foto => {
        this.guardando.set(false);
        if (!foto?.size) { this.error.set('No se recibió la foto guardada. Inténtalo nuevamente.'); return; }
        // Usar la respuesta del PUT: el avatar compartido reacciona sin otro GET.
        this.actualizar(foto);
        this.limpiarPrevisualizacion();
        this.exito.set('Foto de perfil actualizada.');
      },
      error: error => { this.guardando.set(false); this.error.set(this.mensaje(error)); }
    });
  }

  eliminar(): void {
    if (this.guardando() || this.cargando() || !this.tieneFoto() || this.auth.usuario()?.rol !== 'CLIENTE') return;
    this.guardando.set(true); this.error.set(''); this.exito.set('');
    this.escritura = this.http.delete<void>(this.url).pipe(timeout(15000)).subscribe({
      next: () => { this.ocultarImagen(); this.tieneFoto.set(false); this.limpiarPrevisualizacion(); this.guardando.set(false); this.exito.set('Foto de perfil eliminada.'); },
      error: () => { this.guardando.set(false); this.error.set('No se pudo eliminar la foto. Inténtalo nuevamente.'); }
    });
  }

  private limpiarPrevisualizacion(): void {
    const anterior = this.previsualizacion();
    if (anterior) URL.revokeObjectURL(anterior);
    this.previsualizacion.set(null);
    this.vistaLista.set(false);
    this.archivoPendiente = null;
  }

  ocultarImagen(): void {
    const anterior = this.imagen();
    if (anterior) URL.revokeObjectURL(anterior);
    this.imagen.set(null);
  }
  private actualizar(foto: Blob | null): void {
    this.ocultarImagen();
    this.tieneFoto.set(!!foto && foto.size > 0);
    if (foto?.size) this.imagen.set(URL.createObjectURL(foto));
  }
  private mensaje(error: HttpErrorResponse): string {
    if (error.status === 413) return 'La foto no puede superar los 5 MB.';
    if (error.status === 400) return 'La foto no es válida o supera los 16 megapíxeles. Usa JPG, JPEG, PNG o WebP.';
    return 'No se pudo guardar la foto. Inténtalo nuevamente.';
  }
}
