import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { Router, NavigationStart } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

/** Un solo elemento audio para preescuchas y publicaciones; siempre iniciado por un clic. */
@Injectable({ providedIn: 'root' })
export class ReproductorMusicService {
  readonly propietario = signal<object | null>(null);
  readonly sonando = signal(false);
  readonly posicion = signal(0);
  readonly error = signal('');
  readonly fuente = signal('');
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly documento = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private audio?: HTMLAudioElement;
  private inicio = 0;
  private fin = 0;
  private bucle = false;
  private operacion = 0;
  private reloj?: ReturnType<typeof setInterval>;

  constructor() {
    inject(Router).events.pipe(takeUntilDestroyed()).subscribe(evento => {
      if (evento instanceof NavigationStart) this.detener();
    });
    const ocultar = () => { if (this.documento.hidden) this.detener(); };
    if (this.navegador) this.documento.addEventListener('visibilitychange', ocultar);
    this.destroyRef.onDestroy(() => {
      this.detener();
      this.documento.removeEventListener('visibilitychange', ocultar);
    });
  }

  alternar(propietario: object, url: string, inicio: number, fin: number, bucle = false): void {
    if (!this.navegador || !Number.isFinite(inicio) || !Number.isFinite(fin) || inicio < 0 || fin <= inicio) return;
    if (!this.error() && this.propietario() === propietario && this.fuente() === url && this.inicio === inicio && this.fin === fin && this.bucle === bucle) {
      if (this.sonando()) { this.pausar(); return; }
      if (this.audio) {
        if (this.audio.readyState >= 1 && (this.audio.currentTime >= fin || this.audio.currentTime < inicio)) this.audio.currentTime = inicio;
        this.reproducir();
        return;
      }
    }
    this.detener();
    const audio = this.audio ??= this.crearAudio();
    this.propietario.set(propietario);
    this.fuente.set(url);
    this.inicio = inicio;
    this.fin = fin;
    this.bucle = bucle;
    this.posicion.set(inicio);
    audio.src = url;
    // play se solicita dentro del gesto del usuario; loadedmetadata fija el comienzo antes de sonar.
    audio.load();
    this.reproducir();
  }

  detener(propietario?: object): void {
    if (propietario && this.propietario() !== propietario) return;
    ++this.operacion;
    this.pausar();
    if (this.audio) {
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.propietario.set(null);
    this.fuente.set('');
    this.error.set('');
    this.posicion.set(0);
    this.bucle = false;
  }

  private pausar(): void {
    ++this.operacion;
    this.audio?.pause();
    this.sonando.set(false);
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = undefined;
  }

  /** Lectura directa para el cabezal del selector, sin otro reloj ni interpolacion. */
  posicionActual(propietario: object, url: string): number | null {
    return this.propietario() === propietario && this.fuente() === url && this.audio
      ? this.audio.currentTime : null;
  }

  private crearAudio(): HTMLAudioElement {
    const audio = new Audio();
    audio.preload = 'none';
    audio.onloadedmetadata = () => {
      if (!this.propietario()) return;
      if (!Number.isFinite(audio.duration) || audio.duration + 0.05 < this.fin) {
        this.fallar('La canción no permite reproducir este fragmento.');
        return;
      }
      audio.currentTime = this.inicio;
      this.posicion.set(this.inicio);
    };
    audio.ontimeupdate = () => this.actualizar();
    audio.onended = () => {
      if (this.bucle && this.sonando() && this.propietario()) this.terminarIntervalo(true);
      else this.pausar();
    };
    audio.onerror = () => { if (this.propietario() && audio.getAttribute('src')) this.fallar('No se pudo reproducir la música. Vuelve a intentarlo.'); };
    return audio;
  }

  private reproducir(): void {
    if (!this.audio) return;
    const operacion = ++this.operacion;
    this.error.set('');
    void this.audio.play().then(() => {
      if (operacion !== this.operacion) return;
      this.sonando.set(true);
      this.reloj = setInterval(() => this.actualizar(), 50);
    }).catch(() => {
      if (operacion === this.operacion) this.fallar('Pulsa de nuevo para activar el sonido.');
    });
  }

  private actualizar(): void {
    if (!this.audio || !this.propietario()) return;
    this.posicion.set(this.audio.currentTime);
    if (this.audio.currentTime >= this.fin) {
      this.terminarIntervalo(this.audio.ended);
    }
  }

  private terminarIntervalo(terminado: boolean): void {
    if (!this.audio) return;
    const repetir = this.bucle && this.sonando();
    if (!repetir || terminado) this.pausar();
    this.audio.currentTime = this.inicio;
    this.posicion.set(this.inicio);
    // Al llegar al final fisico del archivo, el elemento necesita otro play().
    if (repetir && terminado) this.reproducir();
  }

  private fallar(mensaje: string): void {
    this.pausar();
    this.error.set(mensaje);
  }
}
