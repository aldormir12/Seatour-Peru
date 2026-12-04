"""Preparacion local de MP3. Solo biblioteca estandar, FFprobe y FFmpeg externos."""
import argparse
import csv
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import uuid
import zipfile
from datetime import datetime, timezone

MAX_AUDIO = 100 * 1024 * 1024


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def guardar_portada(path, data):
    """Publicar completa y sin reemplazar una portada existente."""
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.portada-', delete=False) as output:
        temporal = Path(output.name)
        output.write(data)
    try:
        try:
            os.link(temporal, path)
        except FileExistsError:
            if path.is_symlink() or path.read_bytes() != data:
                raise ValueError('Ya existe otra portada; no se sobrescribe') from None
    finally:
        temporal.unlink(missing_ok=True)


def run(args):
    result = subprocess.run(args, capture_output=True, encoding='utf-8', errors='replace')
    if result.returncode:
        # No volcar salidas privadas de SSH/PostgreSQL ni argumentos con credenciales.
        raise RuntimeError('Fallo al ejecutar ' + Path(args[0]).name + '; revisa herramientas, acceso y configuracion.')
    return result.stdout


def texto(tags, nombre, limite, defecto=None):
    value = str(tags.get(nombre) or '').replace('\x00', '').strip() or defecto
    if value is not None and len(value) > limite:
        raise ValueError('Metadato demasiado largo: ' + nombre)
    return value


def limpiar_nombre(nombre):
    # Solo retirar adornos conocidos al final; conservar colaboraciones y versiones.
    sufijo = re.compile(
        r'\s*(?:[-–—]\s*copia(?:\s*\(\d+\))?|'
        r'[\(\[]\s*(?:mp3j\.cc|(?:official\s+)?(?:audio|video|music video)|'
        r'(?:audio|video)\s+oficial|lyrics?|letra(?:\s*/?\s*lyrics)?|'
        r'with\s+lyrics!?|lyric\s+video)\s*[\)\]])\s*$', re.IGNORECASE)
    anterior = None
    while anterior != nombre:
        anterior, nombre = nombre, sufijo.sub('', nombre).strip()
    return nombre


def metadatos_nombre(nombre, artista_id3=None, titulo_id3=None):
    limpio = limpiar_nombre(nombre)
    # Un guion dentro de Ne-Yo o V-RAVE no es un separador.
    partes = re.split(r'\s+[-–—]\s*|\s*[-–—]\s+', limpio)
    if len(partes) == 2 and all(p.strip() for p in partes):
        izquierda, derecha = (p.strip() for p in partes)
        # Una etiqueta existente puede confirmar un orden inverso.
        if ((titulo_id3 and titulo_id3.casefold() == izquierda.casefold()) or
                (artista_id3 and artista_id3.casefold() == derecha.casefold())):
            return derecha, izquierda
        if ((artista_id3 and artista_id3.casefold() != izquierda.casefold()) or
                (titulo_id3 and titulo_id3.casefold() != derecha.casefold())):
            return None, None
        return izquierda, derecha
    # Artista 'Titulo', con comillas explicitas, sin interpretar comas ambiguas.
    citado = re.fullmatch(r"(.+?)\s+['\u2018\u201c\"]([^'\u2019\u201d\"]+)['\u2019\u201d\"]", limpio)
    if len(partes) == 1 and citado:
        artista, titulo = citado.groups()
        if ((artista_id3 and artista_id3.casefold() != artista.casefold()) or
                (titulo_id3 and titulo_id3.casefold() != titulo.casefold())):
            return None, None
        return artista, titulo
    return None, None


def leer_online(covers, digest):
    indice = covers / 'catalogo-online.json'
    if not indice.is_file() or indice.is_symlink():
        return {}, None
    try:
        dato = json.loads(indice.read_text(encoding='utf-8')).get(digest, {})
        if dato.get('sha256') != digest or not dato.get('identificada') or dato.get('fuenteIdentificacion') != 'MusicBrainz':
            return {}, None
        nombre = dato.get('portada')
        portada = covers / str(nombre)
        if (nombre and portada.name == nombre and portada.is_file() and not portada.is_symlink()
                and sha(portada) == dato.get('portadaSha256')):
            return dato, portada
        return dato, None
    except (ValueError, OSError, TypeError, AttributeError):
        return {}, None


