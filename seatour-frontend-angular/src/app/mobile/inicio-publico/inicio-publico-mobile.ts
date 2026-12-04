import { ChangeDetectionStrategy, Component, ElementRef, HostListener, Injector, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ScrollReveal } from '../../directives/scroll-reveal';

@Component({
  selector: 'app-inicio-publico-mobile',
  standalone: true,
  imports: [RouterLink, ScrollReveal],
  templateUrl: './inicio-publico-mobile.html',
  styleUrl: './inicio-publico-mobile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InicioPublicoMobile {
  readonly menuAbierto = signal(false);
  private readonly menu = viewChild<ElementRef<HTMLDetailsElement>>('menu');
  private readonly botonMenu = viewChild<ElementRef<HTMLElement>>('botonMenu');
  private readonly enlaces = viewChild<ElementRef<HTMLElement>>('enlaces');
  private readonly injector = inject(Injector);

  alternarMenu(evento: MouseEvent): void {
    evento.preventDefault();
    if (this.menuAbierto()) {
      this.cerrarMenu(true);
      return;
    }
    this.menuAbierto.set(true);
    afterNextRender(() => {
      if (this.menuAbierto()) this.enlaces()?.nativeElement.querySelector<HTMLAnchorElement>('a')?.focus();
    }, { injector: this.injector });
  }

  cerrarMenu(devolverFoco = false): void {
    if (!this.menuAbierto()) return;
    this.menuAbierto.set(false);
    if (devolverFoco) this.botonMenu()?.nativeElement.focus();
  }

  alSalirDelMenu(evento: FocusEvent): void {
    if (!(evento.relatedTarget instanceof Node) || !this.menu()?.nativeElement.contains(evento.relatedTarget)) {
      this.cerrarMenu();
    }
  }

  @HostListener('document:pointerdown', ['$event'])
  cerrarFuera(evento: PointerEvent): void {
    if (evento.target instanceof Node && !this.menu()?.nativeElement.contains(evento.target)) this.cerrarMenu();
  }
}
