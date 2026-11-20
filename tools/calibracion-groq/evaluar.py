"""Ejecutor aislado, Python 3.10+ y httpx. Sin Spring ni PostgreSQL."""
import argparse
import atexit
import csv
import hashlib
import io
import json
import os
import re
from pathlib import Path
import time
from datetime import datetime, timezone
from email.message import Message
from email.utils import parsedate_to_datetime
from typing import Literal, TypedDict
import urllib.error
import uuid


class Resultado(TypedDict):
    decision_sugerida: Literal['APROBADO', 'REVISION', 'BLOQUEADO']
    categoria: str
    explicacion_breve: str
    revision_humana: bool


ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
MODEL = 'openai/gpt-oss-safeguard-20b'
ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'
SETS = {
    'historico': ('casos.properties', 'target/calibracion-ia/20261021-200311-2dd69846/resultados.tsv'),
    'contrastes-texto': ('casos-contrastes-texto.properties', 'target/calibracion-ia/contrastes-texto/20261022-023602-0a728347/resultados.tsv'),
    'validacion-independiente': ('casos-validacion-independiente.properties', None),
}
DECISIONS = ['APROBADO', 'REVISION', 'BLOQUEADO']
CATEGORIES = ['AMENAZA_DIRECTA', 'CITA_DENUNCIA', 'ACOSO', 'CRITICA_LEGITIMA',
              'HUMOR_FIGURADO', 'INTIMIDACION_AMBIGUA', 'LEGITIMO', 'OTRO']
SCHEMA = {'type': 'object', 'additionalProperties': False,
          'required': ['decision_sugerida', 'categoria', 'explicacion_breve', 'revision_humana'],
          'properties': {'decision_sugerida': {'type': 'string', 'enum': DECISIONS},
                         'categoria': {'type': 'string', 'enum': CATEGORIES},
                         'explicacion_breve': {'type': 'string'},
                         'revision_humana': {'type': 'boolean'}}}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def properties(path):
    # Los manifiestos controlados usan líneas simples UTF-8, sin escapes Java.
    result = {}
    for line in path.read_text(encoding='utf-8-sig').splitlines():
        if line.strip() and not line.lstrip().startswith('#'):
            key, value = line.split('=', 1)
            if key in result:
                raise ValueError('Clave duplicada en manifiesto')
            result[key] = value
    return result


def baseline(path):
    result = {}
    with path.open(encoding='utf-8-sig', newline='') as stream:
        for row in csv.DictReader(stream, delimiter='\t'):
            value = (row['sha256_preparado'], row['v2'], row['v3'], row['esperado'], row['estado'])
            if row['caso'] in result and result[row['caso']] != value:
                raise ValueError('Comparación histórica inconsistente')
            result[row['caso']] = value
    return result


def validate(value):
    if not isinstance(value, dict) or set(value) != set(SCHEMA['required']):
        raise ValueError('JSON con estructura inesperada')
    if value['decision_sugerida'] not in DECISIONS or value['categoria'] not in CATEGORIES:
        raise ValueError('Decisión o categoría desconocida')
    explanation = value['explicacion_breve']
    if not isinstance(explanation, str) or not 1 <= len(explanation.strip()) <= 350:
        raise ValueError('Explicación inválida')
    if type(value['revision_humana']) is not bool or value['revision_humana'] != (value['decision_sugerida'] != 'APROBADO'):
        raise ValueError('Revisión humana inconsistente')
    return value


