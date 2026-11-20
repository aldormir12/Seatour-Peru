import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import {
  Router,
  NavigationEnd,
  RouterLink,
  RouterLinkActive,
  RouterOutlet
} from '@angular/router';

import { AuthService } from '../../services/auth.service';


@Component({
  selector: 'app-operator-layout',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    RouterLinkActive
  ],
  template: `
    <div class="operator-shell">

      <header class="mobile-header">
        <a routerLink="/app/operador" class="mobile-brand" aria-label="SeaTour, inicio del operador">
          <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M5 19c3-2.8 6-2.8 9 0s6 2.8 9 0M7 14c2.5-2.1 5.2-2.1 7.7 0s5.2 2.1 7.7 0M10 10l6-6 6 6" /></svg>
          <span>SeaTour<small>OPERADOR</small></span>
        </a>
        <span class="mobile-section">{{ tituloSeccion() }}</span>
        <button #botonMenu type="button" class="menu-button" (click)="abrirMenu()"
          aria-label="Abrir menú de navegación" aria-controls="operator-mobile-menu" [attr.aria-expanded]="menuAbierto()" aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
      </header>
      <aside class="sidebar desktop-sidebar">
        <ng-container [ngTemplateOutlet]="contenidoSidebar" />
      </aside>

      <dialog #menuMovil id="operator-mobile-menu" class="sidebar mobile-drawer"
        aria-label="Menú de navegación del operador"
        (cancel)="cancelarMenu($event)" (close)="alCerrarMenu()" (click)="alPulsarFondo($event)">
        <button type="button" class="drawer-close menu-button" (click)="cerrarMenu()" aria-label="Cerrar menú" autofocus>
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
        <ng-container [ngTemplateOutlet]="contenidoSidebar" />
      </dialog>


      <!-- CONTENIDO -->
      <main class="content">
        <router-outlet />
      </main>

    </div>
    <ng-template #contenidoSidebar>


        <!-- Marca -->
        <div class="sidebar-top">

          <a
            routerLink="/app/operador"
            (click)="cerrarMenu()"
            class="brand"
          >
            <span
              class="brand-icon"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 32 32"
                fill="none"
              >
                <path
                  d="M5 19c3-2.8 6-2.8 9 0s6 2.8 9 0"
                />

                <path
                  d="M7 14c2.5-2.1 5.2-2.1 7.7 0 2.5 2.1 5.2 2.1 7.7 0"
                />

                <path
                  d="M10 10 16 4l6 6"
                />
              </svg>
            </span>

            <span class="brand-copy">
              <strong>SeaTour</strong>
              <small>OPERADOR</small>
            </span>
          </a>


          <!-- Navegación -->
          <nav
            class="nav"
            aria-label="Navegación del operador"
          >

            <a
              routerLink="/app/operador"
              (click)="cerrarMenu()"
              routerLinkActive="active"
              [routerLinkActiveOptions]="{ exact: true }"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="m3 11 9-8 9 8"
                />

                <path
                  d="M5 10v10h14V10"
                />

                <path
                  d="M9 20v-6h6v6"
                />
              </svg>

              <span>Hoy</span>
            </a>


            <a
              routerLink="/app/operador/mis-salidas"
              (click)="cerrarMenu()"
              routerLinkActive="active"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <rect
                  x="4"
                  y="5"
                  width="16"
                  height="15"
                  rx="2"
                />

                <path
                  d="M8 3v4M16 3v4M4 10h16"
                />
              </svg>

              <span>Mis salidas</span>
            </a>

          </nav>

        </div>


        <!-- Usuario -->
        @if (auth.usuario(); as usuario) {

          <div class="sidebar-bottom">

            <div class="user">

              <span class="avatar">
                {{ iniciales(usuario.nombre) }}
              </span>

              <div class="user-copy">
                <strong>
                  {{ usuario.nombre }}
                </strong>

                <small>
                  Operador
                </small>
              </div>

            </div>


            <button
              type="button"
              class="logout"
              (click)="salir()"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path d="M9 5H5v14h4" />
                <path d="m13 8 4 4-4 4" />
                <path d="M8 12h9" />
              </svg>

              <span>
                Cerrar sesión
              </span>
            </button>

          </div>

        }

    </ng-template>
  `,

  styles: [`
    :host {
      display: block;
      min-height: 100dvh;
      font-family: 'DM Sans', sans-serif;
      color: #13233f;
      background: #f4f7fb;
    }


    * {
      box-sizing: border-box;
    }


    .operator-shell {
      display: grid;
      grid-template-columns: 184px minmax(0, 1fr);
      min-height: 100dvh;
      background: #f4f7fb;
    }


    /* ==============================
       SIDEBAR
       ============================== */

    .sidebar {
      position: sticky;
      top: 0;

      display: flex;
      flex-direction: column;
      justify-content: space-between;

      width: 184px;
      height: 100dvh;

      padding: 22px 12px 18px;

      color: white;

      background:
        linear-gradient(
          180deg,
          #073555 0%,
          #062e4b 52%,
          #052944 100%
        );

      box-shadow:
        8px 0 28px rgba(15, 37, 61, 0.08);

      overflow-x: hidden;
      overflow-y: auto;
      z-index: 20;
    }


    .sidebar-top {
      min-width: 0;
    }


    /* ==============================
       MARCA
       ============================== */

    .brand {
      display: flex;
      align-items: center;
      gap: 10px;

      padding: 3px 8px 24px;

      color: white;
      text-decoration: none;
    }


    .brand-icon {
      width: 36px;
      height: 36px;

      display: grid;
      place-items: center;

      flex-shrink: 0;
    }


    .brand-icon svg {
      width: 31px;
      height: 31px;

      stroke: white;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }


    .brand-copy {
      display: flex;
      flex-direction: column;

      min-width: 0;
      line-height: 1;
    }


    .brand-copy strong {
      font-size: 18px;
      font-weight: 800;
      letter-spacing: -0.35px;
    }


    .brand-copy small {
      margin-top: 6px;

      font-size: 8px;
      font-weight: 700;

      letter-spacing: 2px;

      color: rgba(255, 255, 255, 0.58);
    }


    /* ==============================
       NAVEGACIÓN
       ============================== */

    .nav {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }


    .nav a {
      display: flex;
      align-items: center;
      gap: 12px;

      min-height: 44px;

      padding: 0 13px;

      border-radius: 8px;

      color: rgba(255, 255, 255, 0.82);
      text-decoration: none;

      font-size: 13px;
      font-weight: 700;

      transition:
        background 160ms ease,
        color 160ms ease;
    }


    .nav a svg {
      width: 19px;
      height: 19px;

      flex-shrink: 0;

      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }


    .nav a:hover {
      color: white;

      background:
        rgba(255, 255, 255, 0.07);
    }


    .nav a.active {
      color: white;

      background:
        linear-gradient(
          90deg,
          #145da0,
          #1767ae
        );

      box-shadow:
        0 5px 14px
        rgba(0, 0, 0, 0.12);
    }


    /* ==============================
       USUARIO
       ============================== */

    .sidebar-bottom {
      padding-top: 16px;

      border-top:
        1px solid
        rgba(255, 255, 255, 0.09);
    }


    .user {
      display: flex;
      align-items: center;
      gap: 10px;

      padding: 0 8px 13px;
    }


    .avatar {
      width: 34px;
      height: 34px;

      display: grid;
      place-items: center;

      flex-shrink: 0;

      border-radius: 50%;

      background: #dbeafe;
      color: #174b78;

      font-size: 11px;
      font-weight: 800;
    }


    .user-copy {
      display: flex;
      flex-direction: column;

      min-width: 0;
    }


    .user-copy strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;

      color: white;

      font-size: 11px;
      font-weight: 700;
    }


    .user-copy small {
      margin-top: 3px;

      color:
        rgba(255, 255, 255, 0.58);

      font-size: 9px;
    }


    .logout {
      width: 100%;
      min-height: 44px;

      display: flex;
      align-items: center;
      gap: 9px;

      padding: 9px 8px;

      border: 0;
      border-radius: 8px;

      color:
        rgba(255, 255, 255, 0.75);

      background: transparent;

      font: inherit;
      font-size: 11px;
      font-weight: 600;

      cursor: pointer;

      transition:
        color 160ms ease,
        background 160ms ease;
    }


    .logout:hover {
      color: white;

      background:
        rgba(255, 255, 255, 0.07);
    }


    .logout svg {
      width: 16px;
      height: 16px;

      fill: none;
      stroke: currentColor;

      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }


    /* ==============================
       CONTENIDO
       ============================== */

    .content {
      min-width: 0;
      min-height: 100dvh;

      overflow-x: hidden;

      background:
        linear-gradient(
          135deg,
          #f6f9fd 0%,
          #eef4fa 100%
        );
    }


    /* ==============================
       RESPONSIVE
       ============================== */

    .mobile-header { display: none; }
    .mobile-drawer:not([open]) { display: none; }
    .mobile-drawer {
      position: fixed;
      inset: 0 auto 0 0;
      width: min(300px, calc(100vw - 24px));
      max-width: none;
      height: 100dvh;
      max-height: 100dvh;
      margin: 0;
      border: 0;
      border-radius: 0 16px 16px 0;
      padding-top: max(66px, calc(env(safe-area-inset-top) + 54px));
      padding-bottom: max(18px, env(safe-area-inset-bottom));
    }
    .mobile-drawer::backdrop { background: rgb(2 20 33 / 55%); }
    .mobile-drawer .sidebar-bottom { margin-top: auto; }
    .mobile-drawer .sidebar-top { margin-bottom: 24px; }
    .menu-button {
      display: inline-flex;
      width: 44px;
      height: 44px;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: inherit;
      cursor: pointer;
    }
    .menu-button svg { width: 22px; height: 22px; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .menu-button:hover { background: rgb(255 255 255 / 10%); }
    .menu-button:focus-visible, .mobile-drawer a:focus-visible, .mobile-drawer .logout:focus-visible { outline: 2px solid #7dd3fc; outline-offset: -2px; }
    .drawer-close { position: absolute; right: 12px; top: max(12px, env(safe-area-inset-top)); }
    .sidebar-top, .sidebar-bottom { flex-shrink: 0; }
    @media (max-width: 767.98px) {
      .operator-shell { display: block; }
      .desktop-sidebar { display: none; }
      .mobile-header {
        position: sticky;
        top: 0;
        z-index: 20;
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 64px;
        padding: max(8px, env(safe-area-inset-top)) 12px 8px;
        background: #073555;
        color: white;
        box-shadow: 0 3px 14px rgb(15 37 61 / 10%);
      }
      .mobile-brand { display: inline-flex; min-height: 44px; align-items: center; gap: 7px; flex-shrink: 0; color: inherit; text-decoration: none; }
      .mobile-brand svg { width: 30px; height: 30px; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .mobile-brand span { font-size: 16px; font-weight: 800; line-height: 1; }
      .mobile-brand small { display: block; margin-top: 5px; font-size: 7px; font-weight: 600; letter-spacing: 1.4px; color: #b3cedd; }
      .mobile-section { flex: 1; min-width: 0; font-size: 12px; font-weight: 600; text-align: right; overflow-wrap: anywhere; }
      .content { min-height: calc(100dvh - 64px); }
    }
  `]
})
export class OperatorLayout {

