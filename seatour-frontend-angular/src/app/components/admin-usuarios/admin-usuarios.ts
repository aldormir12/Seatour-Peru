import { CommonModule, DOCUMENT } from '@angular/common';
import {
  Component,
  afterEveryRender,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild
} from '@angular/core';
import type { OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SalidasService, SalidaProgramada, EstadoSalida } from '../../services/salidas.service';

import type {
  CrearOperadorSolicitud,
  UsuarioAdministrable
} from '../../services/usuarios.service';
import { UsuariosService } from '../../services/usuarios.service';

import { AuthService } from '../../services/auth.service';
import type { RolUsuario } from '../../services/auth.service';

import { ToastService } from '../../services/toast.service';
import { ConfirmacionService } from '../../services/confirmacion.service';


interface FormularioOperador {
  nombre: string;
  apellido: string;
  correo: string;
  password: string;
}

// Campos que ya entrega UsuarioRespuesta. Alcance local: no cambia el servicio compartido.
interface UsuarioDirectorio extends UsuarioAdministrable {
  fechaCreacion?: string | null;
  ultimoLoginExitoso?: string | null;
  actividadSalidas?: { asignadas: number; completadas: number } | null;
  actividadModeracion?: { eventos: number; ultimaActividad: string | null } | null;
}


type FiltroEstadoUsuario =
  | 'TODOS'
  | 'ACTIVOS'
  | 'INACTIVOS';


@Component({
  selector: 'app-admin-usuarios',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './admin-usuarios.html',
  styleUrl: './admin-usuarios.css'
})
export class AdminUsuarios implements OnInit {

  private readonly usuariosService =
    inject(UsuariosService);

  private readonly toast =
    inject(ToastService);

  private readonly confirmacion =
    inject(ConfirmacionService);

