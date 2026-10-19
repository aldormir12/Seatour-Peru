import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import {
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

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [
    ConfirmacionModal,
    RouterOutlet,
    RouterLink,
    RouterLinkActive
  ],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminLayout implements OnInit, OnDestroy {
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

  readonly ahora = signal(new Date());
  readonly usuario = this.auth.usuario;

  readonly nombre = computed(
    () => this.usuario()?.nombre?.trim() || 'Administrador'
  );

  readonly iniciales = computed(() => {
    const nombre = this.usuario()?.nombre?.trim() ?? '';
    const partes = nombre.split(/\s+/).filter(Boolean);

    return partes
      .slice(0, 2)
      .map((parte: string) => parte.charAt(0).toUpperCase())
      .join('') || 'AD';
  });

  private reloj?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.demo.consultar();
    this.sincronizacionDemo = setInterval(() => this.demo.consultar(), 15_000);
    this.reloj = setInterval(() => {
      this.ahora.set(new Date());
    }, 1_000);
  }

  ngOnDestroy(): void {
    clearInterval(this.sincronizacionDemo);
    if (this.reloj) {
      clearInterval(this.reloj);
    }
  }

  fecha(): string {
    return new Intl.DateTimeFormat('es-PE', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    }).format(this.ahora());
  }

  hora(): string {
    return new Intl.DateTimeFormat('es-PE', {
      hour: '2-digit',
      minute: '2-digit'
    }).format(this.ahora());
  }

  async salir(): Promise<void> {
    if (await this.auth.logout()) await this.router.navigateByUrl('/');
  }
}