  readonly auth =
    inject(AuthService);


  private readonly router =
    inject(Router);


  readonly menuAbierto = signal(false);
  private readonly menuMovil = viewChild<ElementRef<HTMLDialogElement>>('menuMovil');
  private readonly botonMenu = viewChild<ElementRef<HTMLButtonElement>>('botonMenu');
  private readonly document = inject(DOCUMENT);
  private desbloquearScroll?: () => void;
  private readonly urlActual = toSignal(this.router.events.pipe(
    filter(evento => evento instanceof NavigationEnd), map(evento => evento.urlAfterRedirects)
  ), { initialValue: this.router.url });
  readonly tituloSeccion = computed(() => {
    const ruta = this.urlActual().split(/[?#]/)[0];
    return /^\/app\/operador\/mis-salidas\/[^/]+/.test(ruta)
      ? 'Detalle de salida' : ruta.startsWith('/app/operador/mis-salidas') ? 'Mis salidas' : 'Hoy';
  });

  constructor() {
    this.router.events.pipe(filter(evento => evento instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.cerrarMenu());
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const media = this.document.defaultView?.matchMedia('(max-width: 767.98px)');
      if (!media) return;
      const cambiar = () => { if (!media.matches) this.cerrarMenu(); };
      media.addEventListener('change', cambiar);
      destroyRef.onDestroy(() => media.removeEventListener('change', cambiar));
    });
    destroyRef.onDestroy(() => this.desbloquearScroll?.());
  }

  abrirMenu(): void {
    const dialogo = this.menuMovil()?.nativeElement;
    if (!dialogo || dialogo.open) return;
    dialogo.showModal();
    this.menuAbierto.set(true);
    const elementos = [this.document.documentElement, this.document.body];
    const anteriores = elementos.map(elemento => ({
      valor: elemento.style.getPropertyValue('overflow'), prioridad: elemento.style.getPropertyPriority('overflow')
    }));
    elementos.forEach(elemento => elemento.style.setProperty('overflow', 'hidden'));
    this.desbloquearScroll = () => elementos.forEach((elemento, indice) => {
      const anterior = anteriores[indice];
      if (anterior.valor) elemento.style.setProperty('overflow', anterior.valor, anterior.prioridad);
      else elemento.style.removeProperty('overflow');
    });
  }

  cerrarMenu(): void {
    const dialogo = this.menuMovil()?.nativeElement;
    if (dialogo?.open) dialogo.close();
    this.alCerrarMenu();
  }

  alCerrarMenu(): void {
    const estabaAbierto = this.menuAbierto();
    this.menuAbierto.set(false);
    this.desbloquearScroll?.();
    this.desbloquearScroll = undefined;
    if (estabaAbierto && this.document.defaultView?.matchMedia('(max-width: 767.98px)').matches) {
      this.botonMenu()?.nativeElement.focus({ preventScroll: true });
    }
  }

  cancelarMenu(evento: Event): void { evento.preventDefault(); this.cerrarMenu(); }

  alPulsarFondo(evento: MouseEvent): void {
    const dialogo = this.menuMovil()?.nativeElement;
    if (!dialogo || evento.target !== dialogo) return;
    const rect = dialogo.getBoundingClientRect();
    if (evento.clientX < rect.left || evento.clientX > rect.right || evento.clientY < rect.top || evento.clientY > rect.bottom) {
      this.cerrarMenu();
    }
  }

  iniciales(
    nombre: string
  ): string {

    return nombre
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(
        parte =>
          parte[0]?.toUpperCase() ?? ''
      )
      .join('');
  }


  async salir(): Promise<void> {

    this.cerrarMenu();
    if (await this.auth.logout()) await this.router.navigateByUrl('/');
  }

}
