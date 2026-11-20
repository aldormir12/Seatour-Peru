export type MarcaTarjeta = 'VISA' | 'MASTERCARD' | 'AMEX' | 'GENERICA';

export function marcaTarjeta(numero: string): MarcaTarjeta {
  const digitos = numero.replace(/\D/g, '');
  if (digitos.startsWith('4')) return 'VISA';
  if (/^3[47]/.test(digitos)) return 'AMEX';
  if (/^5[1-5]/.test(digitos)) return 'MASTERCARD';
  const prefijo = Number(digitos.slice(0, 4));
  if (digitos.length >= 4 && prefijo >= 2221 && prefijo <= 2720) return 'MASTERCARD';
  return 'GENERICA';
}

export function agruparNumero(numero: string): string {
  let resto = numero.replace(/\D/g, '').slice(0, 19);
  const grupos: string[] = [];
  const tamanios = marcaTarjeta(resto) === 'AMEX' ? [4, 6, 5, 4] : [4, 4, 4, 4, 3];
  for (const tamanio of tamanios) {
    if (!resto) break;
    grupos.push(resto.slice(0, tamanio));
    resto = resto.slice(tamanio);
  }
  return grupos.join(' ');
}
