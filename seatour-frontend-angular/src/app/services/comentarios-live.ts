import { computed, signal } from '@angular/core';
import type { DataPacket_Kind, Participant, RemoteParticipant, Room, RoomEvent } from 'livekit-client';

export interface AutorComentarioLive {
  readonly usuarioId: number;
  readonly nombrePublico: string;
  readonly rol: 'CLIENTE' | 'OPERADOR';
  readonly identidadConexion: string;
}

export interface ComentarioLive {
  readonly id: string;
  readonly texto: string;
  readonly autor: AutorComentarioLive;
  /** Hora de recepción local, no una fecha acreditada por un servidor de chat. */
  readonly recibidoEn: string;
  readonly propio: boolean;
}

/** Comentarios efímeros sobre una sala existente; no captura ni modifica pistas. */
export class ComentariosLive {
  readonly tema = 'seatour.live.comentarios.v1';
  readonly longitudMaxima = 500;
  readonly limiteHistorial = 100;
  private readonly limiteIds = 500;
  private readonly limiteBytes = 4096;
  private readonly historial = signal<readonly ComentarioLive[]>([]);
  readonly mensajes = this.historial.asReadonly();
  private readonly conexion = signal<'SIN_CONEXION' | 'CONECTADA' | 'RECONECTANDO'>('SIN_CONEXION');
  readonly estado = this.conexion.asReadonly();
  private readonly permiso = signal(false);
  private readonly ocupado = signal(false);
  private readonly moderador = signal(false);
  readonly esOperadorAsignado = this.moderador.asReadonly();
  readonly puedeEliminar = computed(() => this.esOperadorAsignado() && this.puedeEnviar());
  readonly enviando = this.ocupado.asReadonly();
  private readonly fallo = signal('');
  readonly error = this.fallo.asReadonly();
  readonly puedeEnviar = computed(() => this.estado() === 'CONECTADA' && this.permiso() && !this.enviando());
  private room?: Room;
  private sesion = 0;
  private readonly generacion = signal(0);
  readonly sesionActual = this.generacion.asReadonly();
  private readonly vistos = new Set<string>();
  // Solo claves, durante esta sesión: no se expulsan al rotar el historial visible.
  private readonly eliminados = new Set<string>();
  private operadorId: number | null = null;
  private quitarListeners?: () => void;

