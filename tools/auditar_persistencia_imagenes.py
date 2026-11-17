"""Auditoría local sin UPDATE/DELETE; preparar antes de recrear y verificar después.

El modo preparar requiere los respaldos postgres.dump, host-uploads.tar.gz y
volume-uploads.tar.gz en el directorio indicado. Nunca reemplaza archivos.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tarfile
import base64
import hmac
import time
import uuid
import urllib.request


def run(*args):
    return subprocess.check_output(args, text=True, encoding='utf-8').strip()


def sql(query):
    return run('docker', 'exec', 'seatour-postgres-1', 'psql', '-U',
               'seatour_user', '-d', 'seatour_db', '-At', '-c', query)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def manifest(root):
    return {p.relative_to(root).as_posix(): sha(p.read_bytes())
            for p in sorted(root.rglob('*')) if p.is_file()}


def verificar_http():
    # Credencial efímera solo en memoria: evita login/logout y sus escrituras.
    env = json.loads(run('docker', 'inspect', 'seatour-backend-1'))[0]['Config']['Env']
    env = dict(e.split('=', 1) for e in env)
    admin_id, correo = sql("SELECT u.id,u.correo FROM usuarios u JOIN roles r ON r.id=u.rol_id WHERE r.nombre='ADMIN' AND u.activo=true ORDER BY u.id LIMIT 1").split('|')
    def b64(data):
        return base64.urlsafe_b64encode(data).rstrip(b'=')
    def encode(obj):
        return b64(json.dumps(obj, separators=(',', ':')).encode())
    now = int(time.time())
    claims = {'iss': env.get('SEATOUR_JWT_ISSUER', 'seatour'), 'sub': correo,
              'userId': int(admin_id), 'rol': 'ADMIN', 'iat': now, 'exp': now + 300, 'jti': str(uuid.uuid4())}
    message = encode({'alg': 'HS256', 'typ': 'JWT'}) + b'.' + encode(claims)
    token = (message + b'.' + b64(hmac.new(base64.b64decode(env['SEATOUR_JWT_SECRET']), message, hashlib.sha256).digest())).decode()
    paths = sql("SELECT imagen_url FROM tours WHERE imagen_url IS NOT NULL UNION SELECT imagen_url FROM embarcaciones WHERE imagen_url IS NOT NULL UNION SELECT '/api/admin/experiencias/' || publicacion_id || '/fotos/' || id FROM experiencias_fotografias ORDER BY 1").splitlines()
    results = []
    port = os.environ.get('SEATOUR_PORT', '8088')
    for path in paths:
        request = urllib.request.Request('http://localhost:' + port + path,
                                         headers={'Authorization': 'Bearer ' + token})
        with urllib.request.urlopen(request, timeout=30) as response:
            body = response.read()
            content_type = response.headers.get('Content-Type', '')
            assert response.status == 200 and content_type.startswith('image/') and body
            results.append({'ruta': path, 'estado': response.status, 'tipo': content_type, 'bytes': len(body)})
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['preparar', 'verificar'])
    parser.add_argument('backup', type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    uploads = root / 'uploads'
    backup = args.backup.resolve()
    backup.mkdir(parents=True, exist_ok=True)
    if args.mode == 'preparar' and (backup / 'preparacion.json').exists():
        raise RuntimeError('El inventario previo ya existe; usar otro directorio de respaldo')
    refs = []
    query = """SELECT 'experiencias',archivo FROM experiencias_fotografias
        UNION SELECT 'experiencias',archivo_imagen FROM experiencias_evaluaciones_ia WHERE archivo_imagen IS NOT NULL
        UNION SELECT 'tours',imagen_url FROM tours WHERE imagen_url IS NOT NULL
        UNION SELECT 'embarcaciones',imagen_url FROM embarcaciones WHERE imagen_url IS NOT NULL ORDER BY 1,2"""
    for row in sql(query).splitlines():
        category, name = row.split('|', 1)
        refs.append(category + '/' + name.rsplit('/', 1)[-1])
    hashes = {}
    for row in sql("SELECT archivo_imagen,huella_entrada FROM experiencias_evaluaciones_ia WHERE tipo='IMAGEN' ORDER BY id").splitlines():
        name, digest = row.split('|')
        hashes.setdefault(name, set()).add(digest)
    # Huellas por tabla: no exportar datos personales al informe.
    tables = sql("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").splitlines()
    db = {}
    for table in tables:
        if not table.replace('_', '').isalnum():
            raise ValueError(table)
        db[table] = sql(f'SELECT count(*),md5(coalesce(string_agg(r,chr(10) ORDER BY r),\'\')) FROM (SELECT row_to_json(t)::text r FROM "{table}" t) s')
    if args.mode == 'preparar':
        for name in ['postgres.dump', 'host-uploads.tar.gz', 'volume-uploads.tar.gz']:
            if not (backup / name).is_file() or (backup / name).stat().st_size == 0:
                raise RuntimeError('Falta respaldo: ' + name)
        before = manifest(uploads)
        added = []
        conflicts = []
        with tarfile.open(backup / 'volume-uploads.tar.gz') as archive:
            for item in archive.getmembers():
                if not item.isfile():
                    continue
                relative = Path(item.name)
                dest = (uploads / relative).resolve()
                if not dest.is_relative_to(uploads.resolve()):
                    raise ValueError('Ruta insegura en tar')
                data = archive.extractfile(item).read()
                if dest.exists():
                    if sha(dest.read_bytes()) != sha(data):
                        conflicts.append(item.name)
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                with dest.open('xb') as stream:
                    stream.write(data)
                added.append(dest.relative_to(uploads).as_posix())
        missing = [r for r in refs if not (uploads / r).is_file()]
        wanted = {h: r for r in missing for h in hashes.get(Path(r).name, set())}
        recovered = []
        # Buscar originales por contenido; el nombre original puede ser diferente.
        search_roots = [root, Path.home() / 'Downloads', Path.home() / 'Pictures']
        for search in search_roots:
            if not wanted or not search.exists():
                continue
            for directory, folders, files in os.walk(search):
                folders[:] = [f for f in folders if f not in {'.git', 'node_modules', '.angular', 'geo-deps'}]
                for name in files:
                    path = Path(directory) / name
                    if path.suffix.lower() not in {'.png', '.jpg', '.jpeg', '.webp'}:
                        continue
                    try:
                        data = path.read_bytes()
                    except OSError:
                        continue
                    digest = sha(data)
                    if digest in wanted:
                        relative = wanted.pop(digest)
                        dest = uploads / relative
                        with dest.open('xb') as stream:
                            stream.write(data)
                        recovered.append({'archivo': relative, 'original': str(path), 'sha256': digest})
        current = manifest(uploads)
        assert all(current.get(k) == v for k, v in before.items()), 'Se modificó un archivo original'
        volume_manifest = {}
        with tarfile.open(backup / 'volume-uploads.tar.gz') as archive:
            for item in archive.getmembers():
                if item.isfile():
                    volume_manifest[Path(item.name).as_posix().removeprefix('./')] = sha(archive.extractfile(item).read())
        restored = [k for k in current if k not in volume_manifest]
        report = {'referencias': refs, 'host_antes': before, 'volumen_antes': volume_manifest,
                  'archivos': current, 'agregados_desde_volumen': added, 'recuperados_para_docker': restored,
                  'recuperados_por_hash': recovered, 'conflictos': conflicts,
                  'faltantes': [r for r in refs if r not in current], 'postgres': db}
        (backup / 'preparacion.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
        print(json.dumps({k: v for k, v in report.items() if k not in {'host_antes', 'volumen_antes', 'archivos', 'postgres', 'referencias'}}, indent=2))
        if conflicts:
            raise RuntimeError('Resolver conflictos antes de desplegar')
    else:
        before = json.loads((backup / 'preparacion.json').read_text(encoding='utf-8'))
        current = manifest(uploads)
        remote = {}
        for line in run('docker', 'exec', 'seatour-backend-1', 'find', '/app/uploads', '-type', 'f', '-exec', 'sha256sum', '{}', ';').splitlines():
            digest, name = line.split(maxsplit=1)
            remote[name.removeprefix('/app/uploads/')] = digest
        changed_db = [t for t in db if db[t] != before['postgres'].get(t)]
        result = {'archivos_host': len(current), 'archivos_contenedor': len(remote),
                  'host_igual': current == before['archivos'], 'contenedor_igual': remote == before['archivos'],
                  'tablas_postgres_modificadas': changed_db,
                  'faltantes': [r for r in refs if r not in remote],
                  'hash_ia_incorrecto': [name for name, values in hashes.items()
                      if 'experiencias/' + name in remote and remote['experiencias/' + name] not in values]}
        result['http'] = verificar_http()
        (backup / 'verificacion.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
        print(json.dumps(result, indent=2))
        assert result['host_igual'] and result['contenedor_igual'] and not changed_db and not result['hash_ia_incorrecto']
        assert result['faltantes'] == before['faltantes'], 'Aparecieron referencias faltantes nuevas'


if __name__ == '__main__':
    main()
