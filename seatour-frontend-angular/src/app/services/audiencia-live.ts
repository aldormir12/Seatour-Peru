import { signal } from '@angular/core';
import type { Room, RoomEvent } from 'livekit-client';

/** Presencia efímera de una sala. No abre conexiones ni modifica las pistas. */
export class AudienciaLive {
  private readonly cantidad = signal<number | null>(null);
  private readonly conexion = signal<'SIN_CONEXION' | 'CONECTADA' | 'RECONECTANDO'>('SIN_CONEXION');
  readonly espectadores = this.cantidad.asReadonly();
  readonly estado = this.conexion.asReadonly();
  private quitarListeners?: () => void;

  vincular(room: Room, eventos: typeof RoomEvent): void {
    this.desvincular();
    const actualizar = () => {
      if (room.state !== 'connected') {
        this.cantidad.set(null);
        this.conexion.set(room.state === 'reconnecting' || room.state === 'signalReconnecting'
          ? 'RECONECTANDO' : 'SIN_CONEXION');
        return;
      }
      const usuarios = new Set<number>();
      for (const participante of [room.localParticipant, ...room.remoteParticipants.values()]) {
        if (!participante.metadata) continue;
        try {
          // Solo metadatos de participantes recibidos de LiveKit, nunca payloads de datos
          // ni identidades inferidas: los tokens anteriores sin metadatos no se contabilizan.
          const datos: unknown = JSON.parse(participante.metadata);
          if (typeof datos !== 'object' || datos === null) continue;
          const { usuarioId, rol } = datos as Record<string, unknown>;
          if (rol === 'CLIENTE' && typeof usuarioId === 'number'
            && Number.isSafeInteger(usuarioId) && usuarioId > 0) usuarios.add(usuarioId);
        } catch { /* Metadatos ausentes o inválidos no acreditan un espectador. */ }
      }
      this.cantidad.set(usuarios.size);
      this.conexion.set('CONECTADA');
    };
    room.on(eventos.Connected, actualizar);
    room.on(eventos.Reconnected, actualizar);
    room.on(eventos.ConnectionStateChanged, actualizar);
    room.on(eventos.ParticipantConnected, actualizar);
    room.on(eventos.ParticipantDisconnected, actualizar);
    room.on(eventos.ParticipantMetadataChanged, actualizar);
    this.quitarListeners = () => {
      room.off(eventos.Connected, actualizar);
      room.off(eventos.Reconnected, actualizar);
      room.off(eventos.ConnectionStateChanged, actualizar);
      room.off(eventos.ParticipantConnected, actualizar);
      room.off(eventos.ParticipantDisconnected, actualizar);
      room.off(eventos.ParticipantMetadataChanged, actualizar);
    };
    // Los participantes presentes al entrar no generan ParticipantConnected.
    actualizar();
  }

  desvincular(): void {
    this.quitarListeners?.();
    this.quitarListeners = undefined;
    this.cantidad.set(null);
    this.conexion.set('SIN_CONEXION');
  }
}