def metadatos_confirmados(path, covers, digest):
    config = covers.parent / 'revision-portadas.json'
    if not config.is_file():
        return {}
    if config.is_symlink():
        raise ValueError('Revision manual enlazada no permitida')
    relative = path.absolute().relative_to((covers.parent / 'inbox').absolute()).as_posix()
    dato = json.loads(config.read_text(encoding='utf-8')).get('metadatosConfirmados', {}).get(relative)
    if not dato:
        return {}
    if dato.get('sha256') != digest:
        raise ValueError('Los metadatos manuales pertenecen a otro SHA-256')
    return {campo: texto({campo: dato[campo]}, campo, 255) for campo in ('artista', 'titulo', 'album') if dato.get(campo)}


def portada_asociada(path, covers):
    """CSV explicito: nombres exactos relativos a inbox y covers, sin escapes de ruta."""
    csv_path = covers.parent / 'asociaciones-portadas.csv'
    if not csv_path.is_file():
        return None
    if csv_path.is_symlink():
        raise ValueError('CSV de portadas: enlace no permitido')
    inbox = covers.parent / 'inbox'
    relative = path.absolute().relative_to(inbox.absolute()).as_posix()
    with csv_path.open(encoding='utf-8-sig', newline='') as source:
        reader = csv.DictReader(source)
        if reader.fieldnames != ['archivo_mp3', 'portada']:
            raise ValueError('CSV de portadas: columnas invalidas')
        nombres = {r['portada'] for r in reader if r['archivo_mp3'].replace('\\', '/') == relative and r['portada']}
    if len(nombres) > 1:
        raise ValueError('CSV de portadas: asociacion ambigua para ' + relative)
    if not nombres:
        return None
    nombre = next(iter(nombres))
    destino = covers / nombre
    if (Path(nombre).is_absolute() or not destino.resolve().is_relative_to(covers.resolve())
            or destino.is_symlink() or not destino.is_file()
            or destino.suffix.lower() not in ('.jpg', '.jpeg', '.png', '.avif', '.webp')):
        raise ValueError('CSV de portadas: imagen inexistente o ruta no valida')
    return destino


