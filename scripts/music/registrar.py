"""Worker administrativo en Oracle: no reinicia servicios ni modifica publicaciones."""
import argparse
try:
    import fcntl
except ImportError:  # Solo conciliacion local en Windows; aplicar exige Linux.
    fcntl = None
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from urllib.parse import urlparse, unquote
import zipfile


def exigir(condicion, mensaje):
    if not condicion:
        raise ValueError(mensaje)


def ejecutar(args, entrada=None):
    if entrada is not None and 'psql' in args:
        entrada = 'SET standard_conforming_strings=on;\n' + entrada
    result = subprocess.run(args, input=entrada, capture_output=True, encoding='utf-8', errors='replace')
    if result.returncode:
        raise RuntimeError('Operacion administrativa fallida; detalles privados omitidos (' + Path(args[0]).name + ')')
    return result.stdout.strip()


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def entorno(container):
    return dict(v.split('=', 1) for v in container['Config']['Env'] if '=' in v)


def contenedor(proyecto, servicio):
    ids = ejecutar(['docker', 'ps', '-aq', '--filter', 'label=com.docker.compose.project=' + proyecto,
                    '--filter', 'label=com.docker.compose.service=' + servicio]).split()
    exigir(len(ids) == 1, 'Debe existir exactamente un contenedor de ' + servicio)
    data = json.loads(ejecutar(['docker', 'inspect', ids[0]]))[0]
    exigir(data['State']['Running'] and data['State'].get('Health', {}).get('Status') == 'healthy',
           'Servicio no saludable: ' + servicio)
    return data


def literal(value):
    return 'NULL' if value is None else "'" + value.replace("'", "''") + "'"


def validar(item):
    exigir(isinstance(item, dict), 'Registro musical invalido')
    exigir(re.fullmatch('[a-f0-9]{64}', item.get('sha256', '')), 'SHA256 invalido')
    for key, limit in (('titulo', 255), ('artista', 255), ('album', 255), ('clasificacion', 100)):
        value = item.get(key)
        exigir((value is None and key in ('album', 'clasificacion')) or
               (isinstance(value, str) and 0 < len(value.strip()) <= limit and '\x00' not in value), 'Metadato invalido: ' + key)
    exigir(type(item.get('bytes')) is int and 0 < item['bytes'] <= 100 * 1024 * 1024, 'Tamano MP3 invalido')
    exigir(type(item.get('duracionMs')) is int and 0 < item['duracionMs'] <= 86400000, 'Duracion invalida')
    cover = item.get('portada')
    exigir(cover is None or (isinstance(cover, str) and re.fullmatch('[a-f0-9]{64}\\.jpg', cover)), 'Portada invalida')
    exigir(type(item.get('portadaManual', False)) is bool, 'Indicador de portada manual invalido')
    exigir(not item.get('portadaManual') or cover is not None, 'Asociacion manual sin portada')


def sql_registro(item):
    """Solo la portada puede cambiar al repetir un SHA; conserva el resto del registro."""
    cover = item['portada']
    values = ','.join([literal(item['sha256']), literal(item['titulo']), literal(item['artista']), literal(item.get('album')),
                       literal(item.get('clasificacion')), str(item['duracionMs']), str(item['bytes']), literal(cover)])
    prioridad = 'true' if item.get('portadaManual', False) else 'false'
    return ("WITH nueva AS (INSERT INTO public.music_canciones "
            "(sha256,titulo,artista,album,clasificacion,duracion_ms,bytes,archivo_portada,activa,importada_en) VALUES ("
            + values + ",true,CURRENT_TIMESTAMP) ON CONFLICT (sha256) DO NOTHING RETURNING id), "
            "portada AS (UPDATE public.music_canciones SET archivo_portada=" + literal(cover)
            + " WHERE sha256=" + literal(item['sha256'])
            + " AND NOT EXISTS (SELECT 1 FROM nueva) AND " + literal(cover) + " IS NOT NULL"
            + " AND (archivo_portada IS NULL OR " + prioridad + ")"
            + " AND archivo_portada IS DISTINCT FROM " + literal(cover) + " RETURNING id) "
            "SELECT CASE WHEN EXISTS (SELECT 1 FROM nueva) THEN 'importada' "
            "WHEN EXISTS (SELECT 1 FROM portada) THEN 'portada_actualizada' ELSE 'duplicada' END;")