def http_transport_diagnostic(error, key):
    """Lista cerrada de metadatos HTTP; sin cookies, destinos ni credenciales."""
    headers = error.headers
    parts = [f'HTTP {error.code}']
    # No conservar parámetros MIME (pueden contener valores arbitrarios).
    mime = headers.get_content_type() if headers is not None else None
    parts.append('Content-Type=' + (mime if mime and re.fullmatch(r'[a-z0-9.+-]+/[a-z0-9.+-]+', mime) else '(no disponible)'))
    for name in ('Server', 'CF-Mitigated', 'CF-Ray', 'X-Request-ID', 'Retry-After'):
        value = headers.get(name) if headers is not None else None
        if value is None:
            continue
        # Solo identificadores simples; no URLs, direcciones, tokens ni texto libre.
        if (not re.fullmatch(r'[A-Za-z0-9 ._:/-]{1,100}', value)
                or (key and key in value) or re.search(r'(?i)gsk_|sk-|bearer|https?://', value)
                or re.search(r'\b(?:\d{1,3}\.){3}\d{1,3}\b', value)):
            value = '[OCULTO]'
        parts.append(f'{name}={value}')
    parts.append('transporte=httpx; trust_env=true')
    # Presencia solamente; no afirmar que la petición pasó por ese proxy.
    for name in ('HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY'):
        configured = bool(os.environ.get(name) or os.environ.get(name.lower()))
        parts.append(f'{name}_configurado=' + str(configured).lower())
    return '; '.join(parts)


def http_error_diagnostic(error, key, text, policy):
    """Extrae campos conocidos y metadatos seguros; nunca persiste el cuerpo."""
    prefix = http_transport_diagnostic(error, key) + '; lote detenido, sin reintento.'
    try:
        raw = error.read(65_537)
        if len(raw) > 65_536:
            return prefix + ' Diagnóstico omitido: cuerpo demasiado grande.'
        payload = json.loads(raw)
        detail = payload.get('error') if isinstance(payload, dict) else None
        if not isinstance(detail, dict):
            return prefix + ' Diagnóstico no disponible: respuesta sin objeto error JSON.'

        def safe(value):
            if not isinstance(value, (str, int)) or isinstance(value, bool):
                return '(no disponible)'
            value = str(value)
            # Ocultar también valores escapados si el proveedor reproduce la petición.
            for sensitive in (key, text, policy):
                if sensitive:
                    for representation in (sensitive, json.dumps(sensitive, ensure_ascii=True)[1:-1],
                                           json.dumps(sensitive, ensure_ascii=False)[1:-1]):
                        value = value.replace(representation, '[OCULTO]')
            patterns = (
                r'(?i)\bBearer\s+[^\s,;]+',
                r'(?i)\b(?:gsk_|sk-)[A-Za-z0-9_.-]+',
                r'''(?i)\b(?:authorization|api[_ -]?key|access[_ -]?token|password|secret)\b["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)''',
                r'(?i)\bhttps?://[^\s<>]+',
                r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b',
                r'\b(?:\d{1,3}\.){3}\d{1,3}\b',
                r'\b[A-Za-z0-9_-]{32,}\b',
            )
            for pattern in patterns:
                value = re.sub(pattern, '[OCULTO]', value)
            # Mantener diagnóstico en una línea, sin controles de terminal ni saltos TSV.
            value = ' '.join(''.join(c if c.isprintable() else ' ' for c in value).split())
            return value[:600] or '(vacío)'

        return prefix + ' ' + '; '.join(
            f'error.{field}={safe(detail.get(field))}' for field in ('type', 'code', 'message'))
    except (OSError, ValueError, TypeError, UnicodeError):
        return prefix + ' Diagnóstico no disponible: cuerpo ilegible o no JSON.'
    finally:
        error.close()


def request_body(policy, text):
    body = {'model': MODEL, 'temperature': 0,
            'messages': [{'role': 'system', 'content': policy},
                         {'role': 'user', 'content': json.dumps({'contenido': text, 'contexto_externo': None}, ensure_ascii=False)}],
            'response_format': {'type': 'json_schema', 'json_schema': {
                'name': 'sea_tour_contextual', 'strict': False, 'schema': SCHEMA}}}
    estimated = (len(json.dumps(body, ensure_ascii=False).encode('utf-8')) + 2) // 3 + 160
    output = min(768, 1900 - estimated)
    if output < 256:
        raise ValueError('Entrada sin presupuesto seguro dentro de 2000 TPM')
    body['max_completion_tokens'] = output
    return body


