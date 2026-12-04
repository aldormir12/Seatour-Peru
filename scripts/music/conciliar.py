"""Conciliacion offline: no prepara medios, no conecta a Oracle ni escribe en PostgreSQL."""
import argparse
import json
from pathlib import Path
from registrar import planificar


def conciliar(catalogo, inventario=None):
    report = json.loads(catalogo.read_text(encoding='utf-8-sig'))
    items = []
    names = {}
    for row in report['resultados']:
        if not row.get('metadatos'):
            continue
        item = dict(row['metadatos'])
        item['portadaManual'] = any('asociacion CSV' in x for x in row.get('avisos', []))
        items.append(item)
        names.setdefault(item['sha256'], []).append(row['archivo'])
    existing = None if inventario is None else json.loads(inventario.read_text(encoding='utf-8-sig'))
    plan = planificar(items, existing)
    for row in plan['resultados']:
        row['archivos'] = names[row['sha256']]
    return plan


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalogo', type=Path, required=True)
    parser.add_argument('--existentes', type=Path, help='JSON obtenido con SELECT, nunca se asume inventario vacio')
    parser.add_argument('--salida', type=Path, required=True)
    args = parser.parse_args()
    args.salida.write_text(json.dumps(conciliar(args.catalogo, args.existentes), ensure_ascii=False, indent=2), encoding='utf-8')
