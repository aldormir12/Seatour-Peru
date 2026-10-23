import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

// Paleta visual compartida: no cambia el mapeo de fenómenos ni los datos recibidos.
export function paletaTiempo(codigo: number | null | undefined, esDia: boolean | null | undefined) {
  const noche = esDia === false;
  const colores = (tinta: string, fondo: string) => ({ tinta, fondo });
  if (codigo === 0 && esDia != null)
    return noche ? colores('#66509b', '#f0edfa') : colores('#F4B740', '#FFFCF5');
  if (codigo === 1 && esDia != null)
    return noche ? colores('#77628e', '#f1eef7') : colores('#F4B740', '#FFFCF5');
  if (codigo === 3 || codigo === 45 || codigo === 48 || codigo === 1 || codigo === 2)
    return noche ? colores('#52657f', '#e9eef7') : colores('#526b7d', '#edf3f7');
  if ([51, 53, 55, 56, 57].includes(codigo ?? -1))
    return noche ? colores('#326e99', '#e9f1fa') : colores('#087da6', '#e7f7fc');
  if ([65, 67, 82].includes(codigo ?? -1))
    return noche ? colores('#334c9e', '#e9edfc') : colores('#1d4ed8', '#e5efff');
  if ([61, 63, 66, 80, 81].includes(codigo ?? -1))
    return noche ? colores('#3e609e', '#ebf0fb') : colores('#2563b5', '#ecf5ff');
  if ([71, 73, 75, 77, 85, 86].includes(codigo ?? -1))
    return noche ? colores('#536b91', '#edf1fa') : colores('#477a92', '#edf8fc');
  if ([95, 96, 97, 99].includes(codigo ?? -1))
    return noche ? colores('#624d99', '#efebfa') : colores('#63569b', '#f1eefb');
  return colores('#64748b', '#f1f5f9');
}

@Component({
  selector: 'app-icono-tiempo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex items-center justify-center', 'aria-hidden': 'true',
    '[style.color]': 'paleta().tinta'
  },
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-full w-full" stroke-linecap="round" stroke-linejoin="round">
      @if (tipo() === 'despejado' || tipo() === 'mayormente' || tipo() === 'parcial') {
        <g [attr.transform]="tipo() === 'parcial' ? 'scale(0.72)' : 'translate(3 3)'"
          [attr.stroke]="tipo() === 'parcial' ? (esDia() === true ? '#F4B740' : '#77628e') : null">
        @if (esDia() === true) {
          <circle cx="9" cy="9" r="3.5" />
          <path d="M9 2v1M9 15v1M2 9h1M15 9h1M4 4l1 1M13 13l1 1M4 14l1-1M13 5l1-1" />
        } @else if (esDia() === false) {
          <path d="M15 11A6 6 0 1 1 9 3a5 5 0 0 0 6 8Z" />
        }
        </g>
      }
      @if (tipo() === 'mayormente') {
        <path d="M6 17a4 4 0 1 1 1-7 5 5 0 0 1 9-1 4 4 0 1 1 2 8Z"
          transform="translate(12 13) scale(0.45)" stroke="#94a3b8" fill="white" />
      } @else if (tipo() !== 'desconocido' && tipo() !== 'despejado') {
        <path d="M6 17a4 4 0 1 1 1-7 5 5 0 0 1 9-1 4 4 0 1 1 2 8Z"
          [attr.fill]="tipo() === 'parcial' ? paleta().fondo : 'var(--color-white, white)'" />
      }
      @switch (tipo()) {
        @case ('niebla') { <path d="M3 20h18M6 23h12" /> }
        @case ('llovizna') { <path d="M7 20v.1M12 22v.1M17 20v.1" /> }
        @case ('lluvia') { <path d="m7 20-1 2m6-2-1 2m6-2-1 2" /> }
        @case ('nieve') { <path d="M7 20v3m-1.5-1.5h3M17 20v3m-1.5-1.5h3" /> }
        @case ('tormenta') { <path d="m13 17-3 4h4l-2 3" /> }
        @case ('desconocido') { <circle cx="12" cy="12" r="9" /><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3v.1" /> }
      }
    </svg>
  `
})
export class IconoTiempo {
  readonly codigo = input<number | null>(null);
  readonly esDia = input<boolean | null>(null);
  readonly paleta = computed(() => paletaTiempo(this.codigo(), this.esDia()));
  readonly tipo = computed(() => {
    const codigo = this.codigo();
    if (codigo === 0) return this.esDia() === null ? 'desconocido' : 'despejado';
    if (codigo === 1) return this.esDia() === null ? 'nublado' : 'mayormente';
    if (codigo === 2) return this.esDia() === null ? 'nublado' : 'parcial';
    if (codigo === 3) return 'nublado';
    if (codigo === 45 || codigo === 48) return 'niebla';
    if ([51, 53, 55, 56, 57].includes(codigo ?? -1)) return 'llovizna';
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(codigo ?? -1)) return 'lluvia';
    if ([71, 73, 75, 77, 85, 86].includes(codigo ?? -1)) return 'nieve';
    if ([95, 96, 97, 99].includes(codigo ?? -1)) return 'tormenta';
    return 'desconocido';
  });
}