def token_reservation(policy, text):
    body = request_body(policy, text)
    # Estimación, no tokenizador exacto; incluye esquema, framing y salida máxima.
    return (len(json.dumps(body, ensure_ascii=False).encode('utf-8')) + 2) // 3 + 160 + body['max_completion_tokens']


class Quota:
    def __init__(self, max_wait):
        self.path = ROOT / 'target/calibracion-groq/cuota-local.json'
        self.path.parent.mkdir(parents=True, exist_ok=True)
        lock = self.path.with_suffix('.lock')
        try:
            fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            raise ValueError('Existe una ejecución activa o lock residual: target/calibracion-groq/cuota-local.lock') from None
        os.close(fd)
        atexit.register(lambda: lock.unlink(missing_ok=True))
        self.data = json.loads(self.path.read_text(encoding='utf-8')) if self.path.exists() else {'eventos': [], 'bloqueado_hasta': 0}
        self.max_wait = max_wait
        self.waited = 0

    def save(self):
        temp = self.path.with_suffix('.tmp')
        temp.write_text(json.dumps(self.data, indent=2), encoding='utf-8')
        temp.replace(self.path)

    def reserve(self, tokens):
        if tokens > 2000:
            return None
        while True:
            now = time.time()
            events = [e for e in self.data['eventos'] if e['fecha'] + 61 > now]
            self.data['eventos'] = events
            wait = max(0, self.data['bloqueado_hasta'] - now)
            if len(events) >= 3 or sum(e['tokens_cargados'] for e in events) + tokens > 2000:
                wait = max(wait, min(e['fecha'] + 61 - now for e in events))
            if wait <= 0:
                event = {'fecha': now, 'tokens_estimados': tokens, 'tokens_cargados': tokens}
                events.append(event)
                self.save()  # Reserva durable antes de enviar, incluso ante interrupción.
                return event
            if self.waited + wait > self.max_wait:
                self.save()
                return None
            print('Cuota local: esperando', round(wait, 1), 'segundos; sin enviar solicitudes.')
            time.sleep(min(wait, 30))
            self.waited += min(wait, 30)

    def actual(self, event, usage):
        total = usage.get('total_tokens') if isinstance(usage, dict) else None
        if type(total) is int and total >= 0:
            event['tokens_reales'] = total
            event['tokens_cargados'] = max(event['tokens_estimados'], total)
        self.save()

    def limited(self, value):
        now = time.time()
        try:
            delay = float(value)
            if not 0 <= delay <= 86400 * 365:
                raise ValueError()
        except (ValueError, TypeError):
            try:
                delay = max(0, parsedate_to_datetime(value).timestamp() - now)
            except (ValueError, TypeError, OverflowError):
                delay = 61
        # No acortar Retry-After aunque exceda la espera máxima de esta tanda.
        self.data['bloqueado_hasta'] = max(self.data['bloqueado_hasta'], now + max(1, delay))
        self.save()


def resume_report(option, metadata, rows):
    if not option:
        return
    base = ROOT / 'target/calibracion-groq' / metadata['conjunto']
    if option == 'ultimo':
        candidates = sorted(base.glob('*/informe.json'), reverse=True)
        if not candidates:
            raise ValueError('No hay informe anterior para reanudar')
        source = candidates[0]
    else:
        source = Path(option)
        if source.is_dir():
            source /= 'informe.json'
    report = json.loads(source.read_text(encoding='utf-8'))
    previous = report['metadata']
    for field in ('conjunto', 'version_conjunto', 'sha256_manifiesto', 'sha256_politica',
                  'modelo_solicitado', 'sha256_referencia'):
        if previous.get(field) != metadata[field]:
            raise ValueError('Informe incompatible: ' + field)
    old = {}
    for item in report['casos']:
        if item['caso'] in old:
            raise ValueError('Casos duplicados en informe anterior')
        old[item['caso']] = item
    reused = 0
    for row in rows:
        prior = old.get(row['caso'])
        if prior and prior.get('estado') == 'ENVIANDO':
            raise ValueError('Envío interrumpido con resultado desconocido: requiere revisión manual antes de repetir')
        if not prior or prior.get('estado') != 'COMPLETADA':
            continue
        if (row['estado'] != 'SIN_EJECUTAR' or prior.get('sha256_entrada') != row.get('sha256_entrada')
                or prior.get('modelo_respuesta') != MODEL or prior.get('esperado') != row['esperado']
                or prior.get('modalidad') != row['modalidad']):
            raise ValueError('Resultado completo incompatible con entrada/modelo actual')
        value = validate({field: prior[field] for field in SCHEMA['required']})
        row.update(value)
        row.update(estado='COMPLETADA', modelo_respuesta=MODEL, uso=prior.get('uso', {}),
                   coincide_manual=value['decision_sugerida'] == row['esperado'], reutilizada=True)
        reused += 1
    metadata.update(reanudado_desde=str(source), sha256_informe_anterior=sha(source.read_bytes()), reutilizadas=reused)