  private readonly auth =
    inject(AuthService);
  private readonly salidasService = inject(SalidasService);
  private readonly destruir = inject(DestroyRef);
  readonly salidas = signal<SalidaProgramada[]>([]);
  readonly cargandoSalidas = signal(false);
  readonly errorSalidas = signal(false);
  readonly ultimasSalidas = computed(() => {
    const usuario = this.usuarioSeleccionado();
    if (usuario?.rol !== 'OPERADOR') return [];
    return this.salidas().filter(s => !s.esDemo && s.operadorId === usuario.id)
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.horaSalida.localeCompare(a.horaSalida) || b.id - a.id)
      .slice(0, 5);
  });
  private readonly formularioDialogo = viewChild<ElementRef<HTMLDialogElement>>('formularioDialogo');
  readonly cerrandoFormulario = signal(false);
  private animacionesFormulario: Animation[] = [];
  private cierreFormularioPendiente = false;
  private retornoFormulario: HTMLElement | null = null;
  private ultimoErrorEnfocado = '';
  private readonly camposVisitados = signal<ReadonlySet<keyof FormularioOperador>>(new Set());
  private readonly intentoGuardar = signal(false);


  readonly usuarios =
    signal<UsuarioDirectorio[]>([]);

  readonly usuariosAdministrativos = computed(() => this.usuarios()
    .filter(usuario => usuario.rol === 'ADMIN' || usuario.rol === 'OPERADOR'));
  readonly usuarioSeleccionadoId = signal<number | null>(null);
  readonly usuarioSeleccionado = computed(() => this.usuariosAdministrativos()
    .find(usuario => usuario.id === this.usuarioSeleccionadoId()) ?? null);
  readonly detalleAbierto = signal(false);
  readonly cerrandoDetalle = signal(false);
  readonly pestanaDetalle = signal<'INFORMACION' | 'SEGURIDAD' | 'ACTIVIDAD'>('INFORMACION');
  readonly pestanasDetalle = [
    { id: 'INFORMACION', nombre: 'Información' },
    { id: 'SEGURIDAD', nombre: 'Seguridad' },
    { id: 'ACTIVIDAD', nombre: 'Actividad' }
  ] as const;
  private readonly documento = inject(DOCUMENT);
  private readonly detalle = viewChild<ElementRef<HTMLDialogElement>>('detalleUsuario');
  private retornoDetalle: HTMLElement | null = null;
  private scrollAnterior: { overflow: string; paddingRight: string } | null = null;
  private animacionesDetalle: Animation[] = [];
  private cierrePendiente: Promise<boolean> | null = null;
  private destruido = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.animacionesDetalle.forEach(animacion => animacion.cancel());
      this.animacionesFormulario.forEach(animacion => animacion.cancel());
      this.formularioDialogo()?.nativeElement.close();
      this.detalle()?.nativeElement.close();
      this.restaurarScrollDetalle();
    });
    afterEveryRender(() => {
      const dialogo = this.formularioDialogo()?.nativeElement;
      if (!dialogo || !this.modalAbierto()) return;
      if (!dialogo.open) {
        this.camposVisitados.set(new Set());
        this.intentoGuardar.set(false);
        this.ultimoErrorEnfocado = '';
        this.retornoFormulario = this.documento.activeElement as HTMLElement | null;
        const cuerpo = this.documento.body;
        const ventana = this.documento.defaultView;
        this.scrollAnterior = { overflow: cuerpo.style.overflow, paddingRight: cuerpo.style.paddingRight };
        const compensacion = Math.max(0, (ventana?.innerWidth ?? 0) - this.documento.documentElement.clientWidth);
        if (compensacion) cuerpo.style.paddingRight = `${parseFloat(ventana!.getComputedStyle(cuerpo).paddingRight) + compensacion}px`;
        cuerpo.style.overflow = 'hidden';
        dialogo.showModal();
        dialogo.querySelector<HTMLInputElement>('input:not([disabled])')?.focus({ preventScroll: true });
        const contenido = dialogo.querySelector<HTMLElement>('.operador-form-cuerpo');
        if (contenido) contenido.scrollTop = 0;
        void this.animarFormulario(true);
      }
      const error = this.errorFormulario();
      if (error && error !== this.ultimoErrorEnfocado && !this.cerrandoFormulario()) {
        this.ultimoErrorEnfocado = error;
        (dialogo.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?? dialogo.querySelector<HTMLElement>('#operador-form-error'))?.focus();
      }
      if (!error) this.ultimoErrorEnfocado = '';
    });
  }

  seleccionarUsuario(usuario: UsuarioDirectorio, evento?: Event): void {
    if (this.modalAbierto() || this.confirmacion.solicitud()) return;
    if (this.usuarioSeleccionadoId() !== usuario.id) this.pestanaDetalle.set('INFORMACION');
    this.usuarioSeleccionadoId.set(usuario.id);
    const dialogo = this.detalle()?.nativeElement;
    if (!dialogo || dialogo.open) return;
    this.retornoDetalle = evento?.currentTarget instanceof HTMLElement
      ? evento.currentTarget : this.documento.activeElement as HTMLElement | null;
    const cuerpo = this.documento.body;
    const ventana = this.documento.defaultView;
    this.scrollAnterior = { overflow: cuerpo.style.overflow, paddingRight: cuerpo.style.paddingRight };
    const compensacion = Math.max(0, (ventana?.innerWidth ?? 0) - this.documento.documentElement.clientWidth);
    if (compensacion) cuerpo.style.paddingRight = `${parseFloat(ventana!.getComputedStyle(cuerpo).paddingRight) + compensacion}px`;
    cuerpo.style.overflow = 'hidden';
    dialogo.showModal();
    this.detalleAbierto.set(true);
    const contenido = dialogo.querySelector<HTMLElement>('.usuario-offcanvas-cuerpo');
    if (contenido) contenido.scrollTop = 0;
    void this.animarDetalle(true);
  }

  cerrarDetalle(devolverFoco = true): Promise<boolean> {
    if (this.cierrePendiente) return this.cierrePendiente;
    if (!this.detalle()?.nativeElement.open) return Promise.resolve(!this.destruido);
    this.cerrandoDetalle.set(true);
    this.cierrePendiente = this.animarDetalle(false).then(() => {
      if (this.destruido) return false;
      this.detalle()?.nativeElement.close();
      this.animacionesDetalle.forEach(animacion => animacion.cancel());
      this.animacionesDetalle = [];
      this.restaurarScrollDetalle();
      const retorno = this.retornoDetalle;
      this.retornoDetalle = null;
      this.detalleAbierto.set(false);
      this.cerrandoDetalle.set(false);
      this.cierrePendiente = null;
      if (devolverFoco && retorno?.isConnected && retorno.getClientRects().length) retorno.focus({ preventScroll: true });
      return true;
    });
    return this.cierrePendiente;
  }

  cerrarDesdeOverlay(evento: MouseEvent): void {
    if (evento.target === this.detalle()?.nativeElement
        || (evento.target as Element).classList.contains('usuario-offcanvas-overlay')) void this.cerrarDetalle();
  }

  private async animarDetalle(entrada: boolean): Promise<void> {
    const ventana = this.documento.defaultView;
    const panel = this.detalle()?.nativeElement.querySelector<HTMLElement>('.usuario-offcanvas-panel');
    const overlay = this.detalle()?.nativeElement.querySelector<HTMLElement>('.usuario-offcanvas-overlay');
    const transformacion = panel && ventana ? ventana.getComputedStyle(panel).transform : 'none';
    const opacidad = overlay && ventana ? ventana.getComputedStyle(overlay).opacity : '1';
    this.animacionesDetalle.forEach(animacion => animacion.cancel());
    this.animacionesDetalle = [];
    if (!panel || !overlay || !panel.animate || ventana?.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const opciones: KeyframeAnimationOptions = { duration: 250, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' };
    this.animacionesDetalle = [
      panel.animate([{ transform: entrada ? 'translateX(100%)' : transformacion }, { transform: entrada ? 'translateX(0)' : 'translateX(100%)' }], opciones),
      overlay.animate([{ opacity: entrada ? 0 : opacidad }, { opacity: entrada ? 1 : 0 }], opciones)
    ];
    await Promise.allSettled(this.animacionesDetalle.map(animacion => animacion.finished));
  }

  private restaurarScrollDetalle(): void {
    if (!this.scrollAnterior) return;
    Object.assign(this.documento.body.style, this.scrollAnterior);
    this.scrollAnterior = null;
  }

  async accionDetalle(accion: 'EDITAR' | 'PASSWORD' | 'ESTADO'): Promise<void> {
    if (this.cerrandoDetalle()) return;
    const usuario = this.usuarioSeleccionado();
    if (!usuario || !(await this.cerrarDetalle(false))) return;
    if (accion === 'EDITAR') this.abrirEditar(usuario);
    else if (accion === 'PASSWORD') this.abrirPassword(usuario);
    else void this.cambiarEstado(usuario);
  }

  navegarPestanasDetalle(evento: KeyboardEvent): void {
    const actual = this.pestanasDetalle.findIndex(p => p.id === this.pestanaDetalle());
    const indice = evento.key === 'Home' ? 0 : evento.key === 'End' ? this.pestanasDetalle.length - 1
      : evento.key === 'ArrowRight' ? (actual + 1) % this.pestanasDetalle.length
      : evento.key === 'ArrowLeft' ? (actual + this.pestanasDetalle.length - 1) % this.pestanasDetalle.length : -1;
    if (indice < 0) return;
    evento.preventDefault();
    const pestana = this.pestanasDetalle[indice];
    this.pestanaDetalle.set(pestana.id);
    this.documento.getElementById('usuario-tab-' + pestana.id)?.focus({ preventScroll: true });
  }

  fechaAdministrativa(fecha: string | null | undefined): string {
    if (!fecha) return 'Sin registro disponible';
    const instante = new Date(fecha);
    if (!Number.isFinite(instante.getTime())) return 'Sin registro disponible';
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short'
    }).format(instante);
  }

  readonly cargando =
    signal(false);

  readonly guardando =
    signal(false);

  readonly cambiandoEstadoId =
    signal<number | null>(null);


  readonly modalAbierto =
    signal(false);

  readonly modoModal = signal<'CREAR' | 'EDITAR' | 'PASSWORD'>('CREAR');
  readonly operadorSeleccionado = signal<UsuarioAdministrable | null>(null);

  readonly errorFormulario =
    signal('');


  readonly busqueda =
    signal('');

  readonly filtroRol =
    signal<'TODOS' | RolUsuario>('TODOS');

  readonly filtroEstado =
    signal<FiltroEstadoUsuario>('TODOS');


  formulario: FormularioOperador =
    this.formularioVacio();


  readonly total = computed(
    () => this.usuariosAdministrativos().length
  );


  readonly operadores = computed(
    () =>
      this.usuariosAdministrativos().filter(
        usuario =>
          usuario.rol === 'OPERADOR'
      ).length
  );


  readonly administradores = computed(
    () =>
      this.usuariosAdministrativos().filter(
        usuario =>
          usuario.rol === 'ADMIN'
      ).length
  );


  readonly activos = computed(
    () =>
      this.usuariosAdministrativos().filter(
        usuario => usuario.activo
      ).length
  );


  readonly usuariosFiltrados = computed(() => {

    const texto =
      this.normalizar(this.busqueda());

    const rol =
      this.filtroRol();

    const estado =
      this.filtroEstado();


    return this.usuariosAdministrativos()
      .filter(usuario => {

        const nombreCompleto =
          this.normalizar(
            `${usuario.nombre} ${usuario.apellido}`
          );

        const correo =
          this.normalizar(usuario.correo);


        const coincideTexto =
          !texto ||
          nombreCompleto.includes(texto) ||
          correo.includes(texto);


        const coincideRol =
          rol === 'TODOS' ||
          usuario.rol === rol;


        const coincideEstado =
          estado === 'TODOS' ||
          (
            estado === 'ACTIVOS' &&
            usuario.activo
          ) ||
          (
            estado === 'INACTIVOS' &&
            !usuario.activo
          );


        return (
          coincideTexto &&
          coincideRol &&
          coincideEstado
        );
      })
      .sort((a, b) => {

        const nombreA =
          `${a.nombre} ${a.apellido}`;

        const nombreB =
          `${b.nombre} ${b.apellido}`;

        return nombreA.localeCompare(
          nombreB,
          'es'
        );
      });
  });


  ngOnInit(): void {
    this.cargarUsuarios();
    this.cargandoSalidas.set(true);
    this.salidasService.listar().pipe(takeUntilDestroyed(this.destruir)).subscribe({
      next: salidas => { this.salidas.set(salidas); this.cargandoSalidas.set(false); },
      error: () => { this.errorSalidas.set(true); this.cargandoSalidas.set(false); }
    });
  }


  cargarUsuarios(): void {

    this.cargando.set(true);

    this.usuariosService
      .listar()
      .subscribe({

        next: usuarios => {

          this.usuarios.set(usuarios);

          this.cargando.set(false);
        },

        error: error => {

          this.cargando.set(false);

          this.toast.error(
            this.obtenerMensajeError(
              error,
              'No se pudieron cargar los usuarios.'
            )
          );
        }
      });
  }


  abrirCrear(): void {
    this.modoModal.set('CREAR');
    this.operadorSeleccionado.set(null);

    this.formulario =
      this.formularioVacio();

    this.errorFormulario.set('');

    this.modalAbierto.set(true);
  }


  cerrarModal(): void {

    if (this.guardando()) {
      return;
    }
    if (this.cierreFormularioPendiente || !this.modalAbierto()) return;
    this.cierreFormularioPendiente = true;
    this.cerrandoFormulario.set(true);
    void this.animarFormulario(false).then(() => {
      if (this.destruido) return;
      this.formularioDialogo()?.nativeElement.close();
      this.animacionesFormulario.forEach(animacion => animacion.cancel());
      this.animacionesFormulario = [];
      this.restaurarScrollDetalle();
      this.modalAbierto.set(false);
      this.formulario = this.formularioVacio();
      this.operadorSeleccionado.set(null);
      this.errorFormulario.set('');
      this.cerrandoFormulario.set(false);
      this.cierreFormularioPendiente = false;
      const destino = this.retornoFormulario?.isConnected && this.retornoFormulario.getClientRects().length
        ? this.retornoFormulario : this.documento.getElementById('usuarios-busqueda');
      destino?.focus({ preventScroll: true });
      this.retornoFormulario = null;
    });
  }

  cerrarFormularioExterior(evento: MouseEvent): void {
    if (evento.target === this.formularioDialogo()?.nativeElement
        || (evento.target as Element).classList.contains('operador-form-overlay')) this.cerrarModal();
  }

  private async animarFormulario(entrada: boolean): Promise<void> {
    const ventana = this.documento.defaultView;
    const panel = this.formularioDialogo()?.nativeElement.querySelector<HTMLElement>('.operador-form-panel');
    const overlay = this.formularioDialogo()?.nativeElement.querySelector<HTMLElement>('.operador-form-overlay');
    const transformacion = panel && ventana ? ventana.getComputedStyle(panel).transform : 'none';
    const opacidad = panel && ventana ? ventana.getComputedStyle(panel).opacity : '1';
    const opacidadOverlay = overlay && ventana ? ventana.getComputedStyle(overlay).opacity : '1';
    this.animacionesFormulario.forEach(animacion => animacion.cancel());
    this.animacionesFormulario = [];
    if (!panel || !overlay || !panel.animate || ventana?.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const opciones: KeyframeAnimationOptions = { duration: 250, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' };
    this.animacionesFormulario = [
      panel.animate([{ opacity: entrada ? 0 : opacidad, transform: entrada ? 'translateY(10px) scale(.98)' : transformacion },
        { opacity: entrada ? 1 : 0, transform: entrada ? 'none' : 'translateY(10px) scale(.98)' }], opciones),
      overlay.animate([{ opacity: entrada ? 0 : opacidadOverlay }, { opacity: entrada ? 1 : 0 }], opciones)
    ];
    await Promise.allSettled(this.animacionesFormulario.map(animacion => animacion.finished));
  }

  marcarCampo(campo: keyof FormularioOperador): void {
    this.camposVisitados.update(campos => new Set([...campos, campo]));
  }

  errorCampo(campo: keyof FormularioOperador): string | null {
    if (!this.intentoGuardar() && !this.camposVisitados().has(campo)) return null;
    const valor = this.formulario[campo];
    if (campo === 'nombre' && !valor.trim()) return 'Ingresa el nombre del operador.';
    if (campo === 'apellido' && !valor.trim()) return 'Ingresa el apellido del operador.';
    if (campo === 'correo') {
      if (!valor.trim()) return 'Ingresa el correo electrónico.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim())) return 'Ingresa un correo electrónico válido.';
    }
    if (campo === 'password' && this.modoModal() !== 'EDITAR') {
      if (this.modoModal() === 'PASSWORD' && (!valor.trim() || valor.length > 1024)) return 'Ingresa una contraseña de hasta 1024 caracteres.';
      if (this.modoModal() === 'CREAR' && !valor.trim()) return 'Ingresa una contraseña.';
    }
    return null;
  }

  fechaSalida(fecha: string): string {
    return new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
      .format(new Date(`${fecha}T00:00:00Z`));
  }

  estadoSalida(estado: EstadoSalida): string {
    return ({ PROGRAMADA: 'Programada', EN_CURSO: 'En curso', COMPLETADA: 'Completada', CANCELADA: 'Cancelada', NO_REALIZADA: 'No realizada' })[estado];
  }


  guardar(): void {

    if (this.guardando()) {
      return;
    }

    this.errorFormulario.set('');
    this.intentoGuardar.set(true);

    if (this.modoModal() === 'PASSWORD') {
      this.guardarPassword();
      return;
    }


    const error =
      this.validarFormulario();

    if (error) {

      this.errorFormulario.set(error);

      return;
    }


    const datos: CrearOperadorSolicitud = {

      nombre:
        this.formulario.nombre.trim(),

      apellido:
        this.formulario.apellido.trim(),

      correo:
        this.formulario.correo
          .trim()
          .toLowerCase(),

      password:
        this.formulario.password
    };


    this.guardando.set(true);


    const seleccionado = this.operadorSeleccionado();
    const editando = this.modoModal() === 'EDITAR' && seleccionado !== null;
    const solicitud = editando
      ? this.usuariosService.editarOperador(seleccionado.id, {
          nombre: datos.nombre, apellido: datos.apellido, correo: datos.correo
        })
      : this.usuariosService.crearOperador(datos);

    solicitud
      .subscribe({

        next: creado => {

          this.usuarios.update(
            lista => editando ? lista.map(item => item.id === creado.id ? creado : item) : [
              ...lista,
              creado
            ]
          );

          this.guardando.set(false);

          this.cerrarModal();

          this.toast.success(
            editando ? 'Operador actualizado correctamente.' : 'Operador creado correctamente.'
          );
        },

        error: error => {

          this.guardando.set(false);


          if (error?.status === 409) {

            this.errorFormulario.set(
              'Ya existe un usuario registrado con ese correo.'
            );

            return;
          }


          this.errorFormulario.set(
            this.obtenerMensajeError(
              error,
              editando ? 'No se pudo editar el operador.' : 'No se pudo crear el operador.'
            )
          );
        }
      });
  }


  abrirEditar(usuario: UsuarioAdministrable): void {
    this.abrirAccionOperador(usuario, 'EDITAR');
  }

  abrirPassword(usuario: UsuarioAdministrable): void {
    this.abrirAccionOperador(usuario, 'PASSWORD');
  }

  private abrirAccionOperador(usuario: UsuarioAdministrable, modo: 'EDITAR' | 'PASSWORD'): void {
    if (usuario.rol !== 'OPERADOR' || this.guardando()) return;
    this.operadorSeleccionado.set(usuario);
    this.modoModal.set(modo);
    this.formulario = modo === 'EDITAR'
      ? { nombre: usuario.nombre, apellido: usuario.apellido, correo: usuario.correo, password: '' }
      : this.formularioVacio();
    this.errorFormulario.set('');
    this.modalAbierto.set(true);
  }

  private guardarPassword(): void {
    const usuario = this.operadorSeleccionado();
    if (!usuario) return;
    if (!this.formulario.password.trim() || this.formulario.password.length > 1024) {
      this.errorFormulario.set('Ingresa una contraseña de hasta 1024 caracteres.');
      return;
    }
    this.guardando.set(true);
    this.usuariosService.restablecerPasswordOperador(usuario.id, this.formulario.password).subscribe({
      next: () => {
        this.guardando.set(false);
        this.cerrarModal();
        this.toast.success('Contraseña restablecida correctamente.');
      },
      error: error => {
        this.guardando.set(false);
        this.errorFormulario.set(this.obtenerMensajeError(error, 'No se pudo restablecer la contraseña.'));
      }
    });
  }

  async cambiarEstado(
    usuario: UsuarioAdministrable
  ): Promise<void> {

    if (
      this.cambiandoEstadoId() !== null
    ) {
      return;
    }


    const nuevoEstado =
      !usuario.activo;


    if (
      !nuevoEstado &&
      this.esUsuarioActual(usuario)
    ) {

      this.toast.warning(
        'No puedes desactivar tu propia cuenta.'
      );

      return;
    }


    const accion =
      nuevoEstado
        ? 'activar'
        : 'desactivar';


    const aceptado =
      await this.confirmacion.confirmar({

        titulo:
          nuevoEstado
            ? 'Activar usuario'
            : 'Desactivar usuario',

        mensaje:
          `¿Deseas ${accion} a ` +
          `"${usuario.nombre} ${usuario.apellido}"?`,

        variante:
          nuevoEstado
            ? 'warning'
            : 'danger',

        textoConfirmar:
          nuevoEstado
            ? 'Activar'
            : 'Desactivar'
      });


    if (!aceptado) {
      return;
    }


    this.cambiandoEstadoId.set(
      usuario.id
    );


    this.usuariosService
      .cambiarEstado(
        usuario.id,
        nuevoEstado
      )
      .subscribe({

        next: actualizado => {

          this.usuarios.update(
            lista =>
              lista.map(item =>
                item.id === actualizado.id
                  ? actualizado
                  : item
              )
          );

          this.cambiandoEstadoId.set(null);

          this.toast.success(
            nuevoEstado
              ? 'Usuario activado correctamente.'
              : 'Usuario desactivado correctamente.'
          );
        },

        error: error => {

          this.cambiandoEstadoId.set(null);


          if (error?.status === 403) {

            this.toast.error(
              'No puedes desactivar tu propia cuenta de administrador.'
            );

            return;
          }


          this.toast.error(
            this.obtenerMensajeError(
              error,
              'No se pudo cambiar el estado del usuario.'
            )
          );
        }
      });
  }


  esUsuarioActual(
    usuario: UsuarioAdministrable
  ): boolean {

    return (
      this.auth.usuario()?.id ===
      usuario.id
    );
  }


  estaCambiandoEstado(
    usuario: UsuarioAdministrable
  ): boolean {

    return (
      this.cambiandoEstadoId() ===
      usuario.id
    );
  }


  etiquetaRol(
    rol: RolUsuario
  ): string {

    switch (rol) {

      case 'ADMIN':
        return 'Administrador';

      case 'OPERADOR':
        return 'Operador';

      case 'CLIENTE':
        return 'Cliente';
    }
  }


  iniciales(
    usuario: UsuarioAdministrable
  ): string {

    const nombre =
      usuario.nombre
        ?.trim()
        .charAt(0) ?? '';

    const apellido =
      usuario.apellido
        ?.trim()
        .charAt(0) ?? '';

    return (
      `${nombre}${apellido}`
        .toUpperCase() || '?'
    );
  }


  cambiarBusqueda(
    valor: string
  ): void {

    this.busqueda.set(valor);
  }


  cambiarFiltroRol(
    valor: string
  ): void {

    this.filtroRol.set(
      valor as
        | 'TODOS'
        | RolUsuario
    );
  }


  cambiarFiltroEstado(
    valor: string
  ): void {

    this.filtroEstado.set(
      valor as FiltroEstadoUsuario
    );
  }


  limpiarFiltros(): void {

    this.busqueda.set('');

    this.filtroRol.set('TODOS');

    this.filtroEstado.set('TODOS');
  }


  private validarFormulario():
    string | null {

    const nombre =
      this.formulario.nombre.trim();

    const apellido =
      this.formulario.apellido.trim();

    const correo =
      this.formulario.correo.trim();

    const password =
      this.formulario.password;


    if (!nombre) {
      return 'Ingresa el nombre del operador.';
    }


    if (!apellido) {
      return 'Ingresa el apellido del operador.';
    }


    if (!correo) {
      return 'Ingresa el correo electrónico.';
    }


    const correoValido =
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!correoValido.test(correo)) {

      return 'Ingresa un correo electrónico válido.';
    }


    if (this.modoModal() === 'CREAR' && !password.trim()) {

      return 'Ingresa una contraseña.';
    }


    return null;
  }


  private formularioVacio():
    FormularioOperador {

    return {
      nombre: '',
      apellido: '',
      correo: '',
      password: ''
    };
  }


  private normalizar(
    valor:
      | string
      | null
      | undefined
  ): string {

    return (
      valor ?? ''
    )
      .trim()
      .toLocaleLowerCase('es');
  }


  private obtenerMensajeError(
    error: any,
    respaldo: string
  ): string {

    const respuesta =
      error?.error;


    if (
      typeof respuesta === 'string' &&
      respuesta.trim()
    ) {

      return respuesta;
    }


    if (respuesta?.mensaje) {
      return respuesta.mensaje;
    }


    if (respuesta?.detail) {
      return respuesta.detail;
    }


    if (respuesta?.message) {
      return respuesta.message;
    }


    if (respuesta?.error) {
      return respuesta.error;
    }


    return respaldo;
  }
}
