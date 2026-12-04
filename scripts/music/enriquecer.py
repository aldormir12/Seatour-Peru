"""Enriquecimiento opcional, local y sin importacion: MusicBrainz + Cover Art Archive."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import hashlib
import json
import os
from pathlib import Path
import re
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from importar import limpiar_nombre, metadatos_nombre, sha, leer_online, guardar_portada, portada_asociada, metadatos_confirmados

MB = 'https://musicbrainz.org/ws/2/'
CAA = 'https://coverartarchive.org/release/'
MAX_IMAGE = 5 * 1024 * 1024
USER_AGENT = 'SeaTourMusic/1.1 (https://github.com/aldormir12/Seatour-Peru)'


class Transitorio(RuntimeError):
    """Pendiente de reintento, no de correccion de metadatos."""


@contextmanager
def bloqueo(path):
    # El SO libera el candado incluso si Python termina inesperadamente.
    with path.open('a+b') as archivo:
        try:
            archivo.seek(0)
            if not archivo.read(1):
                archivo.write(b'0')
                archivo.flush()
            archivo.seek(0)
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(archivo.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(archivo, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise RuntimeError('Ya hay un enriquecimiento en curso; no se duplicaran consultas') from None
        try:
            yield
        finally:
            archivo.seek(0)
            if os.name == 'nt':
                msvcrt.locking(archivo.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(archivo, fcntl.LOCK_UN)


def escribir(path, data):
    temporal = path.with_suffix(path.suffix + '.tmp')
    temporal.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    temporal.replace(path)


def normalizar(value):
    value = ''.join(c for c in unicodedata.normalize('NFKD', value.casefold())
                    if not unicodedata.combining(c))
    return ' '.join(re.findall(r'[^\W_]+', value))


def creditos(record):
    return ''.join(c.get('name', c.get('artist', {}).get('name', '')) + c.get('joinphrase', '')
                   for c in record.get('artist-credit', []) if isinstance(c, dict))


def identidad(record):
    return tuple(c['artist']['id'] for c in record.get('artist-credit', []) if isinstance(c, dict))


def frase(value):
    # Escapar sintaxis Lucene; las consultas nunca se construyen como comandos.
    return '"' + re.sub(r'([+\-!(){}\[\]^"~*?:\\/|&])', r'\\\1', value) + '"'


def enlace_google(artista, titulo, album=None):
    return 'https://www.google.com/search?' + urlencode(
        {'tbm': 'isch', 'q': ' '.join(v for v in (artista, titulo, album, 'album cover')
                                    if v and v != 'Artista desconocido')})


class Cliente:
    def __init__(self, cache, user_agent):
        self.cache, self.user_agent = cache, user_agent
        cache.mkdir(parents=True, exist_ok=True)
        if not re.fullmatch(r'[^\s/]+/\S+ \(https://[^\s)]+\)', user_agent):
            raise ValueError('User-Agent debe identificar aplicacion/version y URL de contacto HTTPS')
        self.estado_path = cache / 'limites.json'
        self.limites = json.loads(self.estado_path.read_text(encoding='utf-8')) if self.estado_path.exists() else {}
        self.sin_red = False
        self.agotadas = set()
        self.ultimo_mb = None

    def aplazar(self, host, segundos):
        self.limites[host] = max(self.limites.get(host, 0), time.time() + segundos)
        escribir(self.estado_path, self.limites)

    def esperar(self, host):
        if host in self.agotadas:
            raise Transitorio('Fuente temporalmente no disponible; reintentos agotados en esta ejecucion')
        demora = max(0, self.limites.get(host, 0) - time.time())
        if demora > 60:
            raise Transitorio('Fuente en pausa por Retry-After; se conserva para la proxima ejecucion')
        if demora:
            time.sleep(demora)

    @staticmethod
    def retry_after(value):
        try:
            return max(0, float(value))
        except (TypeError, ValueError):
            try:
                return max(0, parsedate_to_datetime(value).timestamp() - time.time())
            except (TypeError, ValueError, OverflowError):
                return 0

    def obtener(self, url, imagen=False):
        parsed = urlsplit(url)
        host = parsed.hostname or ''
        if parsed.scheme != 'https' or not (host in ('musicbrainz.org', 'coverartarchive.org', 'archive.org')
                                            or host.endswith('.archive.org')):
            raise ValueError('URL de fuente no permitida')
        key = hashlib.sha256(url.encode()).hexdigest()
        path = self.cache / (key + ('.imagen' if imagen else '.json'))
        if path.is_file():
            try:
                cached = path.read_bytes() if imagen else json.loads(path.read_text(encoding='utf-8'))
                if imagen:
                    extension_imagen(cached)
                # Los exitos no caducan; solo las ausencias 404 duran siete dias.
                negativo = cached is None or (isinstance(cached, dict) and cached.get('count') == 0)
                if not negativo or time.time() - path.stat().st_mtime < 7 * 86400:
                    return cached
            except (ValueError, OSError):
                pass
        if self.sin_red:
            raise Transitorio('Red no disponible; no se repitieron intentos en esta ejecucion')
        for intento in range(4):
            self.esperar(host)
            if host == 'musicbrainz.org':
                if self.ultimo_mb is not None:
                    time.sleep(max(0, 1.1 - (time.monotonic() - self.ultimo_mb)))
                self.aplazar(host, 1.1)
                self.ultimo_mb = time.monotonic()
            try:
                with urlopen(Request(url, headers={'User-Agent': self.user_agent,
                                                  'Accept': 'image/*' if imagen else 'application/json'}), timeout=20) as response:
                    data = response.read(MAX_IMAGE + 1)
                    if len(data) > MAX_IMAGE:
                        raise ValueError('Respuesta superior a 5 MB')
                    if imagen:
                        extension_imagen(data)
                        temporal = path.with_suffix('.tmp')
                        temporal.write_bytes(data)
                        temporal.replace(path)
                        return data
                    result = json.loads(data)
                    escribir(path, result)
                    return result
            except HTTPError as error:
                codigo = error.code
                retry = self.retry_after((error.headers or {}).get('Retry-After'))
                error.close()
                if codigo == 404:
                    if not imagen:
                        escribir(path, None)
                    return None
                if codigo not in (408, 429, 500, 502, 503, 504):
                    raise RuntimeError('Fuente online respondio HTTP ' + str(codigo)) from None
                self.aplazar(host, max(retry, 2 ** (intento + 1), 60 if intento == 3 else 0))
                if intento == 3:
                    self.agotadas.add(host)
                    raise Transitorio('HTTP ' + str(codigo) + ' tras cuatro intentos; fuente en pausa') from None
            except (URLError, TimeoutError, OSError):
                self.sin_red = True
                raise Transitorio('No se pudo conectar a las fuentes online') from None


def extension_imagen(data):
    if data.startswith(b'\xff\xd8\xff'):
        return '.jpg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return '.png'
    raise ValueError('La portada no es JPEG o PNG; requiere revision')


def artistas_nombre(value):
    value = re.sub(r'[\(\[]\s*(?:ft\.?|feat\.?|featuring)\s+', ', ', value, flags=re.I)
    value = re.sub(r'[\)\]]', '', value) if '(ft' in value.lower() or ', ' in value else value
    return [p.strip() for p in re.split(r'\s+(?:ft\.?|feat\.?|featuring|&|x|and|con)\s+|,\s*', value, flags=re.I)
            if p.strip()]


def nombres_artista(value):
    # Alias explicitos: Jungkook (정국), LeeHi (이하이). No equivalencias inventadas.
    return {normalizar(v).replace(' ', '') for v in re.split(r'[\(\)]', value) if v.strip()}


def coincidencia_creditos(record, artista):
    esperados = artistas_nombre(artista)
    reales = [nombres_artista(c.get('name', '')) | nombres_artista(c.get('artist', {}).get('name', ''))
              for c in record.get('artist-credit', []) if isinstance(c, dict)]
    return bool(esperados and reales and nombres_artista(esperados[0]) & reales[0]
                and all(any(nombres_artista(e) & r for r in reales) for e in esperados))


def identificar(cliente, datos):
    artista, titulo = datos.get('artista'), datos.get('titulo')
    if not titulo:
        raise ValueError('Falta titulo; requiere revision')
    conocidos = bool(artista and artista != 'Artista desconocido')
    hipotesis = [(artista if conocidos else None, titulo)]
    if datos.get('permitirInvertido', True):
        if conocidos:
            hipotesis.append((titulo, artista))
        elif ', ' in titulo:
            cancion, autor = titulo.rsplit(', ', 1)
            hipotesis.insert(0, (autor, cancion))
    for autor, cancion in hipotesis:
        colaboracion = re.search(r'\s*[\(\[]\s*(?:ft\.?|feat\.?|featuring)\s+(.+?)[\)\]]\s*$', cancion, re.I)
        if colaboracion:
            cancion = cancion[:colaboracion.start()].strip()
            autor = (autor + ', ' + colaboracion[1]) if autor else None
        principales = artistas_nombre(autor) if autor else []
        principal = re.sub(r'\s*\(.+?\)', '', principales[0]).strip() if principales else None
        consulta = 'recording:' + frase(cancion)
        if principal:
            consulta += ' AND artist:' + frase(principal)
        respuesta = cliente.obtener(MB + 'recording?' + urlencode({'query': consulta, 'fmt': 'json', 'limit': 100})) or {}
        if respuesta.get('count', 0) > 100:
            raise ValueError('Demasiadas coincidencias; busqueda incompleta')
        exactas = [r for r in respuesta.get('recordings', []) if normalizar(r.get('title', '')) == normalizar(cancion)]
        # Sin artista, exigir que no haya homonimos de distintos artistas en la respuesta.
        if not autor and len({identidad(r) for r in exactas}) != 1:
            continue
        candidatos = [r for r in exactas if (not autor or coincidencia_creditos(r, autor))
                      and r.get('length') and datos.get('duracionMs')
                      and abs(r['length'] - datos['duracionMs']) <= max(3000, datos['duracionMs'] * .02)]
        if len({r['id'] for r in candidatos}) > 1:
            raise ValueError('Varias grabaciones compatibles; requiere revision')
        if not candidatos:
            continue
        elegido = candidatos[0]
        record = cliente.obtener(MB + 'recording/' + elegido['id'] + '?' +
                                 urlencode({'inc': 'artist-credits', 'fmt': 'json'}))
        if (not record or record.get('id') != elegido['id'] or not identidad(record)
                or identidad(record) != identidad(elegido)
                or normalizar(record.get('title', '')) != normalizar(cancion)):
            raise ValueError('La identidad de la grabacion no coincide')
        return record
    raise ValueError('Grabacion no encontrada o ambigua (artista, titulo y duracion)')


def albumes(cliente, record, album):
    # Browse paginado: el lookup de recording puede devolver releases truncados.
    releases, offset = [], 0
    while True:
        pagina = cliente.obtener(MB + 'release?' + urlencode(
            {'recording': record['id'], 'inc': 'release-groups+artist-credits',
             'fmt': 'json', 'limit': 100, 'offset': offset})) or {}
        recibidas = pagina.get('releases', [])
        releases.extend(recibidas)
        offset += len(recibidas)
        if offset >= pagina.get('release-count', 0):
            break
        if not recibidas:
            raise ValueError('Listado de ediciones incompleto')
        if offset >= 1000:
            raise ValueError('Demasiadas ediciones; revision manual necesaria')
    validas = [r for r in releases if r.get('status') == 'Official'
               and r.get('release-group', {}).get('primary-type') == 'Album'
               and not r.get('release-group', {}).get('secondary-types')
               and identidad(r) and identidad(record) and identidad(r)[0] == identidad(record)[0]
               and (not album or normalizar(r['release-group']['title']) == normalizar(album)
                    or normalizar(r['title']) == normalizar(album))]
    if len({r['release-group']['id'] for r in validas}) != 1:
        raise ValueError('Album no determinado de forma unica; no se elegira una recopilacion u otro album')
    return sorted(validas, key=lambda r: (r.get('date') or '9999', r['id']))


def buscar_portada(cliente, record, releases):
    for release in releases:
        detalle = cliente.obtener(MB + 'release/' + release['id'] + '?' +
                                  urlencode({'inc': 'recordings+artist-credits', 'fmt': 'json'})) or {}
        pertenece = any(t.get('recording', {}).get('id') == record['id']
                        for m in detalle.get('media', []) for t in m.get('tracks', []))
        if not pertenece or not identidad(detalle) or identidad(detalle)[0] != identidad(record)[0]:
            continue
        arte = cliente.obtener(CAA + release['id']) or {}
        if arte.get('release', '').rstrip('/').split('/')[-1] != release['id']:
            continue
        for imagen in arte.get('images', []):
            if imagen.get('front') and imagen.get('approved'):
                url = imagen.get('thumbnails', {}).get('500') or imagen.get('image', '')
                url = re.sub(r'^http:', 'https:', url)
                data = cliente.obtener(url, imagen=True)
                if data:
                    return release, url, data
    raise ValueError('Cover Art Archive sin portada frontal aprobada en las ediciones verificadas')


def metadatos_finales(entrada, item, covers):
    datos = dict(entrada.get('metadatos', {}))
    avisos = entrada.get('avisos', [])
    for campo in ('artista', 'titulo', 'album'):
        # Un ID3 existente no se sustituye por una respuesta online.
        inferido = any(('Sin ' + campo + ' ID3') in a or
                       ('Correccion manual: ' + campo) in a for a in avisos)
        if item.get(campo) and (not datos.get(campo) or inferido or datos.get(campo) == 'Artista desconocido'):
            datos[campo] = item[campo]
    if item.get('portada'):
        datos['portada'] = item['portada']
    if entrada.get('archivo') and entrada.get('sha256'):
        datos.update(metadatos_confirmados(covers.parent / 'inbox' / entrada['archivo'], covers, entrada['sha256']))
    return datos


def enriquecer(root, informe, user_agent):
    media = root.resolve() / 'local-media/music'
    media.mkdir(parents=True, exist_ok=True)
    with bloqueo(media / '.enriquecimiento.lock'):
        return ejecutar(root, informe, user_agent)


def ejecutar(root, informe, user_agent):
    media = root.resolve() / 'local-media/music'
    covers, processed = media / 'covers', media / 'processed'
    covers.mkdir(parents=True, exist_ok=True)
    processed.mkdir(parents=True, exist_ok=True)
    informes = [p for p in processed.glob('informe-*.json') if re.match(r'informe-\d{8}T', p.name)]
    informe = informe or next(iter(sorted(informes, reverse=True)), None)
    if not informe:
        raise ValueError('Primero genera un informe con -PrepararSolo o indica --informe')
    base = json.loads(informe.read_text(encoding='utf-8'))
    if base.get('error') or not base.get('resultados'):
        raise ValueError('El informe de preparacion tiene errores o no contiene canciones')
    entradas = base['resultados']
    cliente = Cliente(media / 'cache-online', user_agent)
    indice_path = covers / 'catalogo-online.json'
    indice = json.loads(indice_path.read_text(encoding='utf-8')) if indice_path.exists() else {}
    resultados, vistos, origenes = [], {}, {}
    for entrada in entradas:
        if not entrada.get('metadatos'):
            resultados.append(dict(entrada, identificada=False, portada=None, estado='revision_manual',
                                   motivo=entrada.get('detalle', 'Error de preparacion')))
            continue
        digest, archivo = entrada['sha256'], entrada['archivo']
        origenes.setdefault(digest, []).append(archivo)
        item = dict(archivo=archivo, sha256=digest, identificada=False, portada=None, fuente=None)
        datos = dict(entrada['metadatos'])
        original = media / 'inbox' / archivo
        source = original.resolve()
        try:
            if not source.is_relative_to((media / 'inbox').resolve()) or original.is_symlink() or sha(source) != digest:
                raise ValueError('Original ausente o distinto del informe; vuelve a ejecutar PrepararSolo')
            if digest in vistos:
                copia = dict(vistos[digest], archivo=archivo, duplicada=True)
                copia['metadatos'] = metadatos_finales(entrada, copia, covers)
                resultados.append(copia)
                continue
            anterior, portada = leer_online(covers, digest)
            item.update(anterior, archivo=archivo)
            confirmados = metadatos_confirmados(source, covers, digest)
            if confirmados:
                datos.update(confirmados)
                item.update(confirmados, identificada=True, fuenteIdentificacion='Confirmacion del usuario')
            manual = portada_asociada(source, covers)
            if manual:
                portada = manual
                item.update(portada=manual.relative_to(covers).as_posix(), portadaSha256=sha(manual),
                            fuente='Asociacion CSV', estado='encontrada')
            if not portada:
                item.update(portada=None, fuente=None)
            # Una portada local preparada ya ha sido validada y normalizada por FFmpeg.
            local = covers / str(datos.get('portada', ''))
            local_valida = (local.name == datos.get('portada') and local.is_file() and not local.is_symlink()
                            and sha(local) + '.jpg' == local.name)
            if portada:
                item.update(estado='encontrada', reutilizada=True)
            elif local_valida:
                item.update(portada=local.name, portadaSha256=sha(local), fuente='Local (externa o incrustada)')
            if not portada:
                if datos.get('artista') == 'Artista desconocido':
                    artista, titulo = metadatos_nombre(source.stem)
                    datos.update(artista=artista or 'Artista desconocido', titulo=titulo or limpiar_nombre(source.stem))
                avisos = entrada.get('avisos', [])
                if avisos:
                    datos['permitirInvertido'] = all(any(('Sin ' + c + ' ID3') in a or
                        ('Correccion manual: ' + c) in a for a in avisos) for c in ('artista', 'titulo'))
                record = anterior.get('grabacion') or identificar(cliente, datos)
                item.update(identificada=True, artista=creditos(record), titulo=record['title'],
                            recordingMbid=record['id'], fuenteIdentificacion='MusicBrainz', grabacion=record)
                # Guardar cada etapa; una portada ausente no borra la identificacion.
                indice[digest] = dict(item, estado='identificada')
                escribir(indice_path, indice)
                if not local_valida:
                    releases = albumes(cliente, record, anterior.get('album') or datos.get('album'))
                    item['album'] = releases[0]['release-group']['title']
                    indice[digest] = dict(item, estado='identificada')
                    escribir(indice_path, indice)
                    release, url, imagen = buscar_portada(cliente, record, releases)
                    destino = covers / (digest + extension_imagen(imagen))
                    if destino.is_symlink():
                        raise ValueError('Portada enlazada; no se sobrescribe')
                    if destino.exists() and destino.read_bytes() != imagen:
                        raise ValueError('Ya existe otra portada por hash; no se sobrescribe')
                    guardar_portada(destino, imagen)
                    item.update(portada=destino.name, fuente='Cover Art Archive', url=url,
                                releaseMbid=release['id'], releaseGroupMbid=release['release-group']['id'],
                                portadaSha256=sha(destino))
                item.update(estado='encontrada')
                indice[digest] = dict(item)
                escribir(indice_path, indice)
        except (ValueError, RuntimeError, OSError, KeyError, TypeError) as error:
            item.update(estado='pendiente_reintento' if isinstance(error, Transitorio) else 'revision_manual',
                        motivo=str(error),
                        googleImagenes=enlace_google(datos.get('artista'), datos.get('titulo'), item.get('album')),
                        googleEstado='Solo enlace manual; sin API de pago ni scraping')
        # No arrastrar avisos de errores antiguos al reutilizar un exito.
        if item['estado'] == 'encontrada':
            for campo in ('motivo', 'googleImagenes', 'googleEstado'):
                item.pop(campo, None)
        item['metadatos'] = metadatos_finales(entrada, item, covers)
        vistos[digest] = item
        resultados.append(item)
    unicas = list(vistos.values())
    errores = [r for r in resultados if not r.get('sha256')]
    resumen = dict(archivos=len(resultados), cancionesUnicas=len(unicas),
                   identificadas=sum(x['identificada'] for x in unicas),
                   portadasEncontradas=sum(bool(x.get('portada')) for x in unicas),
                   pendientes=sum(x['estado'] != 'encontrada' for x in unicas) + len(errores))
    report = dict(fecha=datetime.now(timezone.utc).isoformat(), preparacion=True,
                  informeBase=str(informe), resumen=resumen, resultados=resultados,
                  duplicados=[dict(sha256=h, archivos=nombres) for h, nombres in origenes.items() if len(nombres) > 1],
                  pendientes=[{k: v for k, v in r.items() if k != 'grabacion'} for r in resultados if r['estado'] != 'encontrada'])
    # Un solo resultado final, listo despues del segundo comando; no hay tercera preparacion.
    destino = processed / 'informe-final.json'
    escribir(destino, report)
    print(json.dumps(resumen, ensure_ascii=True))
    print('Informe final: ' + str(destino))
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--informe', type=Path)
    parser.add_argument('--user-agent', default=USER_AGENT)
    args = parser.parse_args()
    enriquecer(args.root, args.informe, args.user_agent)
