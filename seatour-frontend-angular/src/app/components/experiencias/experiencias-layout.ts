import { afterNextRender, Component, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ReservasNav } from '../reservas/reservas-nav';
import { EntradaSeccion } from '../../directives/entrada-seccion';
@Component({
  selector: 'app-experiencias-layout', standalone: true, imports: [RouterOutlet, ReservasNav, EntradaSeccion],
  templateUrl: './experiencias-layout.html', styleUrl: './experiencias-layout.css'
})
export class ExperienciasLayout {
  private readonly navbar = viewChild.required<ReservasNav, ElementRef<HTMLElement>>('navbar', { read: ElementRef });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      const navbar = this.navbar().nativeElement;
      const actualizarAltura = () => this.host.nativeElement.style.setProperty(
        '--experiencias-nav-height', `${Math.ceil(navbar.getBoundingClientRect().height)}px`
      );
      actualizarAltura();
      const observer = new ResizeObserver(actualizarAltura);
      observer.observe(navbar);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