def preparar(path, covers, temporal, ffprobe, ffmpeg):
    if path.is_symlink() or not 0 < path.stat().st_size <= MAX_AUDIO:
        raise ValueError('Archivo vacio, enlace o superior a 100 MB')
    metadata = json.loads(run([ffprobe, '-v', 'error', '-protocol_whitelist', 'file,pipe',
                               '-show_format', '-show_streams', '-of', 'json', str(path)]))
    formato = metadata.get('format', {})
    streams = metadata.get('streams', [])
    if formato.get('format_name') != 'mp3' or not any(s.get('codec_name') == 'mp3' and s.get('codec_type') == 'audio' for s in streams):
        raise ValueError('El archivo no contiene audio MP3 valido')
    segundos = float(formato.get('duration', 0))
    if not math.isfinite(segundos) or not 0 < segundos <= 24 * 3600:
        raise ValueError('No se pudo determinar una duracion valida')
    tags = {k.lower(): v for k, v in formato.get('tags', {}).items()}
    digest = sha(path)
    audio = temporal / (digest + '.mp3')
    shutil.copyfile(path, audio)
    if sha(audio) != digest:
        raise ValueError('El archivo cambio durante la preparacion')
    artista_id3, titulo_id3 = texto(tags, 'artist', 255), texto(tags, 'title', 255)
    artista_nombre, titulo_nombre = metadatos_nombre(path.stem, artista_id3, titulo_id3)
    # Enriquecimiento ya descargado: lectura local, nunca una consulta online aqui.
    online, portada_online = leer_online(covers, digest)
    confirmados = metadatos_confirmados(path, covers, digest)
    datos = dict(sha256=digest,
                 titulo=texto({'title': confirmados.get('titulo') or titulo_id3 or online.get('titulo') or titulo_nombre or limpiar_nombre(path.stem) or path.stem}, 'title', 255),
                 artista=texto({'artist': confirmados.get('artista') or artista_id3 or online.get('artista') or artista_nombre or 'Artista desconocido'}, 'artist', 255),
                 album=confirmados.get('album') or texto(tags, 'album', 255, online.get('album')), clasificacion=texto(tags, 'genre', 100),
                 duracionMs=round(segundos * 1000), bytes=audio.stat().st_size, portada=None)
    avisos = []
    for campo, etiqueta, inferido in (('artista', artista_id3, artista_nombre), ('titulo', titulo_id3, titulo_nombre)):
        if confirmados.get(campo):
            avisos.append('Metadato confirmado por el usuario: ' + campo)
        elif not etiqueta:
            if online.get(campo):
                avisos.append('Sin ' + campo + ' ID3; identificado por MusicBrainz (cache local)')
            elif inferido:
                avisos.append('Sin ' + campo + ' ID3; extraido del nombre del archivo')
            else:
                avisos.append('Correccion manual: ' + campo + ' no identificado en el nombre del archivo')
    cover = temporal / (digest + '-cover.jpg')
    manual = portada_asociada(path, covers)
    externa = manual or next((covers / (path.stem + ext) for ext in ('.jpg', '.jpeg', '.png')
                            if (covers / (path.stem + ext)).is_file()), None)
    if manual:
        avisos.append('Fuente de portada: asociacion CSV; imagen ' + manual.relative_to(covers).as_posix())
    if not externa and portada_online:
        externa = portada_online
        avisos.append('Fuente de portada: ' + online.get('fuente', 'cache local')
                      + ('; release ' + online['releaseMbid'] if online.get('releaseMbid') else ''))
    incrustada = next((s for s in streams if s.get('disposition', {}).get('attached_pic') == 1), None)
    if externa or incrustada:
        try:
            if externa and externa.is_symlink():
                raise ValueError('Portada externa no valida')
            source = externa or path
            command = [ffmpeg, '-v', 'error', '-nostdin', '-y', '-protocol_whitelist', 'file,pipe', '-i', str(source)]
            if not externa:
                command += ['-map', '0:' + str(incrustada['index'])]
            command += ['-frames:v', '1', '-vf', 'scale=1024:1024:force_original_aspect_ratio=decrease',
                        '-q:v', '3', '-update', '1', str(cover)]
            run(command)
            if not 0 < cover.stat().st_size <= 5 * 1024 * 1024:
                raise ValueError('Portada demasiado grande')
            portada = sha(cover) + '.jpg'
            destino = temporal / portada
            if not destino.exists():
                cover.replace(destino)
            else:
                cover.unlink()
            datos['portada'] = portada
            # El informe final debe referenciar una portada que siga existiendo
            # despues de limpiar el paquete temporal, incluidas las incrustadas.
            if not manual:
                persistida = covers / portada
                if persistida.is_symlink():
                    raise ValueError('Portada persistida enlazada')
                guardar_portada(persistida, destino.read_bytes())
                if sha(persistida) + '.jpg' != portada:
                    raise ValueError('Portada persistida con hash inesperado')
            else:
                # Solo el paquete temporal lleva el JPEG por hash. El CSV puede
                # referenciar una unica imagen compartida sin copiarla en covers.
                datos['portadaManual'] = True
        except (RuntimeError, ValueError, OSError):
            cover.unlink(missing_ok=True)
            datos['portada'] = None
            avisos.append('No se pudo extraer la portada; se importa sin portada')
    return datos, avisos


