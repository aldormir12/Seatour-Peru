import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, inject, Injector, input, output, signal, viewChild } from '@angular/core';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

/** Solo presentación: las acciones y el estado de sesión pertenecen a ReservasNav. */
@Component({
  selector: 'app-cabecera-cliente-mobile',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './cabecera-cliente.html',
  styleUrl: './cabecera-cliente.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CabeceraClienteMobile {
  readonly inactiva = input(false);
  readonly noLeidas = input(0);
  readonly notificacionesAbiertas = input(false);
  readonly guardandoLectura = input(false);
  readonly perfil = output<void>();
  readonly notificaciones = output<HTMLButtonElement>();
  readonly salir = output<void>();
  readonly menuAbierto = signal(false);
  private readonly menu = viewChild<ElementRef<HTMLDetailsElement>>('menuMovil');
  private readonly boton = viewChild<ElementRef<HTMLElement>>('botonMenu');
  private readonly injector = inject(Injector);
  readonly enlaces = [
    { texto: 'Inicio', ruta: '/app/dashboard' },
    { texto: 'Tours', ruta: '/app/tours' },
    { texto: 'Mis reservas', ruta: '/app/mis-reservas' },
    { texto: 'Experiencias', ruta: '/experiencias' },
    { texto: 'SeaTour Live', ruta: '/app/live' }
  ];

  constructor() {
    inject(Router).events.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(evento => {
      if (evento instanceof NavigationStart) this.cerrarMenu();
    });
  }

  alternarMenu(evento: MouseEvent): void {
    evento.preventDefault();
    if (this.inactiva()) return;
    if (this.menuAbierto()) { this.cerrarMenu(true); return; }
    this.menuAbierto.set(true);
    afterNextRender(() => {
      if (this.menuAbierto()) this.menu()?.nativeElement.querySelector<HTMLAnchorElement>('a')?.focus();
    }, { injector: this.injector });
  }

  cerrarMenu(devolverFoco = false): void {
    if (!this.menuAbierto()) return;
    this.menuAbierto.set(false);
    if (devolverFoco) this.boton()?.nativeElement.focus();
  }

  alSalirDelMenu(evento: FocusEvent): void {
    if (!(evento.relatedTarget instanceof Node) || !this.menu()?.nativeElement.contains(evento.relatedTarget)) this.cerrarMenu();
  }

  @HostListener('document:pointerdown', ['$event'])
  alPulsarFuera(evento: PointerEvent): void {
    if (evento.target instanceof Node && !this.menu()?.nativeElement.contains(evento.target)) this.cerrarMenu();
  }

  abrirPerfil(): void {
    if (this.inactiva()) return;
    this.cerrarMenu(true);
    this.perfil.emit();
  }

  abrirNotificaciones(boton: HTMLButtonElement): void {
    if (this.inactiva()) return;
    this.cerrarMenu();
    this.notificaciones.emit(boton);
  }

  cerrarSesion(): void {
    if (this.inactiva()) return;
    this.cerrarMenu(true);
    this.salir.emit();
  }
}
