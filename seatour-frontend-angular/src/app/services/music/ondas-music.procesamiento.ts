/** Energia conjunta de los canales, sin mezclar fases ni normalizar ventanas por separado. */
export async function resumirAudio(canales: Float32Array[], ventanas = 1200): Promise<number[]> {
  const longitud = canales[0]?.length ?? 0;
  const cantidad = Math.min(ventanas, longitud);
  const amplitudes: number[] = [];
  for (let i = 0; i < cantidad; i++) {
    const desde = Math.floor(i * longitud / cantidad);
    const hasta = Math.floor((i + 1) * longitud / cantidad);
    let energia = 0;
    let pico = 0;
    for (const canal of canales) {
      for (let j = desde; j < hasta; j++) {
        const muestra = canal[j];
        energia += muestra * muestra;
        pico = Math.max(pico, Math.abs(muestra));
      }
    }
    const rms = Math.sqrt(energia / ((hasta - desde) * canales.length));
    amplitudes.push(0.85 * rms + 0.15 * pico);
    // Mantener la interfaz disponible durante el analisis de archivos largos.
    if (i % 100 === 99) await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  const maximo = Math.max(0, ...amplitudes);
  return maximo > 0 ? amplitudes.map(valor => valor / maximo) : amplitudes;
}

/** Una barra cada cuatro px; ponderacion por solapamiento para cubrir todo el audio. */
export function amplitudesParaAncho(amplitudes: number[], ancho: number): number[] {
  if (ancho <= 0 || !amplitudes.length) return [];
  const cantidad = Math.min(amplitudes.length, Math.max(1, Math.floor(ancho / 4)));
  return Array.from({ length: cantidad }, (_, i) => {
    const desde = i * amplitudes.length / cantidad;
    const hasta = (i + 1) * amplitudes.length / cantidad;
    let energia = 0;
    for (let j = Math.floor(desde); j < Math.ceil(hasta); j++) {
      const peso = Math.max(0, Math.min(hasta, j + 1) - Math.max(desde, j));
      energia += amplitudes[j] ** 2 * peso;
    }
    // Contraste global monotono: cero sigue siendo cero; sin umbrales ni alturas inventadas.
    return Math.sqrt(energia / (hasta - desde)) ** 1.5;
  });
}
