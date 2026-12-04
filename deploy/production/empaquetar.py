"""Paquete de las fuentes revisadas, fijadas por ruta, origen y SHA-256."""
import argparse
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import subprocess
import tarfile
import tempfile
from actualizar import APP_ENTRIES, MIGRATIONS, SKIP, extract_package, sha, require
from contrato_galerias import validate_gallery_contract

FRONTEND_ENTRIES = ('src', 'public', 'Dockerfile', '.dockerignore', 'nginx.conf', 'nginx-api.conf',
                    'package.json', 'package-lock.json', 'angular.json', 'tsconfig.json',
                    'tsconfig.app.json', '.postcssrc.json')


def allowed(name):
    p = PurePosixPath(name)
    return (bool(p.parts) and not p.is_absolute() and '..' not in p.parts and '\\' not in name
            and not name.startswith('src/test/') and not name.endswith(('.spec.ts', '.test.ts'))
            and not any(x.startswith('.env') or x in SKIP or Path(x).suffix.lower() in
                        ('.key', '.pem', '.pfx', '.p12', '.jks', '.keystore', '.mp3') for x in p.parts)
            and (name in MIGRATIONS or name in ('pom.xml', 'Dockerfile', '.dockerignore')
                 or name.startswith('src/') or any(name == 'seatour-frontend-angular/' + x
                    or name.startswith('seatour-frontend-angular/' + x + '/') for x in FRONTEND_ENTRIES)))


def contents(root, entry, commit):
    name = entry['archivo']
    require(allowed(name), 'Archivo fuera del alcance autorizado: ' + name)
    if entry['origen'] == 'git':
        mode = subprocess.check_output(['git', 'ls-tree', commit, '--', name], cwd=root).split()[0]
        require(mode in (b'100644', b'100755'), 'Entrada Git no regular.')
        return subprocess.check_output(['git', 'show', commit + ':' + name], cwd=root)
    require(entry['origen'] == 'workspace', 'Origen no autorizado.')
    path = root / name
    require(path.is_file() and not any(x.is_symlink() for x in (path, *path.parents))
            and path.resolve().is_relative_to(root.resolve()), 'Archivo local inseguro: ' + name)
    return path.read_bytes()


def source_paths(root):
    """Inventario de aplicación: nunca entorno, datos, música importada o cachés."""
    paths = set()
    for name in ('src', 'pom.xml', 'Dockerfile', '.dockerignore', *MIGRATIONS,
                 *('seatour-frontend-angular/' + n for n in FRONTEND_ENTRIES)):
        path = root / name
        require(path.exists() and not path.is_symlink(), 'Fuente requerida ausente o enlace: ' + name)
        for candidate in ([path] if path.is_file() else path.rglob('*')):
            relative = candidate.relative_to(root).as_posix()
            if set(candidate.relative_to(root).parts) & SKIP:
                continue
            if relative.startswith('src/test/') or relative.endswith(('.spec.ts', '.test.ts')):
                continue
            require(not candidate.is_symlink(), 'Enlace inesperado: ' + relative)
            if candidate.is_file():
                require(allowed(relative), 'Archivo privado o fuera de alcance: ' + relative)
                paths.add(relative)
    return paths


def package(root, output, manifest=None):
    manifest = manifest or root / 'deploy/production/autorizados-music.json'
    approval = json.loads(manifest.read_text(encoding='utf-8'))
    commit = approval['commitBase']
    require(len(commit) == 40 and all(c in '0123456789abcdef' for c in commit), 'Revision Git invalida.')
    entries = approval['archivos']
    require(entries and len({x['archivo'] for x in entries}) == len(entries), 'Lista vacia o duplicada.')
    require(not output.exists(), 'El paquete de destino ya existe.')
    if approval.get('version', 1) >= 2:
        require(all(e['origen'] == 'workspace' for e in entries),
                'La versión actual no admite sustituir fuentes por revisiones Git anteriores.')
        require({e['archivo'] for e in entries} == source_paths(root),
                'Cambió el inventario de fuentes. Revisa y actualiza explícitamente el manifiesto de la versión.')
    # Read only the explicitly listed Git paths, in one process.
    require(all(allowed(x['archivo']) for x in entries), 'Ruta fuera del alcance autorizado.')
    git_names = [x['archivo'] for x in entries if x['origen'] == 'git']
    git_blobs = {}
    if git_names:
        raw = subprocess.check_output(['git', '-c', 'core.autocrlf=false', 'archive', '--format=tar', commit, '--', *sorted({PurePosixPath(n).parts[0] for n in git_names})], cwd=root)
        with tarfile.open(fileobj=io.BytesIO(raw), mode='r:') as baseline:
            for name in git_names:
                member = baseline.getmember(name)
                require(member.isfile(), 'Entrada Git no regular.')
                git_blobs[name] = baseline.extractfile(member).read()
    # Validate everything first. No directory enumeration or implicit untracked files.
    blobs = []
    for entry in entries:
        data = git_blobs[entry['archivo']] if entry['origen'] == 'git' else contents(root, entry, commit)
        require(hashlib.sha256(data).hexdigest() == entry['sha256'],
                'Archivo cambiado desde la autorizacion: ' + entry['archivo'])
        blobs.append((entry['archivo'], data, entry.get('modo', 0o644)))
    validate_gallery_contract({name: data for name, data, mode in blobs})
    try:
        with tarfile.open(output, 'w:gz') as tf:
            for name, data, mode in blobs:
                info = tarfile.TarInfo(name)
                info.size, info.mode = len(data), mode
                tf.addfile(info, io.BytesIO(data))
        with tempfile.TemporaryDirectory() as temporary:
            extract_package(output, Path(temporary))
    except BaseException:
        output.unlink(missing_ok=True)
        raise
    return sha(output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--manifest', type=Path)
    args = parser.parse_args()
    print(package(args.root.resolve(), args.output.resolve(), args.manifest))
