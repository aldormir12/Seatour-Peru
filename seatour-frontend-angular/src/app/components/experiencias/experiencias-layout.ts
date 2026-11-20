import { CompartirExperiencia } from './compartir-experiencia';
import { ExperienciasTourService } from './experiencias-tour.service';
import { RecomendacionesComponent } from '../dashboard-cliente/recomendaciones/recomendaciones';
import { afterEveryRender, afterNextRender, Component, effect, DestroyRef, ElementRef, inject, NgZone, untracked, viewChild } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ReservasNav } from '../reservas/reservas-nav';
import { EntradaSeccion } from '../../directives/entrada-seccion';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
@Component({
  selector: 'app-experiencias-layout', standalone: true, providers: [ExperienciasTourService],
  host: { '[class.experiencias-cliente-responsive]': 'permisos.esCliente()' },
  imports: [RouterOutlet, ReservasNav, EntradaSeccion, RecomendacionesComponent, CompartirExperiencia],
  templateUrl: './experiencias-layout.html', styleUrl: './experiencias-layout.css'
})
export class ExperienciasLayout {
  readonly permisos = inject(ExperienciasPermisosService);
  private readonly navbar = viewChild.required<ReservasNav, ElementRef<HTMLElement>>('navbar', { read: ElementRef });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly consultaTour = inject(ExperienciasTourService);
  private readonly detalleTour = viewChild(RecomendacionesComponent);
  private readonly zone = inject(NgZone);

  constructor() {
    effect(() => {
      const tour = this.consultaTour.tour();
      const detalle = this.detalleTour();
      if (tour && detalle) untracked(() => detalle.abrirDetalle(tour));
    });
    let desbloquear: (() => void) | undefined;
    let focoAnterior: HTMLElement | null = null;
    let modalEnfocado = false;
    afterEveryRender(() => {
      const body = this.host.nativeElement.ownerDocument.body;
      if (this.consultaTour.solicitud() !== null) {
        if (!desbloquear) {
          focoAnterior = body.ownerDocument.activeElement as HTMLElement | null;
          const overflow = body.style.overflow;
          if (overflow !== 'hidden') body.style.overflow = 'hidden';
          desbloquear = () => { if (overflow !== 'hidden') body.style.overflow = overflow; };
        }
        if (!modalEnfocado && this.detalleTour()?.modalAbierto()) {
          this.host.nativeElement.querySelector<HTMLElement>('[data-consulta-tour]')?.focus();
          modalEnfocado = true;
        }
      } else if (desbloquear) {
        desbloquear(); desbloquear = undefined; modalEnfocado = false;
        focoAnterior?.focus({ preventScroll: true });
      }
    });
    this.destroyRef.onDestroy(() => desbloquear?.());
    afterNextRender(() => this.zone.runOutsideAngular(() => {
      const navbar = this.navbar().nativeElement;
      const host = this.host.nativeElement;
      const ventana = navbar.ownerDocument.defaultView;
      if (!ventana) return;
      const movimientoReducido = ventana.matchMedia('(prefers-reduced-motion: reduce)');
      let frame = 0;
      let alturaInicial = 96;
      let ultimoAncho = ventana.innerWidth;
      const actualizarAltura = () => host.style.setProperty(
        '--experiencias-nav-height', `${navbar.getBoundingClientRect().height}px`
      );
      const actualizar = () => {
        frame = 0;
        // El scroll de los dialogos no debe cambiar el estado del encabezado.
        if (navbar.ownerDocument.body.style.overflow === 'hidden') return;
        const progreso = Math.min(1, Math.max(0, ventana.scrollY / 180));
        host.style.setProperty('--nav-progreso', String(progreso));
        host.style.setProperty('--nav-mezcla', `${progreso * 100}%`);
        host.style.setProperty('--nav-imagen-y', movimientoReducido.matches ? '0px' : `${-progreso * alturaInicial}px`);
        actualizarAltura();
      };
      const programar = () => { if (!frame) frame = ventana.requestAnimationFrame(actualizar); };
      const medirInicio = () => {
        const progresoAnterior = host.style.getPropertyValue('--nav-progreso') || '0';
        host.style.setProperty('--nav-progreso', '0');
        alturaInicial = navbar.getBoundingClientRect().height;
        host.style.setProperty('--nav-altura-inicial', `${alturaInicial}px`);
        host.style.setProperty('--nav-progreso', progresoAnterior);
        actualizar();
      };
      const redimensionar = () => {
        if (ventana.innerWidth !== ultimoAncho) {
          ultimoAncho = ventana.innerWidth;
          medirInicio();
        } else programar();
      };
      medirInicio();
      const observer = new ResizeObserver(actualizarAltura);
      observer.observe(navbar);
      ventana.addEventListener('scroll', programar, { passive: true });
      ventana.addEventListener('resize', redimensionar, { passive: true });
      movimientoReducido.addEventListener('change', programar);
      this.destroyRef.onDestroy(() => {
        observer.disconnect();
        ventana.cancelAnimationFrame(frame);
        ventana.removeEventListener('scroll', programar);
        ventana.removeEventListener('resize', redimensionar);
        movimientoReducido.removeEventListener('change', programar);
      });
    }));
  }
}