def planificar(items, existentes=None):
    """Pure SHA reconciliation. Unknown remote state is never reported as empty."""
    if existentes is None:
        vistos, resultados = set(), []
        for item in items:
            validar(item)
            digest = item['sha256']
            resultados.append(dict(sha256=digest, estado='duplicado_local' if digest in vistos else 'sin_verificar'))
            vistos.add(digest)
        return dict(estado='inventario-remoto-pendiente', resultados=resultados,
                    resumen=dict(sin_verificar=len(vistos), duplicado_local=len(items)-len(vistos)))
    index = {}
    for row in existentes:
        digest = row['sha256']
        exigir(digest not in index, 'Inventario remoto con SHA duplicado')
        index[digest] = row
    resultados, vistos = [], set()
    fields = {'titulo': 'titulo', 'artista': 'artista', 'album': 'album',
              'clasificacion': 'clasificacion', 'duracionMs': 'duracion_ms', 'bytes': 'bytes'}
    for item in items:
        validar(item)
        digest = item['sha256']
        if digest in vistos:
            resultados.append(dict(sha256=digest, estado='duplicado_local'))
            continue
        vistos.add(digest)
        row = index.get(digest)
        if row is None:
            resultados.append(dict(sha256=digest, estado='insertar', diferencias={}))
            continue
        exigir(all(k in row for k in (*fields.values(), 'archivo_portada', 'activa')), 'Inventario remoto incompleto')
        diferencias = {k: dict(local=item.get(k), existente=row[v]) for k, v in fields.items()
                       if item.get(k) != row[v]}
        if row['activa'] is not True:
            diferencias['activa'] = dict(local=True, existente=row['activa'])
        cover = item.get('portada')
        cambia = bool(cover and cover != row['archivo_portada'] and
                      (row['archivo_portada'] is None or item.get('portadaManual', False)))
        resultados.append(dict(sha256=digest, estado='conflicto' if diferencias else 'reutilizar',
                               diferencias=diferencias, portadaExistente=row['archivo_portada'],
                               portadaLocal=cover, actualizaraPortada=cambia and not diferencias))
    return dict(estado='conciliado', resultados=resultados,
                resumen={k: sum(x['estado'] == k for x in resultados)
                         for k in ('insertar', 'reutilizar', 'conflicto', 'duplicado_local')})


def copiar(zipped, name, destino, digest, maximum, uid, gid):
    exigir(not destino.is_symlink(), 'Destino enlazado no permitido')
    if destino.exists():
        exigir(destino.is_file() and sha(destino) == digest, 'Archivo persistente existente no coincide; no se sobrescribe')
        return
    info = zipped.getinfo(name)
    exigir(0 < info.file_size <= maximum, 'Tamano de archivo invalido')
    fd, temporal = tempfile.mkstemp(prefix='.import-', dir=destino.parent)
    try:
        with os.fdopen(fd, 'wb') as output, zipped.open(info) as source:
            shutil.copyfileobj(source, output, 1024 * 1024)
            output.flush()
            os.fsync(output.fileno())
        exigir(sha(Path(temporal)) == digest, 'El hash del archivo no coincide')
        if name.endswith('.jpg'):
            with open(temporal, 'rb') as cover:
                exigir(cover.read(3) == b'\xff\xd8\xff', 'Portada JPEG invalida')
        os.chown(temporal, uid, gid)
        os.chmod(temporal, 0o644)
        # Publicacion atomica sin sustituir archivos existentes.
        os.link(temporal, destino)
    finally:
        Path(temporal).unlink(missing_ok=True)


