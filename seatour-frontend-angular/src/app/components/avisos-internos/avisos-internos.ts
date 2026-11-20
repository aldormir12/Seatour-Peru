import { afterNextRender, Component, computed, DestroyRef, ElementRef, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { finalize, forkJoin, Observable, of, switchMap, timeout } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { Notificacion, NotificacionesService } from '../../services/notificaciones.service';
import { SalidaProgramada, SalidasService } from '../../services/salidas.service';
import { ModoDemoService } from '../../services/modo-demo.service';

/** Bandeja ligera para los roles operativos. Reutiliza el servicio y las lecturas existentes, sin sondeo. */
@Component({ selector: 'app-avisos-internos', standalone: true, templateUrl: './avisos-internos.html' })
export class AvisosInternos {
  readonly abiertos = signal(false);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly noLeidos = signal(0);
  readonly lista = signal<Notificacion[]>([]);
  readonly pagina = signal(0);
  readonly paginas = signal(0);
  readonly error = signal('');
  private readonly api = inject(NotificacionesService);
  private readonly auth = inject(AuthService);
  private readonly demo = inject(ModoDemoService);
  readonly modoDemoActivo = computed(() => this.auth.usuario()?.rol === 'ADMIN' && this.demo.activo());
  private readonly salidas = inject(SalidasService);
  private readonly router = inject(Router);
  private readonly destruccion = inject(DestroyRef);
  private readonly host = inject(ElementRef<HTMLElement>);

  constructor() {
    afterNextRender(() => this.contar());
    this.api.refrescosContador.pipe(takeUntilDestroyed()).subscribe(id => {
      if (id !== this.auth.usuario()?.id) return;
      if (this.abiertos() && !this.cargando() && !this.guardando()) this.cargar(0);
      else this.contar();
    });
  }

  alternar(): void {
    this.abiertos.update(valor => !valor);
    if (this.abiertos()) this.cargar(0);
  }

  private contar(): void {
    this.api.contarNoLeidas().pipe(timeout(15_000), takeUntilDestroyed(this.destruccion)).subscribe({
      next: respuesta => this.noLeidos.set(respuesta.noLeidas), error: () => { /* La apertura permite reintentar. */ }
    });
  }

  cargar(pagina = this.pagina()): void {
    if (this.cargando() || this.guardando()) return;
    this.cargando.set(true);
    this.error.set('');
    forkJoin({ lista: this.api.listar(pagina), contador: this.api.contarNoLeidas() }).pipe(
      timeout(15_000), takeUntilDestroyed(this.destruccion), finalize(() => this.cargando.set(false))
    ).subscribe({
      next: respuesta => {
        this.lista.set(respuesta.lista.notificaciones);
        this.pagina.set(respuesta.lista.pagina);
        this.paginas.set(respuesta.lista.totalPaginas);
        this.noLeidos.set(respuesta.contador.noLeidas);
      },
      error: () => this.error.set('No se pudieron cargar los avisos. Vuelve a intentar.')
    });
  }

  abrir(aviso: Notificacion, navegar = true): void {
    const usuario = this.auth.usuario();
    if (!usuario || (usuario.rol !== 'ADMIN' && usuario.rol !== 'OPERADOR') || this.guardando() || this.cargando()) return;
    this.guardando.set(true);
    this.error.set('');
    const destino: Observable<SalidaProgramada | null> = navegar && aviso.salidaId
      ? (usuario.rol === 'OPERADOR' ? this.salidas.obtenerSalidaPropia(aviso.salidaId) : this.salidas.obtenerPorId(aviso.salidaId)) : of(null);
    destino.pipe(
      switchMap(() => aviso.leida ? of(aviso) : this.api.marcarLeida(aviso.id)),
      timeout(15_000), takeUntilDestroyed(this.destruccion), finalize(() => this.guardando.set(false))
    ).subscribe({
      next: actualizada => {
        this.lista.update(lista => lista.map(n => n.id === aviso.id ? actualizada : n));
        if (!aviso.leida) this.noLeidos.update(n => Math.max(0, n - 1));
        if (!navegar || !aviso.salidaId) return;
        const ruta = usuario.rol === 'ADMIN' ? ['/app/admin/salidas'] : ['/app/operador/mis-salidas', aviso.salidaId];
        void this.router.navigate(ruta, usuario.rol === 'ADMIN' ? { queryParams: { salidaMeteorologica: aviso.salidaId } } : {})
          .then(ok => { if (ok) this.abiertos.set(false); else this.error.set('No se pudo abrir el detalle.'); })
          .catch(() => this.error.set('No se pudo abrir el detalle.'));
      },
      error: () => this.error.set('El detalle ya no está disponible o no tienes acceso. Puedes marcar el aviso como leído sin abrirlo.')
    });
  }

  fecha(valor: string): string {
    return Number.isFinite(Date.parse(valor)) ? new Intl.DateTimeFormat('es-PE', {
      dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima'
    }).format(new Date(valor)) : 'Fecha no disponible';
  }

  contenidoSimulado(aviso: Notificacion): { tour: string; horario: string } {
    // Formato de presentación controlado por el backend; no se usa para permisos ni navegación.
    const lineas = aviso.mensaje.split('\n');
    return { tour: lineas[0] ?? '', horario: lineas.length >= 3 ? lineas[1] : '' };
  }

  @HostListener('document:click', ['$event'])
  cerrarFuera(evento: MouseEvent): void {
    if (evento.target instanceof Node && !this.host.nativeElement.contains(evento.target)) this.abiertos.set(false);
  }
  @HostListener('document:keydown.escape') cerrar(): void { this.abiertos.set(false); }
}
