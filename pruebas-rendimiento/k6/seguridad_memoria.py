"""Politica host y supervisor local. No invocar en validaciones sin carga."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent / 'observabilidad'))
from monitor import Host, utc

GIB = 1024**3


def minimum_gib(levels):
    values = [int(v) for v in levels.split(',')]
    if not values or any(v not in (5, 20, 50, 100, 200) for v in values):
        raise ValueError('Niveles no permitidos')
    return 1.5 if values == [5] else 3


def memory_issues(sample, levels='5', starting=False):
    try:
        total = sample['ram_total_bytes']
        available = total - sample['ram_used_bytes']
        limit = sample['commit_limit_bytes']
        headroom = sample['commit_available_bytes']
        if not (total > 0 and 0 <= available <= total and limit > 0 and 0 <= headroom <= limit):
            raise ValueError('Lectura invalida')
    except (KeyError, TypeError, ValueError):
        return ['Memoria fisica/comprometida no disponible o invalida']
    issues = []
    floor = minimum_gib(levels) if starting else 0.5
    if available < floor * GIB:
        issues.append(f'RAM disponible inferior a {floor:g} GiB')
    # La reserva de compromiso detecta presion aunque aun quede RAM fisica.
    ceiling = .90 if starting else .95
    if (total - available) / total >= ceiling:
        issues.append(f'Uso de RAM fisica >= {ceiling:.0%}')
    if 1 - headroom / limit >= ceiling or headroom < (0.5 if starting else .25) * GIB:
        issues.append('Presion de memoria comprometida de Windows')
    return issues


def supervise(command, levels, evidence):
    host = Host()
    process = None
    def check(starting=False):
        try:
            sample = host.sample()
            issues = memory_issues(sample, levels, starting)
        except Exception as exc:
            sample = {}; issues = ['No se pudo leer memoria: ' + type(exc).__name__]
        with Path(evidence).open('a', encoding='utf-8') as output:
            output.write(json.dumps({'utc': utc(), 'host': sample, 'inicio': starting, 'motivos': issues}) + '\n')
        if issues:
            print('Proteccion de memoria: ' + '; '.join(issues), file=sys.stderr)
        return issues
    try:
        if check(starting=True):
            return 86
        process = subprocess.Popen(command)
        while process.poll() is None:
            if check():
                return 86
            time.sleep(2)
        return process.returncode
    finally:
        # Actuar exclusivamente sobre el hijo k6 creado por este supervisor.
        # Se conservan metricas parciales; no se promete ejecutar teardown.
        if process is not None and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--niveles', required=True)
    parser.add_argument('--evidencia', required=True)
    parser.add_argument('command', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    minimum_gib(args.niveles)
    command = args.command[1:] if args.command[:1] == ['--'] else args.command
    if not command:
        parser.error('Falta comando k6')
    sys.exit(supervise(command, args.niveles, args.evidencia))


if __name__ == '__main__':
    main()