def aplicar(args):
    exigir(fcntl is not None and hasattr(os, 'geteuid') and os.geteuid() == 0, 'El worker requiere sudo -n para conservar propietarios del almacenamiento')
    exigir(re.fullmatch('[a-z0-9][a-z0-9_-]*', args.project), 'Proyecto invalido')
    root = args.root.resolve(strict=True)
    exigir(root != Path('/') and not args.root.is_symlink(), 'Ruta de proyecto insegura')
    exigir(not args.archive.is_symlink() and sha(args.archive) == args.sha256, 'Paquete alterado')
    lock_path = root / '.seatour-frontend-deploy.lock'
    exigir(not lock_path.is_symlink(), 'Candado inseguro')
    existed = lock_path.exists()
    with lock_path.open('a') as lock:
        if not existed and os.environ.get('SUDO_UID'):
            os.chown(lock_path, int(os.environ['SUDO_UID']), int(os.environ['SUDO_GID']))
            os.chmod(lock_path, 0o600)
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        db, backend = contenedor(args.project, 'postgres'), contenedor(args.project, 'backend')
        exigir(backend['Config']['Labels'].get('com.docker.compose.project.working_dir') == str(root), 'Backend de otra ruta')
        db_root = db['Config']['Labels'].get('com.docker.compose.project.working_dir')
        allowed = {str(root)}
        if str(root) == '/home/ubuntu/seatour-release' and args.project == 'seatour-production':
            allowed.add('/home/ubuntu/seatour')
        exigir(db_root in allowed, 'PostgreSQL de otra ruta')
        db_mounts = [m for m in db['Mounts'] if m['Destination'] == '/var/lib/postgresql/data']
        exigir(len(db_mounts) == 1 and db_mounts[0]['Type'] == 'volume' and db_mounts[0]['RW']
               and db_mounts[0].get('Name') == args.project + '_postgres_data', 'Volumen PostgreSQL inesperado')
        mounts = [m for m in backend['Mounts'] if m['Destination'] == '/app/uploads']
        exigir(len(mounts) == 1 and mounts[0]['Type'] == 'bind' and mounts[0]['RW']
               and mounts[0]['Source'] == '/var/lib/seatour/uploads', 'Almacen persistente inesperado')
        env_db, env_backend = entorno(db), entorno(backend)
        usuario = env_db.get('POSTGRES_USER', 'postgres')
        database = env_db.get('POSTGRES_DB', usuario)
        exigir(env_backend.get('SPRING_DATASOURCE_USERNAME') == usuario, 'Usuario PostgreSQL no verificado')
        url = env_backend.get('SPRING_DATASOURCE_URL', '')
        exigir(url.startswith('jdbc:postgresql://'), 'Destino PostgreSQL no verificable')
        address = urlparse(url[5:])
        exigir(address.hostname and not address.username and not address.password, 'Host PostgreSQL no verificable')
        exigir(unquote(address.path.lstrip('/')) == database and (address.port or 5432) == 5432, 'Base de datos distinta')
        redes = db['NetworkSettings']['Networks']
        ips = {str(ipaddress.ip_address(redes[n][key])) for n in redes
               if n in backend['NetworkSettings']['Networks'] for key in ('IPAddress', 'GlobalIPv6Address') if redes[n].get(key)}
        resolved = ejecutar(['docker', 'exec', backend['Id'], 'getent', 'hosts', address.hostname])
        destinos = {str(ipaddress.ip_address(line.split()[0])) for line in resolved.splitlines() if line.strip()}
        exigir(destinos and destinos <= ips, 'El backend no apunta al PostgreSQL seleccionado')
        exigir(env_backend.get('SEATOUR_MUSIC_DIRECTORIO', '/app/uploads/music') == '/app/uploads/music', 'Directorio musical inesperado')
        psql = ['docker', 'exec', '-i', db['Id'], 'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-U', usuario, '-d', database]
        exigir(ejecutar(psql, "SELECT current_database() = " + literal(database) + " AND NOT pg_is_in_recovery() AND to_regclass('public.music_canciones') IS NOT NULL;") == 't',
               'Catalogo no preparado: actualiza primero SeaTour y su migracion')
        resultados = []
        with zipfile.ZipFile(args.archive) as zipped:
            nombres = zipped.namelist()
            exigir(len(nombres) == len(set(nombres)) and 'manifest.json' in nombres, 'Paquete duplicado o sin manifiesto')
            exigir(zipped.getinfo('manifest.json').file_size <= 10 * 1024 * 1024, 'Manifiesto demasiado grande')
            items = json.loads(zipped.read('manifest.json'))
            exigir(isinstance(items, list) and 0 < len(items) <= 5000, 'Cantidad musical invalida')
            for item in items:
                validar(item)
            hashes = [item['sha256'] for item in items]
            exigir(len(set(hashes)) == len(hashes), 'Canciones duplicadas en manifiesto')
            permitidos = {'manifest.json'} | {h + '.mp3' for h in hashes} | {i['portada'] for i in items if i['portada']}
            exigir(set(nombres) == permitidos, 'Archivos inesperados en paquete')
            exigir(all(not stat.S_ISLNK(i.external_attr >> 16) and i.compress_type == zipfile.ZIP_STORED for i in zipped.infolist()), 'Enlaces o compresion inesperada')
            consulta = ("SELECT coalesce(json_agg(x), '[]') FROM (SELECT sha256,titulo,artista,album,clasificacion,"
                        "duracion_ms,bytes,archivo_portada,activa FROM public.music_canciones WHERE sha256 IN ("
                        + ','.join(literal(h) for h in hashes) + ")) x;")
            plan = planificar(items, json.loads(ejecutar(psql, consulta)))
            if getattr(args, 'plan_only', False):
                return dict(conciliacion=plan, resultados=[])
            conflictos = {x['sha256']: x for x in plan['resultados'] if x['estado'] == 'conflicto'}
            identity = ejecutar(['docker', 'exec', backend['Id'], 'id', '-u']), ejecutar(['docker', 'exec', backend['Id'], 'id', '-g'])
            uid, gid = map(int, identity)
            uploads = Path(mounts[0]['Source']).resolve(strict=True)
            music = uploads / 'music'
            for directory in (music, music / 'audio', music / 'covers'):
                exigir(not directory.is_symlink(), 'Directorio musical enlazado')
                directory.mkdir(exist_ok=True)
                os.chown(directory, uid, gid)
                os.chmod(directory, 0o755)
            necesarios = sum(i.file_size for i in zipped.infolist())
            exigir(shutil.disk_usage(music).free > necesarios + 100 * 1024 * 1024, 'Espacio persistente insuficiente')
            for item in items:
                digest = item['sha256']
                if digest in conflictos:
                    resultados.append(dict(sha256=digest, estado='conflicto', diferencias=conflictos[digest]['diferencias']))
                    continue
                try:
                    exigir(contenedor(args.project, 'postgres')['Id'] == db['Id']
                           and contenedor(args.project, 'backend')['Id'] == backend['Id'], 'Los servicios cambiaron durante la importacion')
                    audio_name = digest + '.mp3'
                    exigir(zipped.getinfo(audio_name).file_size == item['bytes'], 'Tamano MP3 no coincide')
                    copiar(zipped, audio_name, music / 'audio' / audio_name, digest, 100 * 1024 * 1024, uid, gid)
                    cover = item['portada']
                    if cover:
                        copiar(zipped, cover, music / 'covers' / cover, cover[:-4], 5 * 1024 * 1024, uid, gid)
                    # Primero imagen duradera; actualizacion limitada a la portada.
                    estado = ejecutar(psql, sql_registro(item))
                    exigir(estado in ('importada', 'duplicada', 'portada_actualizada'), 'Respuesta de importacion no verificable')
                    resultados.append(dict(sha256=digest, estado=estado))
                except (RuntimeError, ValueError, OSError) as error:
                    resultados.append(dict(sha256=digest, estado='error', detalle=str(error)))
        return dict(resultados=resultados, conciliacion=plan)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan-only', action='store_true')
    parser.add_argument('--archive', type=Path, required=True)
    parser.add_argument('--sha256', required=True)
    parser.add_argument('--project', required=True)
    parser.add_argument('--root', type=Path, required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(aplicar(args), ensure_ascii=True))
    except (RuntimeError, ValueError, OSError, KeyError, zipfile.BadZipFile) as error:
        # Contrato JSON para que el informe local conserve el diagnostico seguro.
        print(json.dumps({'error': 'Importacion bloqueada: ' + str(error)}, ensure_ascii=True))