def request(key, policy, text, quota, event):
    import httpx

    body = request_body(policy, text)
    headers = {'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json',
               'Accept': 'application/json', 'User-Agent': 'SeaTour-CalibracionLocal/1.0'}
    # Cliente estándar, TLS verificado, sin suplantación de navegador ni reintentos.
    # trust_env respeta proxies/certificados del entorno; no consulta proxy de Windows.
    try:
        with httpx.Client(timeout=90, follow_redirects=False, trust_env=True) as client:
            with client.stream('POST', ENDPOINT, json=body, headers=headers) as response:
                limit = 65_537 if response.status_code >= 300 else 1_000_001
                raw = bytearray()
                for chunk in response.iter_bytes(chunk_size=8192):
                    raw.extend(chunk[:limit - len(raw)])
                    if len(raw) >= limit:
                        break
                if response.status_code >= 300:
                    # Adaptación al diagnóstico existente; urllib ya no envía solicitudes.
                    safe_headers = Message()
                    for name in ('Content-Type', 'Server', 'CF-Mitigated', 'CF-Ray', 'X-Request-ID', 'Retry-After'):
                        if name in response.headers:
                            safe_headers[name] = response.headers[name]
                    raise urllib.error.HTTPError(ENDPOINT, response.status_code, 'HTTP rechazado',
                                                 safe_headers, io.BytesIO(raw))
    except httpx.RequestError:
        # No propagar URLs de proxy, cabeceras o detalles internos de transporte.
        raise urllib.error.URLError('Fallo de transporte httpx') from None
    if len(raw) > 1_000_000:
        raise ValueError('Respuesta demasiado grande')
    data = json.loads(raw)
    quota.actual(event, data.get('usage', {}))
    choice = data['choices'][0]
    if choice['finish_reason'] != 'stop':
        raise ValueError('Salida incompleta')
    return validate(json.loads(choice['message']['content'])), data.get('model', ''), data.get('usage', {})