def importar(args):
    root = args.root.resolve()
    media = root / 'local-media/music'
    inbox, covers, processed = (media / n for n in ('inbox', 'covers', 'processed'))
    for directory in (inbox, covers, processed):
        directory.mkdir(parents=True, exist_ok=True)
    identificador = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8]
    informe = processed / ('informe-' + identificador + '.json')
    report = dict(fecha=datetime.now(timezone.utc).isoformat(), destino=args.server,
                  preparacion=args.prepare_only, resultados=[], correccionManual=[], duplicados=[])
    failed = False
    try:
        archivos = sorted(p for p in inbox.rglob('*') if p.suffix.lower() == '.mp3' and p.is_file())
        if not archivos:
            print('Inbox sin MP3. No se utilizo SSH ni se modifico el catalogo.')
            return 0
        ffprobe, ffmpeg = shutil.which('ffprobe'), shutil.which('ffmpeg')
        if not ffprobe or not ffmpeg:
            raise RuntimeError('Se necesitan FFprobe y FFmpeg en PATH; no se instalan ni descargan automaticamente.')
        with tempfile.TemporaryDirectory(prefix='seatour-music-') as temporary:
            temp = Path(temporary)
            payload = temp / 'payload'
            payload.mkdir()
            canciones, origenes = {}, {}
            for path in archivos:
                relative = str(path.relative_to(inbox))
                try:
                    datos, avisos = preparar(path, covers, payload, ffprobe, ffmpeg)
                    pendientes = [a for a in avisos if a.startswith('Correccion manual:')]
                    if pendientes:
                        report['correccionManual'].append(dict(archivo=relative, sha256=datos['sha256'], motivos=pendientes))
                    canciones.setdefault(datos['sha256'], datos)
                    origenes.setdefault(datos['sha256'], []).append((path, relative))
                    report['resultados'].append(dict(archivo=relative, sha256=datos['sha256'], estado='preparada',
                                                    metadatos=datos, avisos=avisos))
                except (ValueError, RuntimeError, OSError) as error:
                    report['resultados'].append(dict(archivo=relative, estado='error', detalle=str(error)))
                    failed = True
            report['duplicados'] = [dict(sha256=digest, archivos=[relative for _, relative in fuentes])
                                    for digest, fuentes in origenes.items() if len(fuentes) > 1]
            if args.prepare_only or not canciones:
                return int(failed)
            if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9.-]*', args.server) or not re.fullmatch(r'[a-z_][a-z0-9_-]*', args.user):
                raise ValueError('Servidor o usuario SSH invalido')
            if not re.fullmatch(r'/[A-Za-z0-9_/-]+', args.remote_root) or '..' in args.remote_root.split('/'):
                raise ValueError('Ruta remota invalida')
            key = Path(args.key).resolve(strict=True)
            for name in ('ssh', 'scp'):
                if not shutil.which(name):
                    raise RuntimeError('Falta ' + name + ' en PATH')
            (payload / 'manifest.json').write_text(json.dumps(list(canciones.values()), ensure_ascii=False), encoding='utf-8')
            archive = temp / 'music.zip'
            permitidos = {'manifest.json'} | {d['sha256'] + '.mp3' for d in canciones.values()} | {d['portada'] for d in canciones.values() if d['portada']}
            with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_STORED) as zipped:
                for name in sorted(permitidos):
                    zipped.write(payload / name, name)
            host = args.user + '@' + args.server
            options = ['-i', str(key), '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15']
            ssh = ['ssh', '-T', '-p', str(args.port), *options, host]
            scp = ['scp', '-P', str(args.port), *options]
            remote = '/tmp/seatour-music-' + uuid.uuid4().hex
            worker = Path(__file__).with_name('registrar.py')
            try:
                run([*scp, str(worker), host + ':' + remote + '.py'])
                run([*scp, str(archive), host + ':' + remote + '.zip'])
                command = shlex.join(['sudo', '-n', 'python3', remote + '.py', '--archive', remote + '.zip',
                                      '--sha256', sha(archive), '--project', args.project, '--root', args.remote_root])
                if getattr(args, 'plan_only', False):
                    command += ' --plan-only'
                respuesta = json.loads(run([*ssh, command]))
                if respuesta.get('error'):
                    raise RuntimeError(respuesta['error'])
                report['servidor'] = respuesta
                for dato in respuesta['resultados']:
                    digest = dato['sha256']
                    for entrada in report['resultados']:
                        if entrada.get('sha256') == digest:
                            entrada['estado'] = dato['estado']
                            if dato.get('detalle'):
                                entrada['detalle'] = dato['detalle']
                    if dato['estado'] not in ('importada', 'duplicada', 'portada_actualizada'):
                        failed = True
                        continue
                    # Los originales permanecen intactos en inbox, incluso tras importar.
            finally:
                try:
                    run([*ssh, shlex.join(['rm', '-f', '--', remote + '.zip', remote + '.py'])])
                except RuntimeError:
                    report['aviso'] = 'No se pudo limpiar el paquete temporal remoto ' + remote
        return int(failed)
    except (RuntimeError, OSError, ValueError, KeyError) as error:
        report['error'] = str(error)
        print(str(error), file=sys.stderr)
        return 1
    finally:
        informe.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf-8')
        print('Informe: ' + str(informe))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--server', required=True)
    parser.add_argument('--user', required=True)
    parser.add_argument('--key', required=True)
    parser.add_argument('--port', type=int, default=22)
    parser.add_argument('--remote-root', required=True)
    parser.add_argument('--project', default='seatour-production')
    parser.add_argument('--plan-only', action='store_true', help='Solo conciliacion remota SELECT; no importa ni copia medios persistentes')
    parser.add_argument('--prepare-only', action='store_true')
    sys.exit(importar(parser.parse_args()))
