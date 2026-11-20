import { afterNextRender, computed, DestroyRef, inject, signal } from '@angular/core';

/** Fecha relativa compartida por el feed y el detalle. */
export function relojExperiencias() {
  const ahora = signal(Date.now());
  const destroyRef = inject(DestroyRef);
  afterNextRender(() => {
    ahora.set(Date.now());
    const reloj = setInterval(() => ahora.set(Date.now()), 60_000);
    destroyRef.onDestroy(() => clearInterval(reloj));
  });
  return ahora;
}

export function formatearFechaRelativaExperiencia(creadaEn: string, ahora: number) {
  const fecha = new Date(creadaEn);
  const instante = new Date(ahora);
  const completa = fecha.toLocaleString('es-PE', { dateStyle: 'full', timeStyle: 'long' });
  const ayer = new Date(instante);
  ayer.setDate(ayer.getDate() - 1);
  const minutos = Math.max(0, Math.floor((instante.getTime() - fecha.getTime()) / 60_000));
  let texto: string;
  if (fecha.toDateString() === instante.toDateString()) {
    texto = minutos < 60 ? `Hace ${Math.max(1, minutos)} min` : `Hace ${Math.floor(minutos / 60)} h`;
  } else if (fecha.toDateString() === ayer.toDateString()) {
    texto = 'Ayer';
  } else {
    texto = fecha.toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  return { texto, completa };
}

export function fechaRelativaExperiencia(creadaEn: () => string) {
  const ahora = relojExperiencias();
  return computed(() => formatearFechaRelativaExperiencia(creadaEn(), ahora()));
}