  vincular(room: Room, eventos: typeof RoomEvent, tipos: typeof DataPacket_Kind, operadorId: number | null): void {
    this.desvincular();
    this.room = room;
    this.operadorId = operadorId;
    const sesion = this.sesion;
    const vigente = () => this.room === room && this.sesion === sesion;
    const actualizar = () => {
      if (!vigente()) return;
      if (room.state === 'disconnected') {
        this.desvincular();
        return;
      }
      this.conexion.set(room.state === 'connected' ? 'CONECTADA'
        : room.state === 'reconnecting' || room.state === 'signalReconnecting' ? 'RECONECTANDO' : 'SIN_CONEXION');
      this.permiso.set(room.localParticipant.permissions?.canPublishData === true
        && this.autor(room.localParticipant) !== null);
      this.moderador.set(this.operadorAutorizado(room.localParticipant));
    };
    const recibir = (payload: Uint8Array, participante?: RemoteParticipant, tipo?: DataPacket_Kind, tema?: string) => {
      if (!vigente() || tema !== this.tema || tipo !== tipos.RELIABLE
        || !participante || payload.byteLength > this.limiteBytes) return;
      // El remitente proviene del SDK, no del JSON enviado por otro usuario.
      const autor = this.autor(participante);
      if (!autor) return;
      try {
        const dato: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payload));
        if (typeof dato !== 'object' || dato === null) return;
        const { version, id, texto, accion, objetivoId, objetivoConexion, objetivos } = dato as Record<string, unknown>;
        if (version !== 1 || typeof id !== 'string'
          || !this.uuidValido(id)) return;
        if (accion === 'solicitar_eliminaciones') {
          if (this.operadorAutorizado(room.localParticipant)) void this.compartirEliminados(room, participante.identity);
          return;
        }
        if (accion === 'sincronizar_eliminaciones') {
          if (!this.operadorAutorizado(participante) || !Array.isArray(objetivos) || objetivos.length > 8) return;
          const validados: { comentarioId: string; conexion: string }[] = [];
          for (const objetivo of objetivos) {
            if (typeof objetivo !== 'object' || objetivo === null) return;
            const { comentarioId, conexion } = objetivo as Record<string, unknown>;
            if (typeof comentarioId !== 'string' || !this.uuidValido(comentarioId)
              || typeof conexion !== 'string' || !conexion || conexion.length > 256) return;
            validados.push({ comentarioId, conexion });
          }
          for (const objetivo of validados) this.aplicarEliminacion(objetivo.comentarioId.toLowerCase(), objetivo.conexion);
          return;
        }
        if (accion === 'eliminar') {
          if (!this.operadorAutorizado(participante) || typeof objetivoId !== 'string'
            || !this.uuidValido(objetivoId) || typeof objetivoConexion !== 'string'
            || !objetivoConexion || objetivoConexion.length > 256) return;
          this.aplicarEliminacion(objetivoId.toLowerCase(), objetivoConexion);
          return;
        }
        if ((accion !== undefined && accion !== 'comentario') || typeof texto !== 'string') return;
        const limpio = texto.trim();
        if (!limpio || Array.from(limpio).length > this.longitudMaxima) return;
        this.registrar(id.toLowerCase(), limpio, autor, participante.identity === room.localParticipant.identity);
      } catch { /* Otros formatos o metadatos inválidos no se presentan como comentarios. */ }
    };
    room.on(eventos.DataReceived, recibir);
    room.on(eventos.ConnectionStateChanged, actualizar);
    room.on(eventos.Reconnected, actualizar);
    room.on(eventos.ParticipantMetadataChanged, actualizar);
    room.on(eventos.ParticipantPermissionsChanged, actualizar);
    const reconciliar = () => {
      if (!vigente() || room.state !== 'connected') return;
      if (this.operadorAutorizado(room.localParticipant)) {
        void this.compartirEliminados(room);
      } else if (this.autor(room.localParticipant) && room.localParticipant.permissions?.canPublishData === true) {
        // Solo claves de eliminación, nunca historial de comentarios ni almacenamiento externo.
        void this.solicitarEliminados(room);
      }
    };
    room.on(eventos.Reconnected, reconciliar);
    this.quitarListeners = () => {
      room.off(eventos.DataReceived, recibir);
      room.off(eventos.ConnectionStateChanged, actualizar);
      room.off(eventos.Reconnected, actualizar);
      room.off(eventos.ParticipantMetadataChanged, actualizar);
      room.off(eventos.ParticipantPermissionsChanged, actualizar);
      room.off(eventos.Reconnected, reconciliar);
    };
    actualizar();
    reconciliar();
  }

  async enviar(texto: string): Promise<boolean> {
    if (this.enviando()) return false;
    this.fallo.set('');
    const room = this.room;
    const autor = room ? this.autor(room.localParticipant) : null;
    // Comprobar también el estado real del SDK, sin depender solo del estado visual.
    if (!room || room.state !== 'connected' || !autor
      || room.localParticipant.permissions?.canPublishData !== true) {
      this.fallo.set('Los comentarios requieren una conexión activa y un acceso autorizado a la sala.');
      return false;
    }
    const limpio = texto.trim();
    if (!limpio || Array.from(limpio).length > this.longitudMaxima) {
      this.fallo.set(`Escribe un comentario de entre 1 y ${this.longitudMaxima} caracteres.`);
      return false;
    }
    const sesion = this.sesion;
    const vigente = () => this.room === room && this.sesion === sesion;
    this.ocupado.set(true);
    try {
      const id = globalThis.crypto.randomUUID();
      // El mensaje no contiene nombre, rol ni identificador de usuario.
      const payload = new TextEncoder().encode(JSON.stringify({ version: 1, id, texto: limpio }));
      if (payload.byteLength > this.limiteBytes) {
        this.fallo.set('El comentario supera el tamaño permitido. Reduce su longitud.');
        return false;
      }
      await room.localParticipant.publishData(payload, { reliable: true, topic: this.tema });
      if (!vigente()) return false;
      if (room.state !== 'connected') {
        this.fallo.set('La conexión se interrumpió y no se pudo confirmar el envío. No se reenviará automáticamente.');
        return false;
      }
      // LiveKit no requiere devolver el envío al propio emisor para mostrarlo localmente.
      this.registrar(id, limpio, autor, true);
      return true;
    } catch {
      if (vigente()) this.fallo.set('No se pudo confirmar el envío del comentario. No se reenviará automáticamente.');
      return false;
    } finally {
      // Un envío anterior nunca modifica la nueva sala ni desbloquea otro envío.
      if (vigente()) this.ocupado.set(false);
    }
  }

  async eliminar(mensaje: ComentarioLive): Promise<boolean> {
    const room = this.room;
    if (this.enviando() || !room || room.state !== 'connected'
      || !this.operadorAutorizado(room.localParticipant)) return false;
    if (!this.mensajes().some(m => m.id === mensaje.id
      && m.autor.identidadConexion === mensaje.autor.identidadConexion)) return false;
    const sesion = this.sesion;
    const vigente = () => this.room === room && this.sesion === sesion;
    this.fallo.set('');
    this.ocupado.set(true);
    try {
      const payload = new TextEncoder().encode(JSON.stringify({
        version: 1, id: globalThis.crypto.randomUUID(), accion: 'eliminar',
        objetivoId: mensaje.id, objetivoConexion: mensaje.autor.identidadConexion
      }));
      await room.localParticipant.publishData(payload, { reliable: true, topic: this.tema });
      if (!vigente()) return false;
      // Recordar la orden incluso si la conexión se interrumpe tras publicarla.
      this.aplicarEliminacion(mensaje.id, mensaje.autor.identidadConexion);
      if (room.state !== 'connected') {
        this.fallo.set('No se pudo confirmar la recepción de la eliminación por todos los participantes.');
        return false;
      }
      return true;
    } catch {
      if (vigente()) this.fallo.set('No se pudo confirmar la eliminación. Puedes volver a intentarlo.');
      return false;
    } finally {
      if (vigente()) this.ocupado.set(false);
    }
  }

  private uuidValido(id: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  }

  private operadorAutorizado(participante: Pick<Participant, 'identity' | 'metadata' | 'permissions'>): boolean {
    const autor = this.autor(participante);
    const salidaId = this.room?.name.match(/^seatour-salida-(\d+)$/)?.[1];
    return !!autor && !!salidaId && autor.rol === 'OPERADOR' && autor.usuarioId === this.operadorId
      && participante.identity === `usuario-${this.operadorId}-salida-${salidaId}`
      && participante.permissions?.canPublish === true && participante.permissions.canPublishData === true
      && participante.permissions.canUpdateMetadata === false;
  }

  private aplicarEliminacion(id: string, identidadConexion: string): void {
    this.eliminados.add(`${identidadConexion}:${id}`);
    this.historial.update(mensajes => mensajes.filter(m => m.id !== id || m.autor.identidadConexion !== identidadConexion));
  }

  private async solicitarEliminados(room: Room): Promise<void> {
    if (!this.operadorId) return;
    try {
      const salidaId = room.name.match(/^seatour-salida-(\d+)$/)?.[1];
      if (!salidaId) return;
      await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({
        version: 1, id: globalThis.crypto.randomUUID(), accion: 'solicitar_eliminaciones'
      })), { reliable: true, topic: this.tema,
        destinationIdentities: [`usuario-${this.operadorId}-salida-${salidaId}`] });
    } catch { /* La siguiente reconexión puede reconciliar; no afecta a la transmisión. */ }
  }

  private async compartirEliminados(room: Room, destino?: string): Promise<void> {
    const sesion = this.sesion;
    const claves = [...this.eliminados];
    try {
      for (let indice = 0; indice < claves.length; indice += 8) {
        if (this.room !== room || this.sesion !== sesion || room.state !== 'connected'
          || !this.operadorAutorizado(room.localParticipant)) return;
        const objetivos = claves.slice(indice, indice + 8).map(clave => {
          const separador = clave.lastIndexOf(':');
          return { conexion: clave.slice(0, separador), comentarioId: clave.slice(separador + 1) };
        });
        await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({
          version: 1, id: globalThis.crypto.randomUUID(), accion: 'sincronizar_eliminaciones', objetivos
        })), { reliable: true, topic: this.tema, destinationIdentities: destino ? [destino] : undefined });
      }
    } catch { /* Sin reintentos permanentes, efectos sobre pistas ni historial persistente. */ }
  }

  desvincular(): void {
    ++this.sesion;
    this.generacion.set(this.sesion);
    this.quitarListeners?.();
    this.quitarListeners = undefined;
    this.room = undefined;
    this.historial.set([]);
    this.vistos.clear();
    this.eliminados.clear();
    this.operadorId = null;
    this.moderador.set(false);
    this.conexion.set('SIN_CONEXION');
    this.permiso.set(false);
    this.ocupado.set(false);
    this.fallo.set('');
  }

  private autor(participante: Pick<Participant, 'identity' | 'metadata' | 'permissions'>): AutorComentarioLive | null {
    // No acreditar nombres o roles que el propio participante tenga permiso para modificar.
    if (!participante.metadata || participante.permissions?.canUpdateMetadata === true) return null;
    try {
      const datos: unknown = JSON.parse(participante.metadata);
      if (typeof datos !== 'object' || datos === null) return null;
      const { usuarioId, nombrePublico, rol } = datos as Record<string, unknown>;
      if (typeof usuarioId !== 'number' || !Number.isSafeInteger(usuarioId) || usuarioId <= 0
        || typeof nombrePublico !== 'string' || !nombrePublico.trim()
        || (rol !== 'CLIENTE' && rol !== 'OPERADOR')) return null;
      return { usuarioId, nombrePublico, rol, identidadConexion: participante.identity };
    } catch { return null; }
  }

  private registrar(id: string, texto: string, autor: AutorComentarioLive, propio: boolean): void {
    // La clave separa remitentes: reutilizar un ID ajeno no oculta el comentario de su autor.
    const clave = `${autor.identidadConexion}:${id}`;
    if (this.vistos.has(clave) || this.eliminados.has(clave)) return;
    this.vistos.add(clave);
    if (this.vistos.size > this.limiteIds) this.vistos.delete(this.vistos.values().next().value!);
    this.historial.update(mensajes => [...mensajes, { id, texto, autor, propio, recibidoEn: new Date().toISOString() }]
      .slice(-this.limiteHistorial));
  }
}
