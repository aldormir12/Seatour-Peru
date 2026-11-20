import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet
} from '@angular/router';

import { ModoDemoService } from '../../services/modo-demo.service';
import { ConfirmacionService } from '../../services/confirmacion.service';
import { ToastService } from '../../services/toast.service';
import { AuthService } from '../../services/auth.service';
import { ConfirmacionModal } from '../../components/confirmacion-modal/confirmacion-modal';
import { AvisosInternos } from '../../components/avisos-internos/avisos-internos';
import { SimulacionMeteorologica } from '../../components/evaluacion-meteorologica/simulacion-meteorologica';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [
    ConfirmacionModal,
    AvisosInternos,
    SimulacionMeteorologica,
    RouterOutlet,
    RouterLink,
    RouterLinkActive
  ],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminLayout implements OnInit, OnDestroy {
  readonly compacto = signal(false);
  readonly menuMovil = signal(false);
  readonly esMovil = signal(false);
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly sidebar = viewChild<ElementRef<HTMLElement>>('sidebar');
  private readonly botonMenu = viewChild<ElementRef<HTMLButtonElement>>('botonMenu');
  private consultaMovil?: MediaQueryList;
  private focoMenu?: number;
  private readonly actualizarPantalla = () => {
    this.esMovil.set(this.consultaMovil?.matches ?? false);
    this.menuMovil.set(false);
    if (this.esMovil() && this.sidebar()?.nativeElement.contains(document.activeElement)) {
      this.botonMenu()?.nativeElement.focus();
    }
  };
  readonly auth = inject(AuthService);
  readonly demo = inject(ModoDemoService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly toast = inject(ToastService);
  private sincronizacionDemo?: ReturnType<typeof setInterval>;

  async cambiarModoDemo(): Promise<void> {
    if (!this.demo.disponible() || this.demo.cambiando()) return;
    const activar = !this.demo.activo();
    const aceptado = await this.confirmacion.confirmar({
      titulo: activar ? 'Activar Modo Demo' : 'Desactivar Modo Demo',
      mensaje: activar
        ? 'Las nuevas salidas serán de demostración y no admitirán reservas. Podrás iniciarlas sin pasajeros para preparar las transmisiones de SeaTour Live.'
        : 'Se ocultarán las salidas de demostración y se detendrán sus transmisiones. Las nuevas salidas seguirán la programación habitual',
      variante: 'warning',
      textoConfirmar: activar ? 'Activar Modo Demo' : 'Desactivar Modo Demo'
    });
    if (!aceptado) return;
    this.demo.cambiando.set(true);
    this.demo.cambiar(activar).subscribe({
      next: () => {
        this.demo.cambiando.set(false);
        this.toast.success(activar ? 'Modo Demo activado.' : 'Modo Demo desactivado.');
      },
      error: () => {
        this.demo.cambiando.set(false);
        this.demo.consultar();
        this.toast.error('No se pudo cambiar el Modo Demo.');
      }
    });
  }

  private readonly router = inject(Router);

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe(evento => {
      if (evento instanceof NavigationEnd && this.menuMovil()) this.cerrarMenuMovil(true);
    });
  }

  alternarMenu(): void {
    if (this.esMovil()) {
      if (this.menuMovil()) { this.cerrarMenuMovil(); return; }
      this.menuMovil.set(true);
      this.focoMenu = requestAnimationFrame(() => {
        this.focoMenu = undefined;
        if (this.menuMovil()) this.sidebar()?.nativeElement.querySelector<HTMLAnchorElement>('nav a')?.focus();
      });
    } else this.compacto.update(compacto => !compacto);
  }

  cerrarMenuMovil(devolverFoco = false): void {
    if (this.focoMenu !== undefined) cancelAnimationFrame(this.focoMenu);
    this.focoMenu = undefined;
    this.menuMovil.set(false);
    if (devolverFoco) this.botonMenu()?.nativeElement.focus();
  }

  @HostListener('document:keydown.escape')
  escaparMenu(): void {
    if (this.menuMovil() && !this.confirmacion.solicitud()) this.cerrarMenuMovil(true);
  }

  @HostListener('document:pointerdown', ['$event'])
  cerrarAlSalir(evento: PointerEvent): void {
    if (!this.menuMovil() || this.confirmacion.solicitud()) return;
    const objetivo = evento.target;
    if (objetivo instanceof Node && !this.sidebar()?.nativeElement.contains(objetivo)
        && !this.botonMenu()?.nativeElement.contains(objetivo)) this.cerrarMenuMovil();
  }

  @HostListener('document:focusin', ['$event'])
  cerrarAlCambiarFoco(evento: FocusEvent): void {
    if (!this.menuMovil() || this.confirmacion.solicitud()) return;
    if (evento.target instanceof Node && !this.sidebar()?.nativeElement.contains(evento.target)) this.cerrarMenuMovil();
  }

  readonly usuario = this.auth.usuario;

  readonly iniciales = computed(() => {
    const nombre = this.usuario()?.nombre?.trim() ?? '';
    const partes = nombre.split(/\s+/).filter(Boolean);

    return partes
      .slice(0, 2)
      .map((parte: string) => parte.charAt(0).toUpperCase())
      .join('') || 'AD';
  });

  ngOnInit(): void {
    if (this.navegador) {
      this.consultaMovil = window.matchMedia('(width < 768px)');
      this.actualizarPantalla();
      this.consultaMovil.addEventListener('change', this.actualizarPantalla);
    }
    this.demo.consultar();
    this.sincronizacionDemo = setInterval(() => this.demo.consultar(), 15_000);
  }

  ngOnDestroy(): void {
    this.consultaMovil?.removeEventListener('change', this.actualizarPantalla);
    if (this.focoMenu !== undefined) cancelAnimationFrame(this.focoMenu);
    clearInterval(this.sincronizacionDemo);
  }

  async salir(): Promise<void> {
    if (await this.auth.logout()) await this.router.navigateByUrl('/');
  }
}
