import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { FotoPerfilService } from '../../services/foto-perfil.service';
import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, HostListener, inject, Injector, input, OnDestroy, signal, viewChild } from '@angular/core';
import { CabeceraClienteMobile } from '../../mobile/cabecera-cliente/cabecera-cliente';
import { catchError, finalize, of, throwError, timeout, EMPTY, filter, forkJoin, interval, merge, Subscription, switchMap } from 'rxjs';
import { NotificacionesService, Notificacion } from '../../services/notificaciones.service';
import { ReservasService } from '../../services/reservas.service';
import { ExperienciasService } from '../../services/experiencias/experiencias.service';
import { PerfilCliente } from '../perfil-cliente/perfil-cliente';
import {
  Router,
  RouterLink,
  RouterLinkActive
} from '@angular/router';

import { AuthService } from '../../services/auth.service';
import {
  inicioPorRol,
  reservasPorRol
} from '../../navigation';

interface NavLink {
  label: string;
  route: string;
}

@Component({
  selector: 'app-reservas-nav',
  standalone: true,
  host: {
    '[class.nav-solido]': "variante() === 'solido'",
    '[class.cabecera-externa]': 'cabeceraExternaActiva()',
    '[class.navegacion-cliente]': "auth.usuario()?.rol === 'CLIENTE'",
    '[class.motion-nav]': "!auth.usuario() || auth.usuario()?.rol === 'CLIENTE'",
    '[class.menu-cliente-abierto]': 'menuClienteAbierto()',
    '[style.--notificaciones-externas-top.px]': 'cabeceraExternaActiva() ? posicionPanelExterno() : null'
  },
  styleUrl: './reservas-nav.mobile.scss',

  imports: [
    CabeceraClienteMobile,
    AvatarUsuario,
    RouterLink,
    RouterLinkActive,
    PerfilCliente
  ],

  template: `
    @if (cabeceraExternaActiva()) {
      <app-cabecera-cliente-mobile
        [noLeidas]="noLeidas()" [notificacionesAbiertas]="notificacionesAbiertas()"
        [guardandoLectura]="guardandoLectura()"
        (perfil)="abrirPerfil()" (notificaciones)="alternarNotificacionesDesde($event)" (salir)="salir()" />
    }
    <nav
      class="nav-shell"
      aria-label="Navegación principal"
    >

      <div class="nav-left">

        <!-- MARCA -->
        <a
          class="brand"
          routerLink="/"
        >

          <span
            class="brand-icon"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24">
              <path
                d="M4 13c2.2-2 4.5-2 6.7 0 2.2 2 4.5 2 6.6 0"
              />

              <path
                d="M5 9c1.8-1.5 3.8-1.5 5.6 0 1.8 1.5 3.8 1.5 5.6 0"
              />
            </svg>
          </span>


          <span class="brand-text">

            <strong>
              SeaTour
            </strong>

            <small>
              PERÚ
            </small>

          </span>

        </a>


        <!-- NAVEGACIÓN -->
        <div class="nav-links" id="enlaces-principales" #enlacesPrincipal (click)="cerrarMenuCliente()">

          @for (
            link of enlaces();
            track link.route
          ) {

            <a
              [class.motion-enlace]="!auth.usuario() || auth.usuario()?.rol === 'CLIENTE'"
              [routerLink]="link.route"
              routerLinkActive="active-link"
              [routerLinkActiveOptions]="{
                exact:
                  link.route === '/app/dashboard'
              }"
            >
              {{ link.label }}
            </a>

          }

          @if (auth.usuario()?.rol === 'CLIENTE' && !cabeceraExternaActiva()) {
            <button class="cliente-menu-logout" type="button" (click)="salir()">
              Cerrar sesión
            </button>
          }

        </div>

      </div>


      <!-- LADO DERECHO -->
      <div class="nav-right">

        @if (auth.usuario()?.rol === 'CLIENTE' && !cabeceraExternaActiva()) {
          <button class="cliente-menu-toggle" type="button" #menuClienteBoton
            aria-controls="enlaces-principales" [attr.aria-expanded]="menuClienteAbierto()"
            (click)="alternarMenuCliente()">Menú</button>
        }

        @if (
          auth.usuario();
          as usuario
        ) {

          @if (usuario.rol === 'CLIENTE') {
            <div class="notifications-anchor" #notificacionesZona>
              <button class="notification-btn" type="button" #campanita (click)="alternarNotificaciones()"
                [disabled]="guardandoLectura()"
                [attr.aria-label]="'Notificaciones, ' + noLeidas() + ' no leídas'"
                [attr.aria-expanded]="notificacionesAbiertas()" aria-controls="panel-notificaciones">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 4a4 4 0 0 0-4 4v2.1c0 .7-.2 1.3-.6 1.9L6 14.2V16h12v-1.8L16.6 12c-.4-.6-.6-1.2-.6-1.9V8a4 4 0 0 0-4-4Z" />
                  <path d="M10 18a2 2 0 0 0 4 0" />
                </svg>
                @if (noLeidas() > 0) { <span class="notification-badge" aria-hidden="true">{{ noLeidas() }}</span> }
              </button>
              @if (notificacionesAbiertas()) {
                <section id="panel-notificaciones" class="notifications-panel" animate.enter="cliente-popover-entrando" animate.leave="cliente-popover-saliendo" aria-labelledby="notificaciones-titulo"
                  [attr.aria-busy]="cargandoNotificaciones() || guardandoLectura()">
                  <header class="notifications-header">
                    <div><span class="notifications-eyebrow">SEATOUR</span><h2 id="notificaciones-titulo">Notificaciones</h2></div>
                    <button #cerrarPanelNotificaciones type="button" class="notifications-close" (click)="cerrarNotificaciones(cabeceraExternaActiva())" aria-label="Cerrar notificaciones">×</button>
                  </header>
                  <div class="notifications-toolbar">
                    <span>{{ noLeidas() }} sin leer</span>
                    <button type="button" (click)="marcarTodasNotificaciones()"
                      [disabled]="noLeidas() === 0 || cargandoNotificaciones() || guardandoLectura()">Marcar todas como leídas</button>
                  </div>
                  @if (errorNotificaciones()) {
                    <div class="notifications-error" role="alert">{{ errorNotificaciones() }}
                      <button type="button" (click)="refrescarNotificaciones(paginaNotificaciones())"
                        [disabled]="cargandoNotificaciones() || guardandoLectura()">Reintentar</button>
                    </div>
                  }
                  <div class="notifications-list" aria-live="polite">
                    @if (cargandoNotificaciones()) {
                      <p class="notifications-state" role="status">Cargando notificaciones…</p>
                    } @else if (notificacionesLista().length === 0 && !errorNotificaciones()) {
                      <div class="notifications-state"><strong>Todo al día</strong><p>Aún no tienes notificaciones.</p></div>
                    } @else {
                      @for (aviso of notificacionesLista(); track aviso.id) {
                        <article class="notification-item" [class.notification-unread]="!aviso.leida"
                          tabindex="0" [attr.aria-label]="aviso.titulo"
                          (click)="pulsarTarjeta($event, aviso)"
                          (keydown.enter)="pulsarTarjeta($event, aviso)"
                          (keydown.space)="pulsarTarjeta($event, aviso)">
                          @let estilo = estiloNotificacion(aviso.tipo);
                          <span class="notification-icon" [class.notification-icon-like]="estilo === 'like'"
                            [class.notification-icon-reserva]="estilo === 'reserva'" [class.notification-icon-moderacion]="estilo === 'moderacion'" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                              @switch (estilo) {
                                @case ('like') { <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" /> }
                                @case ('reserva') { <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2M8 18h2" /> }
                                @case ('moderacion') { <path d="M12 3 4 6v6c0 4.5 8 9 8 9s8-4.5 8-9V6Z" /><path d="M12 8v5m0 3h.01" /> }
                                @default { <path d="M12 4a4 4 0 0 0-4 4v2.1c0 .7-.2 1.3-.6 1.9L6 14.2V16h12v-1.8L16.6 12c-.4-.6-.6-1.2-.6-1.9V8a4 4 0 0 0-4-4ZM10 19a2 2 0 0 0 4 0" /> }
                              }
                            </svg>
                            <span class="notification-status-dot" [class.is-unread]="!aviso.leida"></span>
                          </span>
                          <div class="notification-copy">
                            <button type="button" class="notification-open" (click)="abrirNotificacion(aviso)"
                              [disabled]="guardandoLectura() || cargandoNotificaciones()">
                              <h3>{{ aviso.titulo }}</h3><p>{{ aviso.mensaje }}</p>
                            </button>
                            @if (aviso.tipo === 'RESERVA_CONFIRMADA') {
                              <p>Revisa el comprobante QR de tu reserva en tu correo.</p>
                              <a class="notification-read" href="https://mail.google.com/" target="_blank" rel="noopener noreferrer"
                                (click)="marcarNotificacion(aviso)">Abrir Gmail</a>
                            }
                            <div class="notification-footer">
                              <div class="notification-meta">
                                <time [attr.datetime]="aviso.creadaEn" [attr.title]="fechaExactaNotificacion(aviso.creadaEn)"
                                  [attr.aria-label]="fechaExactaNotificacion(aviso.creadaEn)">{{ tiempoNotificacion(aviso.creadaEn) }}</time>
                                <span>{{ aviso.leida ? 'Leída' : 'No leída' }}</span>
                              </div>
                              @if (!aviso.leida) {
                                <button type="button" class="notification-read notification-read-inline" (click)="marcarNotificacion(aviso)"
                                  [attr.aria-label]="'Marcar como leída: ' + aviso.titulo"
                                  [disabled]="guardandoLectura() || cargandoNotificaciones()">Marcar como leída</button>
                              }
                            </div>
                          </div>
                        </article>
                      }
                    }
                  </div>
                  @if (totalPaginasNotificaciones() > 1) {
                    <footer class="notifications-pagination">
                      <button type="button" (click)="refrescarNotificaciones(paginaNotificaciones() - 1)"
                        [disabled]="paginaNotificaciones() === 0 || cargandoNotificaciones() || guardandoLectura()">Anterior</button>
                      <span>{{ paginaNotificaciones() + 1 }} / {{ totalPaginasNotificaciones() }}</span>
                      <button type="button" (click)="refrescarNotificaciones(paginaNotificaciones() + 1)"
                        [disabled]="paginaNotificaciones() + 1 >= totalPaginasNotificaciones() || cargandoNotificaciones() || guardandoLectura()">Siguiente</button>
                    </footer>
                  }
                </section>
              }
            </div>
          }

          <div class="user-actions">

            <!-- PERFIL -->
            <button
              class="user-chip"
              type="button"
              (click)="abrirPerfil()"
              [disabled]="usuario.rol !== 'CLIENTE'"
              [attr.aria-expanded]="perfilAbierto()"
              aria-label="Ver mi perfil"
            >

              <app-avatar-usuario [usuarioId]="usuario.id" [nombre]="usuario.nombre" [tamano]="32" />


              <span class="user-copy">

                <small>
                  Hola,
                </small>

                <strong>
                  {{ usuario.nombre }}
                </strong>

              </span>


              <svg
                class="profile-arrow"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  d="m9 6 6 6-6 6"
                />
              </svg>

            </button>


            <!-- CERRAR SESIÓN -->
            <button
              class="logout-btn"
              type="button"
              (click)="salir()"
              aria-label="Cerrar sesión"
            >

              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  d="M9 5H5v14h4"
                />

                <path
                  d="M13 8l4 4-4 4"
                />

                <path
                  d="M8 12h9"
                />
              </svg>

            </button>

          </div>

        } @else {

          <div class="guest-actions">

            <a
              class="ghost-link"
              routerLink="/login"
            >
              Iniciar sesión
            </a>

            <a
              class="primary-link"
              routerLink="/registro"
            >
              Registrarse
            </a>

          </div>

        }

      </div>

    </nav>
<dialog
  #panelPerfil
  class="profile-dialog"
  aria-label="Mi perfil"
  (click)="alPulsarPanelPerfil($event)"
  (cancel)="$event.preventDefault(); cerrarPerfil()"
  (close)="perfilAbierto.set(false)"
>
  <aside class="profile-panel">

    @if (
      auth.usuario();
      as usuario
    ) {

      <header class="profile-panel-header">

        <div class="profile-identity">

          <app-avatar-usuario class="profile-avatar-large" [usuarioId]="usuario.id" [nombre]="usuario.nombre" [tamano]="64"
            [attr.aria-busy]="fotoPerfil.guardando() || fotoPerfil.cargando()" />

          <div class="profile-identity-copy">

            <span class="profile-eyebrow">
              Mi perfil
            </span>

            <strong>
              {{ usuario.nombre }}
            </strong>

            <small>
              {{ usuario.correo }}
            </small>
            <input #archivoFoto type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" hidden
              (change)="seleccionarFotoPerfil($event)" />
            <div class="profile-photo-actions">
              <button type="button" (click)="archivoFoto.click()" [disabled]="fotoPerfil.guardando() || fotoPerfil.cargando()">Cambiar foto</button>
              @if (fotoPerfil.tieneFoto() && !fotoPerfil.previsualizacion()) {
                <button type="button" (click)="fotoPerfil.eliminar()" [disabled]="fotoPerfil.guardando() || fotoPerfil.cargando()">Eliminar foto</button>
              }
            </div>
            <p class="profile-photo-help">JPG, JPEG, PNG o WebP · Hasta 5 MB</p>
            @if (fotoPerfil.guardando()) { <p class="profile-photo-help" role="status">Actualizando foto…</p> }
            @if (fotoPerfil.error()) { <p class="profile-photo-error" role="alert">{{ fotoPerfil.error() }}</p> }
            @if (fotoPerfil.exito()) { <p class="profile-photo-success" role="status">{{ fotoPerfil.exito() }}</p> }


          </div>

        </div>


        <button
          type="button"
          class="profile-close"
          (click)="cerrarPerfil()"
          aria-label="Cerrar perfil"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18"></path>
          </svg>
        </button>

      </header>

    }


    @if (fotoPerfil.previsualizacion(); as vista) {
      <section class="profile-photo-preview" aria-labelledby="foto-vista-titulo">
        <img [src]="vista" alt="Vista previa de tu nueva foto de perfil" (load)="fotoPerfil.validarVista($event)" (error)="fotoPerfil.falloVista($event)" />
        <div class="profile-photo-preview-copy">
          <h3 id="foto-vista-titulo">Vista previa</h3>
          <p>Tu foto actual se mantiene hasta que guardes.</p>
          @if (!fotoPerfil.vistaLista()) { <p role="status">Preparando imagen…</p> }
          <div class="profile-photo-preview-actions">
            <button type="button" class="profile-photo-save" (click)="fotoPerfil.guardar()" [disabled]="fotoPerfil.guardando() || !fotoPerfil.vistaLista()">
              {{ fotoPerfil.guardando() ? 'Guardando…' : 'Guardar foto' }}
            </button>
            <button type="button" class="profile-photo-cancel" (click)="fotoPerfil.cancelarPrevisualizacion()" [disabled]="fotoPerfil.guardando()">Cancelar</button>
          </div>
        </div>
      </section>
    }

    <div class="profile-panel-body">

      @if (
        perfilAbierto() &&
        auth.usuario()?.rol === 'CLIENTE'
      ) {

        <app-perfil-cliente />

      }

    </div>

  </aside>
</dialog>
  `,
styles: [`

  .notification-open { display: block; width: 100%; text-align: left; color: inherit; font: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
  .notification-open:focus-visible { outline: 2px solid #119be3; outline-offset: 4px; }

  .profile-dialog {
    position: fixed;
    inset: 0 0 0 auto;

    width: min(100%, 500px);
    max-width: 100vw;

    height: 100dvh;
    max-height: 100dvh;

    margin: 0;
    padding: 0;

    border: 0;

    background: transparent;
    color: #102d41;

    overflow: hidden;

    box-shadow:
      -30px 0 80px
      rgba(3, 15, 24, 0.26);
  }


  .profile-dialog::backdrop {
    background:
      rgba(3, 14, 22, 0.52);

    backdrop-filter:
      blur(4px);

    -webkit-backdrop-filter:
      blur(4px);
  }


  .profile-panel {
    display: flex;
    flex-direction: column;

    width: 100%;
    height: 100%;

    background: #f5f7f8;
  }


  .profile-photo-actions { display: flex; flex-wrap: wrap; gap: 8px 12px; margin-top: 8px; }
  .profile-photo-actions button { border: 0; border-radius: 4px; padding: 4px 0; background: transparent; color: #a8e9e2; font: inherit; font-size: 11px; font-weight: 500; cursor: pointer; }
  .profile-photo-actions button:disabled { opacity: .5; cursor: default; }
  .profile-photo-actions button:focus-visible { outline: 2px solid #a8e9e2; outline-offset: 3px; }
  .profile-photo-help, .profile-photo-error { margin: 6px 0 0; font-size: 10px; line-height: 15px; overflow-wrap: anywhere; }
  .profile-photo-help { color: #b3cbd3; }
  .profile-photo-error { color: #ffd6cf; }
  .profile-photo-success { margin: 6px 0 0; color: #a8e9e2; font-size: 11px; line-height: 16px; }
  .profile-photo-preview { display: flex; flex-shrink: 0; align-items: center; gap: 14px; padding: 16px 20px; border-bottom: 1px solid #DFE7EC; background: #f4faf9; color: #183347; }
  .profile-photo-preview > img { display: block; width: 64px; height: 64px; flex-shrink: 0; border: 2px solid #cce7e4; border-radius: 50%; object-fit: cover; }
  .profile-photo-preview-copy { min-width: 0; flex: 1; }
  .profile-photo-preview h3 { margin: 0; font-size: 13px; font-weight: 600; line-height: 20px; }
  .profile-photo-preview p { margin: 3px 0 0; font-size: 11px; line-height: 16px; color: #627789; overflow-wrap: anywhere; }
  .profile-photo-preview-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .profile-photo-preview-actions button { min-height: 36px; border: 1px solid #DFE7EC; border-radius: 9px; padding: 7px 12px; font: inherit; font-size: 11px; font-weight: 500; cursor: pointer; }
  .profile-photo-preview-actions .profile-photo-save { background: #287f89; border-color: #287f89; color: #fff; }
  .profile-photo-preview-actions .profile-photo-cancel { background: #fff; color: #183347; }
  .profile-photo-preview-actions button:disabled { opacity: .5; cursor: default; }
  .profile-photo-preview-actions button:focus-visible { outline: 2px solid #287f89; outline-offset: 3px; }
  .profile-panel-header {
    position: relative;

    display: flex;
    align-items: center;
    justify-content: space-between;

    gap: 18px;

    flex-shrink: 0;

    padding:
      22px
      22px
      20px;

    color: white;

    background:
      linear-gradient(
        135deg,
        #071923 0%,
        #0d2e3b 58%,
        #105b5c 130%
      );

    border-bottom:
      1px solid
      rgba(255, 255, 255, 0.08);
  }


  .profile-panel-header::after {
    content: '';

    position: absolute;

    left: 22px;
    right: 22px;
    bottom: 0;

    height: 1px;

    background:
      linear-gradient(
        90deg,
        rgba(78, 220, 210, 0.45),
        transparent
      );
  }


  .profile-identity {
    display: flex;
    align-items: center;

    gap: 14px;

    min-width: 0;
  }


  .profile-avatar-large {
    width: 64px;
    height: 64px;

    display: grid;
    place-items: center;

    flex-shrink: 0;

    border-radius: 50%;
    overflow: hidden;

    color: #083342;

    background:
      linear-gradient(
        145deg,
        #dffff9,
        #a8e9e2
      );

    border:
      1px solid
      rgba(255, 255, 255, 0.65);

    font-size: 13px;
    font-weight: 800;

    box-shadow:
      0 8px 25px
      rgba(0, 0, 0, 0.12);
  }


  .profile-identity-copy {
    display: flex;
    flex-direction: column;

    min-width: 0;
  }


  .profile-eyebrow {
    margin-bottom: 3px;

    color: #74ddd3;

    font-size: 9px;
    font-weight: 800;

    letter-spacing: 0.15em;

    text-transform: uppercase;
  }


  .profile-identity-copy strong {
    overflow: hidden;

    color: white;

    font-size: 17px;
    font-weight: 700;

    line-height: 1.25;

    text-overflow: ellipsis;
    white-space: nowrap;
  }


  .profile-identity-copy small {
    margin-top: 3px;

    overflow: hidden;

    color:
      rgba(255, 255, 255, 0.58);

    font-size: 11px;

    text-overflow: ellipsis;
    white-space: nowrap;
  }


  .profile-close {
    width: 38px;
    height: 38px;

    display: grid;
    place-items: center;

    flex-shrink: 0;

    padding: 0;

    color:
      rgba(255, 255, 255, 0.76);

    background:
      rgba(255, 255, 255, 0.08);

    border:
      1px solid
      rgba(255, 255, 255, 0.12);

    border-radius: 12px;

    cursor: pointer;

    transition:
      background 160ms ease,
      color 160ms ease,
      transform 160ms ease;
  }


  .profile-close:hover {
    color: white;

    background:
      rgba(255, 255, 255, 0.14);

    transform: rotate(4deg);
  }


  .profile-close svg {
    width: 17px;
    height: 17px;

    fill: none;
    stroke: currentColor;

    stroke-width: 1.8;

    stroke-linecap: round;
  }


  .profile-panel-body {
    display: flex;
    flex: 1;

    min-height: 0;

    overflow: hidden;

    scrollbar-width: thin;
    scrollbar-color: #c9d4d8 transparent;
  }


  .profile-panel-body::-webkit-scrollbar {
    width: 6px;
  }


  .profile-panel-body::-webkit-scrollbar-thumb {
    background: #c9d4d8;

    border-radius: 999px;
  }


  @media (max-width: 560px) {

    .profile-dialog {
      width: calc(100% - 18px);
    }


    .profile-panel-header {
      padding: 18px;
    }

  }


  :host {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    z-index: 12;
    display: block;
    font-family: 'DM Sans', sans-serif;
  }

    .nav-shell {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;

      padding:
        20px
        28px;

      color: white;
      background: transparent;
      border-bottom: 0;
    }


    .nav-left {
      display: flex;
      align-items: center;
      gap: 28px;
      min-width: 0;
    }


    /* ====================================================== */
    /* MARCA */
    /* ====================================================== */

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 12px;

      color: white;
      text-decoration: none;

      flex-shrink: 0;
    }


    .brand-icon {
      width: 36px;
      height: 36px;

      display: grid;
      place-items: center;

      border-radius: 999px;

      background:
        rgba(
          17,
          155,
          227,
          0.18
        );

      border:
        1px solid
        rgba(
          128,
          220,
          255,
          0.4
        );

      backdrop-filter:
        blur(8px);
    }


    .brand-icon svg {
      width: 18px;
      height: 18px;

      fill: none;

      stroke:
        #70d5ff;

      stroke-width: 2;

      stroke-linecap:
        round;

      stroke-linejoin:
        round;
    }


    .brand-text {
      display: flex;
      flex-direction: column;

      line-height: 1;
    }


    .brand-text strong {
      font-size: 17px;
      font-weight: 800;

      letter-spacing:
        -0.4px;
    }


    .brand-text small {
      margin-top: 3px;

      font-size: 9px;
      font-weight: 600;

      letter-spacing:
        3px;

      color:
        rgba(
          255,
          255,
          255,
          0.82
        );
    }


    /* ====================================================== */
    /* LINKS */
    /* ====================================================== */

    .nav-links {
      display: flex;
      align-items: center;

      gap: 24px;

      flex-wrap: wrap;
    }


    .nav-links a {
      position: relative;

      color:
        rgba(
          255,
          255,
          255,
          0.82
        );

      text-decoration: none;

      font-size: 13px;
      font-weight: 600;

      padding:
        8px
        0;

      transition:
        color 160ms ease,
        opacity 160ms ease;
    }


    .nav-links a:hover {
      color: white;
    }


    /*
     * Ruta activa.
     * Muy sutil para conservar
     * el lenguaje visual del dashboard.
     */
    .nav-links a.active-link {
      color: white;
    }


    .nav-links a.active-link::after {
      content: '';

      position: absolute;

      left: 50%;
      bottom: 1px;

      width: 100%;
      height: 2px;

      transform:
        translateX(-50%);

      border-radius:
        999px;

      background:
        rgba(
          255,
          255,
          255,
          0.95
        );
    }


    /* ====================================================== */
    /* DERECHA */
    /* ====================================================== */

    .nav-right {
      display: flex;
      align-items: center;

      gap: 12px;

      flex-shrink: 0;
    }


    /* ====================================================== */
    /* NOTIFICACIONES */
    .notifications-anchor { position: relative; }
    .notification-badge { position: absolute; top: -5px; right: -7px; min-width: 20px; padding: 3px 5px; border-radius: 999px; background: #159fe1; color: white; font-size: 10px; line-height: 14px; font-weight: 800; border: 2px solid #1f2b3b; }
    .notifications-panel { position: absolute; top: calc(100% + 14px); right: 0; z-index: 100; width: min(390px, calc(100vw - 36px)); overflow: hidden; border: 1px solid #dce7ee; border-radius: 20px; background: white; color: #1f2b3b; box-shadow: 0 20px 60px rgba(15, 35, 53, .22); text-align: left; }
    .notifications-header { display: flex; align-items: center; justify-content: space-between; padding: 20px 20px 12px; }
    .notifications-eyebrow { color: #159fe1; font-size: 10px; font-weight: 800; letter-spacing: 2px; }
    .notifications-header h2 { margin: 4px 0 0; font-size: 21px; font-weight: 800; }
    .notifications-close { border: 0; background: #eef5f9; color: #526577; border-radius: 50%; width: 32px; height: 32px; font-size: 24px; cursor: pointer; }
    .notifications-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 0 20px 14px; border-bottom: 1px solid #edf2f6; font-size: 11px; color: #526577; }
    .notifications-toolbar button, .notification-read, .notifications-pagination button, .notifications-error button { border: 0; background: transparent; color: #087fb7; font-size: 11px; font-weight: 700; cursor: pointer; padding: 5px 0; }
    .notification-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 2px 10px; margin-top: 3px; }
    .notification-footer .notification-read-inline { display: inline-flex; align-items: center; justify-content: flex-end; min-height: 32px; margin: 0 0 0 auto; padding: 4px 0 4px 6px; line-height: 1.4; text-align: right; }
    .notification-read-inline:hover { color: #075c80; text-decoration: underline; }
    .notification-read-inline:focus-visible { outline: 2px solid #159fe1; outline-offset: 3px; border-radius: 3px; }
    .notifications-panel button:disabled { opacity: .45; cursor: default; }
    .notifications-panel button:focus-visible, .notification-btn:focus-visible { outline: 2px solid #159fe1; outline-offset: 3px; }
    .notifications-list { max-height: min(440px, 55vh); overflow-y: auto; overscroll-behavior: contain; }
    .notification-item { display: flex; gap: 10px; padding: 12px 16px; border-bottom: 1px solid #edf2f6; }
    .notification-unread { background: #f0f8fd; }
    .notification-icon { position: relative; flex: 0 0 32px; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin-top: 1px; border-radius: 10px; color: #087fab; background: #e7f6fd; }
    .notification-icon svg { display: block; width: 19px; height: 19px; }
    .notification-icon-like { color: #be4776; background: #fcecf3; }
    .notification-icon-reserva { color: #2866b2; background: #eaf1fc; }
    .notification-icon-moderacion { color: #99600e; background: #fff3d9; }
    .notification-status-dot { display: none; position: absolute; top: -2px; right: -2px; width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 0 2px white; }
    .notification-status-dot.is-unread { display: block; background: #159fe1; }
    .notification-copy { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .notification-copy h3 { margin: 0; font-size: 13px; line-height: 1.5; font-weight: 750; }
    .notification-copy p { margin: 3px 0 4px; color: #526577; font-size: 12px; line-height: 1.5; white-space: pre-wrap; }
    .notification-meta { display: flex; flex-wrap: wrap; gap: 2px 8px; color: #647889; font-size: 10px; }
    .notification-read { margin-top: 2px; }
    .notifications-state { padding: 32px 20px; text-align: center; color: #738695; font-size: 13px; }
    .notifications-state strong { display: block; color: #1f2b3b; font-size: 16px; }
    .notifications-state p { margin: 8px 0 0; }
    .notifications-error { padding: 12px 20px; color: #9b3b3b; background: #fff4f4; font-size: 12px; line-height: 1.6; }
    .notifications-error button { display: block; }
    .notifications-pagination { display: flex; justify-content: space-between; align-items: center; padding: 10px 20px; font-size: 11px; color: #526577; border-top: 1px solid #edf2f6; }
    @media (max-width: 520px) { .notifications-panel { position: fixed; top: 152px; left: 18px; right: 18px; width: auto; max-height: calc(100dvh - 170px); overflow-y: auto; } }

    /* ====================================================== */

    .notification-btn {
      position: relative;

      width: 42px;
      height: 42px;

      display: grid;
      place-items: center;

      border:
        1px solid
        rgba(
          255,
          255,
          255,
          0.28
        );

      border-radius:
        999px;

      background:
        rgba(
          31,
          43,
          59,
          0.24
        );

      backdrop-filter:
        blur(10px);

      -webkit-backdrop-filter:
        blur(10px);

      cursor: pointer;

      padding: 0;
    }


    .notification-btn svg {
      width: 18px;
      height: 18px;

      fill: none;

      stroke: white;

      stroke-width: 1.9;

      stroke-linecap:
        round;

      stroke-linejoin:
        round;

      opacity: 0.95;
    }





    /* ====================================================== */
    /* USUARIO */
    /* ====================================================== */

    .user-actions {
      display: flex;
      align-items: center;

      gap: 8px;
    }


    .user-chip {
      display: inline-flex;
      align-items: center;

      gap: 10px;

      min-height: 44px;

      padding:
        5px
        10px
        5px
        6px;

      color: white;

      text-decoration: none;

      border:
        1px solid
        rgba(
          255,
          255,
          255,
          0.18
        );

      border-radius:
        999px;

      background:
        rgba(
          31,
          43,
          59,
          0.42
        );

      backdrop-filter:
        blur(10px);

      -webkit-backdrop-filter:
        blur(10px);

      transition:
        background 160ms ease,
        border-color 160ms ease;
    }


    .user-chip:hover {
      background:
        rgba(
          31,
          43,
          59,
          0.58
        );

      border-color:
        rgba(
          255,
          255,
          255,
          0.28
        );
    }


    .avatar {
      width: 32px;
      height: 32px;

      display: grid;
      place-items: center;

      border-radius: 50%;

      background:
        #e7f8ff;

      color:
        #063148;

      font-size: 11px;
      font-weight: 800;
    }


    .user-copy {
      display: flex;
      align-items: baseline;

      gap: 4px;

      white-space: nowrap;
    }


    .user-copy small {
      color:
        rgba(
          255,
          255,
          255,
          0.74
        );

      font-size: 11px;
    }


    .user-copy strong {
      color: white;

      font-size: 12px;
      font-weight: 700;
    }


    .profile-arrow {
      width: 14px;
      height: 14px;

      fill: none;

      stroke: white;

      stroke-width: 2;

      stroke-linecap:
        round;

      stroke-linejoin:
        round;

      opacity: 0.75;
    }


    /* ====================================================== */
    /* LOGOUT */
    /* ====================================================== */

    .logout-btn {
      width: 38px;
      height: 38px;

      display: grid;
      place-items: center;

      padding: 0;

      border:
        1px solid
        rgba(
          255,
          255,
          255,
          0.16
        );

      border-radius:
        50%;

      color:
        rgba(
          255,
          255,
          255,
          0.82
        );

      background:
        rgba(
          31,
          43,
          59,
          0.3
        );

      cursor: pointer;

      transition:
        background 160ms ease,
        color 160ms ease;
    }


    .logout-btn:hover {
      color: white;

      background:
        rgba(
          180,
          40,
          40,
          0.38
        );
    }


    .logout-btn svg {
      width: 16px;
      height: 16px;

      fill: none;

      stroke:
        currentColor;

      stroke-width: 1.8;

      stroke-linecap:
        round;

      stroke-linejoin:
        round;
    }


    /* ====================================================== */
    /* INVITADO */
    /* ====================================================== */

    .guest-actions {
      display: flex;
      align-items: center;

      gap: 10px;
    }


    .ghost-link,
    .primary-link {
      text-decoration: none;

      font-size: 13px;
      font-weight: 700;

      border-radius:
        999px;

      padding:
        11px
        16px;
    }


    .ghost-link {
      color: white;

      border:
        1px solid
        rgba(
          255,
          255,
          255,
          0.3
        );

      background:
        rgba(
          31,
          43,
          59,
          0.24
        );
    }


    .primary-link {
      color: white;

      background:
        #159fe1;
    }


    /* ====================================================== */
    /* RESPONSIVE */
    /* ====================================================== */

    @media (
      max-width: 980px
    ) {

      .nav-shell {
        flex-direction:
          column;

        align-items:
          flex-start;

        padding:
          18px
          18px;
      }


      .nav-left {
        width: 100%;

        flex-direction:
          column;

        align-items:
          flex-start;

        gap: 16px;
      }


      .nav-links {
        gap: 14px;
      }


      .nav-right {
        width: 100%;

        justify-content:
          flex-end;
      }

    }

    /* Variante optativa: conserva el navbar transparente de los demás consumidores. */
    :host.nav-solido {
      position: sticky;
      top: 0;
      z-index: 40;
      background: var(--nav-fondo, #07354d);
      box-shadow: 0 2px 12px rgba(2, 20, 33, 0.16);
    }

    :host.nav-solido .nav-shell {
      background: transparent;
      min-height: var(--nav-altura-minima, auto);
      box-sizing: border-box;
      color: white;
      border-bottom: 1px solid rgba(255, 255, 255, 0.12);
    }

    :host.nav-solido .brand,
    :host.nav-solido .brand-text small,
    :host.nav-solido .nav-links a,
    :host.nav-solido .logout-btn {
      color: white;
    }

    :host.nav-solido .brand-icon svg { stroke: white; }

    @media (max-width: 980px) {
      :host.nav-solido .nav-shell { align-items: stretch; }
      :host.nav-solido .nav-links,
      :host.nav-solido .nav-right { flex-wrap: wrap; min-width: 0; }
      :host.nav-solido .nav-right { gap: 12px; }
    }

    @media (max-width: 520px) {
      :host.nav-solido .notifications-panel {
        top: calc(var(--experiencias-nav-height, 184px) + 8px);
        max-height: max(80px, calc(100dvh - var(--experiencias-nav-height, 184px) - 24px));
      }
    }
  `]
})
export class ReservasNav implements OnDestroy {
  readonly fotoPerfil = inject(FotoPerfilService);
  seleccionarFotoPerfil(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const archivo = campo.files?.[0];
    campo.value = '';
    if (archivo) this.fotoPerfil.previsualizar(archivo);
  }
  readonly variante = input<'transparente' | 'solido'>('transparente');
  readonly cabeceraExterna = input(false);
  private readonly viewportMovil = signal(typeof window !== 'undefined' && window.matchMedia('(width < 1024px)').matches);
  // Una sola presentación móvil para cualquier instancia autenticada del CLIENTE.
  // La plantilla y los controles originales se conservan desde 1024 px.
  readonly cabeceraExternaActiva = computed(() => this.viewportMovil() && this.auth.usuario()?.rol === 'CLIENTE');
  readonly posicionPanelExterno = signal(88);
  readonly menuClienteAbierto = signal(false);
  private readonly menuClienteBoton = viewChild<ElementRef<HTMLButtonElement>>('menuClienteBoton');
  private readonly enlacesPrincipal = viewChild<ElementRef<HTMLElement>>('enlacesPrincipal');
  private readonly injector = inject(Injector);
  private campanaExterna?: HTMLButtonElement;
  private readonly cerrarPanelNotificaciones = viewChild<ElementRef<HTMLButtonElement>>('cerrarPanelNotificaciones');
  private readonly notificacionesApi = inject(NotificacionesService);
  private readonly ahoraNotificaciones = signal(Date.now());
  private readonly formatoFechaExacta = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  private readonly formatoDiaNotificacion = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima', day: 'numeric', month: 'numeric', year: 'numeric'
  });
  private readonly mesesNotificacion = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sept.', 'oct.', 'nov.', 'dic.'];
  readonly notificacionesAbiertas = signal(false);
  readonly noLeidas = signal(0);
  readonly notificacionesLista = signal<Notificacion[]>([]);
  readonly cargandoNotificaciones = signal(false);
  readonly guardandoLectura = signal(false);
  readonly errorNotificaciones = signal('');
  readonly paginaNotificaciones = signal(0);
  readonly totalPaginasNotificaciones = signal(0);
  private readonly notificacionesZona = viewChild<ElementRef<HTMLElement>>('notificacionesZona');
  private readonly campanita = viewChild<ElementRef<HTMLButtonElement>>('campanita');
  private peticiones = new Subscription();
  private refresco?: Subscription;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const consulta = window.matchMedia('(width < 1024px)');
      const actualizar = () => {
        const cambio = this.viewportMovil() !== consulta.matches;
        this.viewportMovil.set(consulta.matches);
        if (cambio && this.auth.usuario()?.rol === 'CLIENTE') {
          this.cerrarMenuCliente();
          this.cerrarNotificaciones();
        }
      };
      actualizar();
      consulta.addEventListener('change', actualizar);
      destroyRef.onDestroy(() => consulta.removeEventListener('change', actualizar));
    });
    effect(() => {
      if (!this.cabeceraExternaActiva()) this.campanaExterna = undefined;
    });
    // Reloj solo de presentacion: no consulta ni modifica las notificaciones.
    effect(onCleanup => {
      if (!this.notificacionesAbiertas()) return;
      this.ahoraNotificaciones.set(Date.now());
      const reloj = interval(1_000).subscribe(() => this.ahoraNotificaciones.set(Date.now()));
      onCleanup(() => reloj.unsubscribe());
    });
    effect(onCleanup => {
      const usuario = this.auth.usuario();
      this.peticiones.unsubscribe();
      this.peticiones = new Subscription();
      this.notificacionesAbiertas.set(false);
      this.noLeidas.set(0);
      this.notificacionesLista.set([]);
      this.errorNotificaciones.set('');
      this.cargandoNotificaciones.set(false);
      this.guardandoLectura.set(false);
      this.paginaNotificaciones.set(0);
      this.totalPaginasNotificaciones.set(0);
      if (usuario?.rol === 'CLIENTE') {
        this.refresco = this.notificacionesApi.contarNoLeidas().subscribe({
          next: respuesta => this.noLeidas.set(respuesta.noLeidas),
          error: () => this.errorNotificaciones.set('No se pudo consultar el contador de notificaciones.')
        });
        this.peticiones.add(this.refresco);
        this.peticiones.add(merge(
          this.notificacionesApi.refrescosContador.pipe(filter(usuarioId => usuarioId === usuario.id)),
          interval(30_000)
        ).pipe(
          switchMap(() => this.notificacionesApi.contarNoLeidas().pipe(
            catchError(() => {
              this.errorNotificaciones.set('No se pudo consultar el contador de notificaciones.');
              return EMPTY;
            })
          ))
        ).subscribe(respuesta => this.noLeidas.set(respuesta.noLeidas)));

      }
      onCleanup(() => this.peticiones.unsubscribe());
    });
  }

  alternarNotificaciones(): void {
    if (this.auth.usuario()?.rol !== 'CLIENTE') return;
    if (this.notificacionesAbiertas()) this.cerrarNotificaciones();
    else {
      this.notificacionesAbiertas.set(true);
      this.refrescarNotificaciones();
    }
  }

  alternarMenuCliente(): void {
    if (this.auth.usuario()?.rol !== 'CLIENTE' || this.cabeceraExternaActiva()
        || !this.menuClienteBoton()?.nativeElement.getClientRects().length) return;
    if (this.menuClienteAbierto()) {
      this.cerrarMenuCliente(true);
      return;
    }
    this.cerrarNotificaciones();
    this.menuClienteAbierto.set(true);
    afterNextRender(() => {
      if (this.menuClienteAbierto() && this.menuClienteBoton()?.nativeElement.getClientRects().length) {
        this.enlacesPrincipal()?.nativeElement.querySelector<HTMLAnchorElement>('a')?.focus();
      }
    }, { injector: this.injector });
  }

  cerrarMenuCliente(devolverFoco = false): void {
    if (!this.menuClienteAbierto()) return;
    this.menuClienteAbierto.set(false);
    const boton = this.menuClienteBoton()?.nativeElement;
    if (devolverFoco && boton?.getClientRects().length) boton.focus();
  }

  alternarNotificacionesDesde(disparador: HTMLButtonElement): void {
    if (!this.cabeceraExternaActiva() || typeof window === 'undefined'
        || !window.matchMedia('(width < 1024px)').matches || this.guardandoLectura()) return;
    this.campanaExterna = disparador;
    this.posicionPanelExterno.set(disparador.getBoundingClientRect().bottom + 10);
    this.alternarNotificaciones();
    if (this.notificacionesAbiertas()) {
      afterNextRender(() => {
        if (this.cabeceraExternaActiva() && this.notificacionesAbiertas()) {
          this.cerrarPanelNotificaciones()?.nativeElement.focus();
        }
      }, { injector: this.injector });
    }
  }

  cerrarNotificaciones(devolverFoco = false): void {
    this.notificacionesAbiertas.set(false);
    if (devolverFoco && this.cabeceraExternaActiva() && this.campanaExterna?.isConnected) {
      this.campanaExterna.focus();
    }
  }

  tiempoNotificacion(creadaEn: string): string {
    // El backend entrega Instant con zona/offset. La duracion se calcula en UTC,
    // sin convertir fechas a medianoches locales ni depender de la zona del celular.
    const instante = Date.parse(creadaEn);
    if (!Number.isFinite(instante)) return 'Fecha no disponible';
    const transcurrido = this.ahoraNotificaciones() - instante;
    if (transcurrido >= 0 && transcurrido < 60_000) return 'Ahora mismo';
    if (transcurrido >= 60_000 && transcurrido < 3_600_000) {
      const minutos = Math.floor(transcurrido / 60_000);
      return `Hace ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;
    }
    if (transcurrido >= 3_600_000 && transcurrido < 86_400_000) {
      const horas = Math.floor(transcurrido / 3_600_000);
      return `Hace ${horas} ${horas === 1 ? 'hora' : 'horas'}`;
    }
    if (transcurrido >= 86_400_000 && transcurrido < 172_800_000) return 'Ayer';
    if (transcurrido >= 172_800_000 && transcurrido < 604_800_000) return `Hace ${Math.floor(transcurrido / 86_400_000)} días`;
    // Una fecha futura conserva su fecha real en lugar de inventar tiempo pasado.
    const partes = this.formatoDiaNotificacion.formatToParts(instante);
    const dia = partes.find(p => p.type === 'day')?.value;
    const mes = Number(partes.find(p => p.type === 'month')?.value);
    const anio = partes.find(p => p.type === 'year')?.value;
    return `${dia} ${this.mesesNotificacion[mes - 1]} ${anio}`;
  }

  fechaExactaNotificacion(creadaEn: string): string {
    const instante = Date.parse(creadaEn);
    return Number.isFinite(instante) ? `${this.formatoFechaExacta.format(instante)} (hora de Perú)` : 'Fecha no disponible';
  }

  @HostListener('document:click', ['$event'])
  cerrarFuera(event: MouseEvent): void {
    if (this.menuClienteAbierto() && event.target instanceof Node
        && !this.enlacesPrincipal()?.nativeElement.contains(event.target)
        && !this.menuClienteBoton()?.nativeElement.contains(event.target)) this.cerrarMenuCliente();
    if (this.notificacionesAbiertas() && event.target instanceof Node &&
        !(this.cabeceraExternaActiva() && this.campanaExterna?.contains(event.target)) &&
        !this.notificacionesZona()?.nativeElement.contains(event.target)) this.cerrarNotificaciones();
  }

  @HostListener('document:focusin', ['$event'])
  cerrarAlSalirDeNotificaciones(event: FocusEvent): void {
    if (this.menuClienteAbierto() && event.target instanceof Node
        && !this.enlacesPrincipal()?.nativeElement.contains(event.target)
        && !this.menuClienteBoton()?.nativeElement.contains(event.target)) this.cerrarMenuCliente();
    if (this.cabeceraExternaActiva() && this.notificacionesAbiertas() && event.target instanceof Node
        && !this.campanaExterna?.contains(event.target)
        && !this.notificacionesZona()?.nativeElement.contains(event.target)) this.cerrarNotificaciones();
  }

  @HostListener('document:keydown.escape')
  cerrarConEscape(): void {
    if (this.menuClienteAbierto() && this.menuClienteBoton()?.nativeElement.getClientRects().length) {
      this.cerrarMenuCliente(true);
      return;
    }
    if (!this.notificacionesAbiertas()) return;
    this.cerrarNotificaciones();
    if (this.cabeceraExternaActiva() && this.campanaExterna?.isConnected) this.campanaExterna.focus();
    else this.campanita()?.nativeElement.focus();
  }

  refrescarNotificaciones(pagina = 0): void {
    if (this.auth.usuario()?.rol !== 'CLIENTE' || this.guardandoLectura()) return;
    this.refresco?.unsubscribe();
    this.cargandoNotificaciones.set(true);
    this.errorNotificaciones.set('');
    this.refresco = forkJoin({
      listado: this.notificacionesApi.listar(pagina),
      contador: this.notificacionesApi.contarNoLeidas()
    }).subscribe({
      next: ({ listado, contador }) => {
        this.notificacionesLista.set(listado.notificaciones);
        this.paginaNotificaciones.set(listado.pagina);
        this.totalPaginasNotificaciones.set(listado.totalPaginas);
        this.noLeidas.set(contador.noLeidas);
        this.cargandoNotificaciones.set(false);
      },
      error: () => {
        this.cargandoNotificaciones.set(false);
        this.errorNotificaciones.set('No se pudieron cargar las notificaciones. Inténtalo nuevamente.');
      }
    });
    this.peticiones.add(this.refresco);
  }

  marcarNotificacion(aviso: Notificacion): void {
    if (aviso.leida || this.guardandoLectura() || this.cargandoNotificaciones() || this.auth.usuario()?.rol !== 'CLIENTE') return;
    this.guardandoLectura.set(true);
    this.errorNotificaciones.set('');
    this.peticiones.add(this.notificacionesApi.marcarLeida(aviso.id).pipe(
      timeout(15000),
      switchMap(actualizada => {
        this.notificacionesLista.update(lista => lista.map(item => item.id === actualizada.id ? actualizada : item));
        return this.notificacionesApi.contarNoLeidas().pipe(timeout(15000));
      })
    ).subscribe({
      next: contador => { this.noLeidas.set(contador.noLeidas); this.guardandoLectura.set(false); },
      error: () => {
        this.guardandoLectura.set(false);
        this.errorNotificaciones.set('No se pudo actualizar la lectura o el contador. Refresca las notificaciones.');
      }
    }));
  }

  private readonly reservasApi = inject(ReservasService);
  private readonly experienciasApi = inject(ExperienciasService);

  estiloNotificacion(tipo: string): 'like' | 'reserva' | 'moderacion' | 'general' {
    switch (tipo.split(':')[0]) {
      case 'EXPERIENCIA_ME_GUSTA': return 'like';
      case 'MODERACION_OCULTADO': return 'moderacion';
      case 'DENUNCIA_RESUELTA': return 'moderacion';
      case 'RESERVA_CREADA':
      case 'RESERVA_CONFIRMADA':
      case 'RESERVA_CANCELADA':
      case 'RESERVA_MODIFICADA':
      case 'SALIDA_REPROGRAMADA':
      case 'EMBARCACION_CAMBIADA':
      case 'SALIDA_CANCELADA':
      case 'SALIDA_COMPLETADA': return 'reserva';
      default: return 'general';
    }
  }

  pulsarTarjeta(event: Event, aviso: Notificacion): void {
    const origen = event.target;
    if (origen instanceof Element && origen.closest('button, a')) return;
    event.preventDefault();
    this.abrirNotificacion(aviso);
  }

  abrirNotificacion(aviso: Notificacion): void {
    if (this.guardandoLectura() || this.cargandoNotificaciones() || this.auth.usuario()?.rol !== 'CLIENTE') return;
    this.guardandoLectura.set(true);
    this.errorNotificaciones.set('');
    const lectura = aviso.leida ? of(aviso) : this.notificacionesApi.marcarLeida(aviso.id);
    this.peticiones.add(lectura.pipe(
      timeout(15000),
      switchMap(actualizada => {
        this.notificacionesLista.update(lista => lista.map(item => item.id === aviso.id ? actualizada : item));
        this.notificacionesApi.solicitarRefrescoContador(this.auth.usuario()!.id);
        // El aviso de sanción se lee aquí; el contenido oculto no es un destino público.
        if (aviso.tipo === 'RESERVA_CONFIRMADA' || aviso.tipo === 'MODERACION_OCULTADO'
          || aviso.tipo === 'DENUNCIA_RESUELTA') return of(null);
        if (aviso.publicacionId) return this.experienciasApi.detalle(aviso.publicacionId).pipe(
          switchMap(() => of({ ruta: ['/experiencias', aviso.publicacionId], calificar: false })));
        if (aviso.reservaId) return this.reservasApi.consultar(aviso.reservaId).pipe(
          switchMap(r => of({ ruta: ['/app/mis-reservas'], reservaId: r.id, calificar: false })));
        if (aviso.salidaId) return this.reservasApi.listar().pipe(switchMap(reservas => {
          const candidatas = reservas.filter(r => r.salidaId === aviso.salidaId);
          const reserva = candidatas.find(r => r.puedeCalificar) ?? candidatas.find(r => r.estado !== 'CANCELADA') ?? candidatas[0];
          return reserva ? of({ ruta: ['/app/mis-reservas'], reservaId: reserva.id, calificar: aviso.tipo === 'SALIDA_COMPLETADA' })
            : throwError(() => new Error('destino'));
        }));
        return throwError(() => new Error('destino'));
      }),
      timeout(15000),
      finalize(() => this.guardandoLectura.set(false))
    ).subscribe({
      next: destino => {
        if (!destino) return;
        void this.router.navigate(destino.ruta, { queryParams: { ...('reservaId' in destino ? { reservaId: destino.reservaId } : {}), ...(destino.calificar ? { calificar: '1' } : {}) } })
          .then(navego => {
            if (navego) this.cerrarNotificaciones();
            else this.errorNotificaciones.set('No se pudo abrir el destino. Inténtalo nuevamente.');
          }).catch(() => this.errorNotificaciones.set('No se pudo abrir el destino. Inténtalo nuevamente.'));
      },
      error: error => this.errorNotificaciones.set(error.status === 404 || error.message === 'destino'
        ? 'El destino de esta notificación ya no está disponible.'
        : 'No se pudo abrir la notificación. Inténtalo nuevamente.')
    }));
  }

  marcarTodasNotificaciones(): void {
    if (this.guardandoLectura() || this.cargandoNotificaciones() || this.noLeidas() === 0 || this.auth.usuario()?.rol !== 'CLIENTE') return;
    this.guardandoLectura.set(true);
    this.errorNotificaciones.set('');
    this.peticiones.add(this.notificacionesApi.marcarTodasLeidas().subscribe({
      next: () => {
        this.guardandoLectura.set(false);
        this.refrescarNotificaciones(this.paginaNotificaciones());
      },
      error: () => {
        this.guardandoLectura.set(false);
        this.errorNotificaciones.set('No se pudieron marcar las notificaciones como leídas. Inténtalo nuevamente.');
      }
    }));
  }

  ngOnDestroy(): void { this.peticiones.unsubscribe(); }

  readonly perfilAbierto = signal(false);
  private readonly panelPerfil = viewChild<ElementRef<HTMLDialogElement>>('panelPerfil');

  abrirPerfil(): void {
    if (this.auth.usuario()?.rol !== 'CLIENTE') return;
    this.perfilAbierto.set(true);
    this.panelPerfil()?.nativeElement.showModal();
  }

  alPulsarPanelPerfil(evento: MouseEvent): void {
    // No devolver false para clics internos: Angular cancelaria el submit nativo.
    if (evento.target === this.panelPerfil()?.nativeElement) this.cerrarPerfil();
  }

  cerrarPerfil(): void {
    this.fotoPerfil.cancelarPrevisualizacion();
    this.panelPerfil()?.nativeElement.close();
    this.perfilAbierto.set(false);
  }

  readonly auth =
    inject(AuthService);

  private readonly router =
    inject(Router);


  readonly enlaces =
    computed<NavLink[]>(() => {

      const usuario =
        this.auth.usuario();


      if (!usuario) {

        return [
          { label: 'Experiencias', route: '/experiencias' },
          {
            label: 'Inicio',
            route: '/'
          },
          {
            label: 'Tours',
            route: '/app/tours'
          },
          {
            label: 'Mis reservas',
            route: '/login'
          }
        ];
      }


      if (
        usuario.rol === 'CLIENTE'
      ) {

        return [
          { label: 'Experiencias', route: '/experiencias' },
          {
            label: 'Inicio',
            route: '/app/dashboard'
          },
          {
            label: 'Tours',
            route: '/app/tours'
          },
          {
            label: 'Mis reservas',
            route: '/app/mis-reservas'
          },
          {
            label: 'SeaTour Live',
            route: '/app/live'
          }
        ];
      }


      return [
        { label: 'Experiencias', route: '/experiencias' },
        {
          label: 'Inicio',
          route:
            inicioPorRol(
              usuario.rol
            )
        },
        {
          label: 'Salidas',
          route:
            `${inicioPorRol(
              usuario.rol
            )}/salidas`
        },
        {
          label: 'Reservas',
          route:
            reservasPorRol(
              usuario.rol
            )
        },
        {
          label: 'Embarcaciones',
          route:
            `${inicioPorRol(
              usuario.rol
            )}/embarcaciones`
        }
      ];

    });


  iniciales(
    nombre: string
  ): string {

    return nombre
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(
        parte =>
          parte[0]?.toUpperCase()
          ?? ''
      )
      .join('');
  }


  async salir(): Promise<void> {

    if (await this.auth.logout()) await this.router.navigateByUrl('/');
  }
}
