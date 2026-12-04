/** Una subida de archivo no confirma que la galería quedó asociada al registro. */
export function errorGaleriaGuardada(
  esperadas: readonly string[] | undefined,
  recibidas: readonly string[] | undefined
): string | null {
  if (esperadas === undefined) return null;
  if (Array.isArray(recibidas) && esperadas.length === recibidas.length
    && esperadas.every((url, indice) => url === recibidas[indice])) return null;
  return 'El registro se guardó, pero el servidor no confirmó las fotos adicionales. '
    + 'Conservamos tu selección. Recarga la lista para comprobarla y revisa que el servidor esté actualizado antes de reintentar.';
}