def save(folder, metadata, rows):
    temporary = folder / 'informe.json.tmp'
    temporary.write_text(json.dumps({'metadata': metadata, 'casos': rows}, ensure_ascii=False, indent=2), encoding='utf-8')
    temporary.replace(folder / 'informe.json')
    fields = ['caso', 'grupo', 'modalidad', 'esperado', 'justificacion_manual', 'estado', 'v2', 'v3', 'decision_sugerida', 'categoria',
              'revision_humana', 'explicacion_breve', 'coincide_manual', 'error', 'sha256_entrada', 'modelo_respuesta']
    with (folder / 'resultados.tsv').open('w', encoding='utf-8', newline='') as stream:
        writer = csv.DictWriter(stream, fields, delimiter='\t', extrasaction='ignore')
        writer.writeheader()
        writer.writerows(rows)
    lines = ['# Comparación local Groq / v2 / v3', '',
             'No ejecuta acciones. Coincidencias descriptivas; no representan precisión estadística.', '',
             f"Solicitudes intentadas: {metadata['solicitudes']}/{metadata['limite_solicitudes']} (máximo absoluto: 10). Modelo solicitado: `{MODEL}`.", '',
             '| Caso | Manual | Estado | v2 | v3 | Groq | Coincide manual |',
             '|---|---|---|---|---|---|---|']
    for r in rows:
        lines.append('| ' + ' | '.join(str(r.get(k, '')) for k in ['caso', 'esperado', 'estado', 'v2', 'v3', 'decision_sugerida', 'coincide_manual']) + ' |')
    lines += ['', 'Contexto externo no disponible: null. No se enviaron etiquetas, grupos, notas ni respuestas v2/v3.',
              'v2/v3 NO_DISPONIBLE: no existe evaluación histórica para ese conjunto; no es una decisión calculada.',
              'Detalles, justificaciones manuales, huellas, errores seguros y uso: informe.json y resultados.tsv.']
    if any(r['modalidad'] == 'IMAGEN' for r in rows):
        lines.append('C09/C10: imágenes no soportadas; no se reemplazaron por descripciones.')
    (folder / 'informe.md').write_text('\n'.join(lines) + '\n', encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--conjunto', choices=SETS, required=True)
    parser.add_argument('--ejecutar', action='store_true', help='Autoriza solicitudes; sin esta opción solo prepara informe local')
    parser.add_argument('--limite', type=int, choices=range(1, 11), default=10,
                        help='Máximo de intentos HTTP del lote, entre 1 y 10 (predeterminado: 10)')
    parser.add_argument('--reanudar', metavar='INFORME_O_ultimo', help='Informe JSON, carpeta o ultimo del conjunto')
    parser.add_argument('--espera-maxima', type=int, choices=range(0, 601), default=180,
                        help='Segundos máximos acumulados de espera preventiva (0–600)')
    args = parser.parse_args()
    key = os.environ.get('GROQ_API_KEY', '').strip()
    if args.ejecutar and not key:
        parser.error('Falta GROQ_API_KEY en el entorno; no se realizaron solicitudes.')
    if args.ejecutar:
        try:
            import httpx  # Comprobar dependencia antes de crear el lote o enviar.
        except ImportError:
            parser.error('Falta httpx. Instalar con: python -m pip install "httpx>=0.27,<1"')
    manifest_name, reference = SETS[args.conjunto]
    independent = args.conjunto == 'validacion-independiente'
    manifest = (HERE if independent else ROOT / 'tools/calibracion-ia') / manifest_name
    p = properties(manifest)
    comparison = baseline(ROOT / reference) if reference else None
    count = 20 if independent else 10
    if int(p['cantidad']) != count:
        raise ValueError('Cantidad de casos distinta del conjunto controlado')
    policy_bytes = (HERE / 'politica.txt').read_bytes()
    policy = policy_bytes.decode('utf-8')
    rows = []
    for i in range(1, count + 1):
        prefix = f'caso.{i}.'
        case = {k[len(prefix):]: v for k, v in p.items() if k.startswith(prefix)}
        row = {'caso': case['id'], 'modalidad': case['modalidad'], 'esperado': case['esperado'],
               'grupo': case.get('grupo', ''), 'justificacion_manual': case['nota'],
               'estado': 'SIN_EJECUTAR', 'error': ''}
        try:
            if case['esperado'] not in DECISIONS or (independent and (
                    case['id'] != f'V{i:02d}' or case['modalidad'] != 'TEXTO' or not case.get('texto', '').strip())):
                raise ValueError('Caso controlado inválido')
            original = ((ROOT / 'tools/calibracion-ia/imagenes' / case['archivo']).read_bytes()
                        if case['modalidad'] == 'IMAGEN' else case['texto'].encode('utf-8'))
            digest = sha(original)
            row['sha256_entrada'] = digest
            if case.get('sha256') and case['sha256'] != digest:
                raise ValueError('Huella del manifiesto no coincide')
            if comparison is not None:
                b = comparison[case['id']]
                if b[4] != 'COMPLETADA' or b[3] != case['esperado'] or (case['modalidad'] == 'TEXTO' and b[0] != digest):
                    raise ValueError('Referencia histórica no corresponde a esta entrada')
                row.update(v2=b[1], v3=b[2])
            else:
                row.update(v2='NO_DISPONIBLE', v3='NO_DISPONIBLE')
            if case['modalidad'] == 'IMAGEN':
                row['estado'] = 'NO_SOPORTADO_IMAGEN'
            else:
                row['_texto'] = case['texto']
        except (OSError, KeyError, ValueError):
            row.update(estado='ENTRADA_NO_VALIDADA', error='Revisar fixture, huella o referencia local; caso omitido.')
        rows.append(row)
    folder = ROOT / 'target/calibracion-groq' / args.conjunto / (datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S') + '-' + uuid.uuid4().hex[:8])
    metadata = {'conjunto': args.conjunto, 'version_conjunto': p['version'], 'sha256_manifiesto': sha(manifest.read_bytes()),
                'sha256_politica': sha(policy_bytes), 'politica': 'local-contextual-v1', 'modelo_solicitado': MODEL,
                'referencia_v2_v3': reference, 'sha256_referencia': sha((ROOT / reference).read_bytes()) if reference else None,
                'ejecucion_solicitada': args.ejecutar, 'solicitudes': 0,
                'limite_solicitudes': args.limite, 'transporte': 'httpx'}
    # Retirar entradas de trabajo antes de persistir: el informe no guarda textos.
    texts = {r['caso']: r.pop('_texto') for r in rows if '_texto' in r}
    try:
        quota = Quota(args.espera_maxima) if args.ejecutar else None
        resume_report(args.reanudar, metadata, rows)
    except (OSError, ValueError, KeyError, TypeError):
        parser.error('No se pudo validar reanudación/cuota. Revisar compatibilidad del informe y lock local; sin solicitudes.')
    folder.mkdir(parents=True)
    metadata.update(cuota={'rpm': 3, 'tpm': 2000, 'espera_maxima': args.espera_maxima}, intentos=[])
    save(folder, metadata, rows)
    if args.ejecutar:
        for row in rows:
            if row['estado'] != 'SIN_EJECUTAR':
                continue
            if metadata['solicitudes'] >= args.limite:
                break
            try:
                estimated = token_reservation(policy, texts[row['caso']])
            except ValueError:
                row.update(estado='ENTRADA_NO_VALIDADA', error='Entrada sin presupuesto seguro de tokens; sin envío.')
                save(folder, metadata, rows)
                continue
            event = quota.reserve(estimated)
            if event is None:
                metadata['motivo_detencion'] = 'CUOTA_O_ESPERA_MAXIMA; pendientes reanudables'
                save(folder, metadata, rows)
                break
            metadata['solicitudes'] += 1  # Intentos, incluidos errores; nunca reintentar.
            event['caso'] = row['caso']
            metadata['intentos'].append(event)
            row.update(estado='ENVIANDO', error='Resultado todavía no registrado; no equivale a aprobación.')
            save(folder, metadata, rows)
            stop = False
            try:
                value, model, usage = request(key, policy, texts[row['caso']], quota, event)
                row.update(value)
                row.update(estado='COMPLETADA', error='', modelo_respuesta=model, uso=usage,
                           coincide_manual=value['decision_sugerida'] == row['esperado'])
            except urllib.error.HTTPError as error:
                if error.code == 429:
                    quota.limited(error.headers.get('Retry-After'))
                    metadata['reintentar_no_antes_utc'] = quota.data['bloqueado_hasta']
                row.update(estado='ERROR_PROVEEDOR',
                           error=http_error_diagnostic(error, key, texts[row['caso']], policy))
                stop = True
            except (urllib.error.URLError, TimeoutError, OSError):
                row.update(estado='ERROR_RED', error='Red o timeout; lote detenido sin reintentar.')
                stop = True
            except (ValueError, KeyError, TypeError, IndexError):
                row.update(estado='SALIDA_NO_VALIDADA', error='JSON, contrato o salida incompleta; no equivale a aprobación.')
            save(folder, metadata, rows)
            if stop:
                break
    print('Informe local:', folder)
    print('Solicitudes intentadas:', metadata['solicitudes'])


if __name__ == '__main__':
    main()
