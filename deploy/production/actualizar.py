#!/usr/bin/env python3
"""Actualización de una instalación existente. No inicializa ni recrea PostgreSQL.

El paquete contiene fuentes, nunca Compose, entorno, uploads ni datos.
Reutiliza el contrato y el entorno limpio de deploy-frontend.ps1.
"""
import argparse
import hashlib
import json
import os
import re
from pathlib import Path, PurePosixPath
import shutil
import signal
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.request
import urllib.parse

APP_ENTRIES = ('src', 'pom.xml', 'Dockerfile', '.dockerignore', 'seatour-frontend-angular')
MIGRATION = 'sql/20261125_embarcacion_imagenes_adicionales.sql'
MIGRATIONS = (MIGRATION, 'sql/20261126_tour_imagenes_adicionales.sql',
              'sql/20261126_seatour_music.sql', 'sql/20261126_music_publicaciones.sql')
SKIP = {'node_modules', 'dist', 'target', '.angular', '.git', '__pycache__'}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def tree_hash(path):
    require(not path.is_symlink(), 'Enlace inesperado en fuentes.')
    if path.is_file():
        return sha(path)
    h = hashlib.sha256()
    for entry in sorted(path.rglob('*')):
        relative = entry.relative_to(path)
        if set(relative.parts) & SKIP:
            continue
        require(not entry.is_symlink(), 'Enlace inesperado en fuentes.')
        if entry.is_file():
            h.update(str(relative).encode())
            h.update(sha(entry).encode())
    return h.hexdigest()


def extract_package(archive, destination):
    """Allowlist compartida con el empaquetador: sin enlaces ni secretos."""
    with tarfile.open(archive, 'r:gz') as tf:
        members = tf.getmembers()
        require(len(members) < 100000 and sum(m.size for m in members) < 3 * 1024**3,
                'Paquete demasiado grande.')
        seen = set()
        for member in members:
            p = PurePosixPath(member.name)
            require(p.parts and not p.is_absolute() and '..' not in p.parts and '\\' not in member.name
                    and (member.isfile() or member.isdir()), 'Entrada insegura en paquete.')
            require(p.parts[0] in APP_ENTRIES or str(p) in MIGRATIONS or
                    str(p) in ('sql', 'sql/'), 'Ruta fuera de la lista de fuentes.')
            require(not any(part.startswith('.env') or part in SKIP or
                            Path(part).suffix.lower() in ('.key', '.pem', '.pfx', '.p12', '.jks', '.keystore')
                            for part in p.parts), 'Archivo privado o generado en paquete.')
            require(str(p) not in seen, 'Entrada duplicada.')
            seen.add(str(p))
            target = destination.joinpath(*p.parts)
            if member.isdir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                with tf.extractfile(member) as source, open(target, 'xb') as output:
                    shutil.copyfileobj(source, output)
                target.chmod(member.mode & 0o777)
    for name in (*APP_ENTRIES, *MIGRATIONS):
        require((destination / name).exists(), 'Paquete incompleto: ' + name)


class Update:
    def __init__(self, project, env_file='/etc/seatour/.env.production'):
        self.root = Path(project).resolve(strict=True)
        self.env_file = Path(env_file)
        self.compose = self.root / 'compose.production.yaml'
        self.dc = ['docker', 'compose', '--env-file', str(self.env_file), '-f', str(self.compose)]
        self.privileged = False
        self.clean_env = {'PATH': os.environ.get('PATH', '/usr/bin:/bin'), 'HOME': os.environ.get('HOME', str(Path.home()))}

    def run(self, args, *, data=None, stdin=None, output=None, privileged=False):
        command = args
        if privileged or self.privileged:
            command = ['sudo', '-n', '-H', 'env', '-i', 'PATH=' + self.clean_env['PATH'], 'HOME=/root'] + args
        result = subprocess.run(command, cwd=self.root, env=self.clean_env, input=data, stdin=stdin,
                                stdout=output if output is not None else subprocess.PIPE,
                                stderr=subprocess.PIPE)
        # No revelar config, inspect, stderr ni valores del entorno privado.
        require(result.returncode == 0, 'Falló la operación: ' + ' '.join(args[:2]) +
                '. Se omitió stderr por privacidad.')
        return result.stdout if output is None else b''

    def compose_run(self, *args, **kwargs):
        return self.run(self.dc + list(args), **kwargs)

    def container(self, service):
        ids = self.compose_run('ps', '--all', '-q', service).decode().split()
        require(len(ids) == 1, 'Se requiere un contenedor existente: ' + service)
        return json.loads(self.run(['docker', 'inspect', ids[0]]))[0]

    def healthy(self, service, seconds=180):
        deadline = time.monotonic() + seconds
        while True:
            c = self.container(service)
            if c['State']['Running'] and c['State'].get('Health', {}).get('Status') == 'healthy':
                return c
            require(time.monotonic() < deadline, 'No alcanzó estado saludable: ' + service)
            time.sleep(2)

    def protected_hashes(self):
        return {str(p): self.run(['sha256sum', str(p)]).split()[0].decode()
                for p in (self.env_file, self.compose)}

    def check_protected(self):
        require(self.protected_hashes() == self.baseline_hashes, 'Cambió Compose o el entorno; detener y revisar.')
        c = self.container('postgres')
        require(c['Id'] == self.db['Id'] and c['Mounts'] == self.db['Mounts'] and
                c['State']['StartedAt'] == self.db['State']['StartedAt'] and
                c['RestartCount'] == self.db['RestartCount'], 'PostgreSQL cambió inesperadamente.')

    def configuration_differences(self, service, container):
        """Solo nombres de campos; nunca valores, argumentos, URLs ni secretos."""
        desired = self.config['services'][service]
        current = container['Config']
        host = container['HostConfig']
        image = json.loads(self.run(['docker', 'image', 'inspect', container['Image']]))[0]
        defaults = image.get('Config') or {}
        require(all(key in container for key in ('Config', 'HostConfig', 'Mounts', 'NetworkSettings')) and
                isinstance(image.get('Config'), dict) and 'Env' in current and
                'RestartPolicy' in host and
                'Networks' in container['NetworkSettings'],
                'No se pueden verificar todos los campos críticos de configuración: ' + service)
        differences = []

        def compare(field, expected, actual):
            if expected != actual:
                differences.append(field)

        def environment(entries):
            return dict(entry.split('=', 1) if '=' in entry else (entry, '') for entry in entries or [])

        expected_env = environment(defaults.get('Env'))
        expected_env.update(desired.get('environment') or {})
        actual_env = environment(current.get('Env'))
        for name in sorted(expected_env.keys() | actual_env.keys()):
            # Incluso un nombre inesperado queda oculto si no tiene formato de variable.
            label = name if re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', name) else '<nombre oculto>'
            compare('environment.' + label,
                    (name in expected_env, expected_env.get(name)), (name in actual_env, actual_env.get(name)))

        for field, key in (('command', 'Cmd'), ('entrypoint', 'Entrypoint'),
                           ('user', 'User'), ('working_dir', 'WorkingDir')):
            fallback = '' if key in ('User', 'WorkingDir') else None
            expected = desired.get(field) if desired.get(field) is not None else defaults.get(key, fallback)
            actual = current.get(key, fallback)
            if key in ('Cmd', 'Entrypoint'):
                expected, actual = expected or None, actual or None
            compare(field, expected, actual)
        restart = desired.get('restart', 'no').split(':', 1)
        compare('restart.name', restart[0], host.get('RestartPolicy', {}).get('Name'))
        compare('restart.maximum_retry_count', int(restart[1]) if len(restart) > 1 else 0,
                host.get('RestartPolicy', {}).get('MaximumRetryCount', 0))
        for field, key in (('privileged', 'Privileged'), ('read_only', 'ReadonlyRootfs')):
            compare(field, desired.get(field, False), host.get(key, False))
        compare('platform', desired.get('platform', '').split('/')[:2],
                [image.get('Os'), image.get('Architecture')]) if desired.get('platform') else None

        expected_ports = sorted((str(p['target']) + '/' + p.get('protocol', 'tcp'),
                                 p.get('host_ip', ''), str(p.get('published', '')))
                                for p in desired.get('ports', []))
        actual_ports = sorted((target, binding.get('HostIp', ''), binding.get('HostPort', ''))
                              for target, bindings in (host.get('PortBindings') or {}).items()
                              for binding in bindings or [])
        compare('ports', expected_ports, actual_ports)
        actual_mounts = {m['Destination']: m for m in container.get('Mounts', [])}
        expected_targets = set()
        for mount in desired.get('volumes', []):
            target = mount['target']
            expected_targets.add(target)
            actual = actual_mounts.get(target, {})
            source = mount.get('source')
            if mount['type'] == 'volume':
                source = self.config.get('volumes', {}).get(source, {}).get('name', source)
            # Se identifica el destino, nunca se muestran las rutas de origen.
            label = target if target in ('/app/uploads', '/var/lib/postgresql/data') else '<destino oculto>'
            for field, expected, value in (
                    ('type', mount['type'], actual.get('Type')),
                    ('source', source, actual.get('Name') if mount['type'] == 'volume' else actual.get('Source')),
                    ('read_only', mount.get('read_only', False), not actual.get('RW', True))):
                compare('volumes[' + label + '].' + field, expected, value)
        compare('volumes.destinations', expected_targets | set(defaults.get('Volumes') or {}), set(actual_mounts))

        def duration(value):
            if value is None or isinstance(value, int):
                return value
            units = {'h': 3600e9, 'm': 60e9, 's': 1e9, 'ms': 1e6, 'us': 1e3, 'ns': 1}
            parts = re.findall(r'([0-9.]+)(ms|us|ns|h|m|s)', value)
            return round(sum(float(number) * units[unit] for number, unit in parts)) if parts else value

        health = desired.get('healthcheck') or {}
        actual_health = current.get('Healthcheck') or {}
        for field, key in (('test', 'Test'), ('interval', 'Interval'), ('timeout', 'Timeout'),
                           ('start_period', 'StartPeriod'), ('start_interval', 'StartInterval'), ('retries', 'Retries')):
            if field in health:
                compare('healthcheck.' + field, duration(health[field]) if field not in ('test', 'retries') else health[field],
                        actual_health.get(key))
        if health.get('disable'):
            compare('healthcheck.disable', ['NONE'], actual_health.get('Test'))
        if not desired.get('network_mode'):
            expected_networks = {self.config.get('networks', {}).get(n, {}).get('name', n)
                                 for n in desired.get('networks', {'default': None})}
            compare('networks', expected_networks, set(container.get('NetworkSettings', {}).get('Networks', {})))
        else:
            compare('network_mode', desired['network_mode'], host.get('NetworkMode'))
        return differences

    def preflight(self):
        require(self.root != Path('/') and self.compose.is_file() and not self.compose.is_symlink(),
                'Proyecto/Compose inválidos.')
        if not os.access(self.env_file, os.R_OK):
            self.privileged = True
        try:
            self.run(['docker', 'info', '--format', '{{.ServerVersion}}'])
        except RuntimeError:
            self.privileged = True
            self.run(['docker', 'info', '--format', '{{.ServerVersion}}'])
        self.config = json.loads(self.compose_run('config', '--format', 'json'))
        require(self.config.get('name') == 'seatour-production' and
                set(self.config['services']) == {'postgres', 'backend', 'frontend'}, 'Instalación Compose inesperada.')
        for service, expected in (('backend', self.root), ('frontend', self.root / 'seatour-frontend-angular')):
            build = self.config['services'][service].get('build', {})
            require(isinstance(build, dict) and Path(build.get('context', '')).resolve() == expected
                    and build.get('dockerfile', 'Dockerfile') == 'Dockerfile', 'Contexto de build inesperado.')
        require(self.config['services']['backend']['environment'].get('SPRING_JPA_HIBERNATE_DDL_AUTO', 'update')
                in ('update', 'validate', 'none'), 'Política de esquema destructiva o no reconocida.')
        require(not any(str(v).lower() in ('create', 'create-drop') for k, v in
                        self.config['services']['backend']['environment'].items()
                        if 'DDL' in k.upper()), 'No se permite recrear el esquema.')
        self.baseline = {s: self.healthy(s, 1) for s in ('postgres', 'backend', 'frontend')}
        hash_warnings = []
        for service, c in self.baseline.items():
            labels = c['Config']['Labels']
            allowed_directories = {self.root}
            # PostgreSQL conserva su origen histórico dentro del mismo proyecto.
            # La excepción no se aplica a backend/frontend ni a otras instalaciones.
            if service == 'postgres' and self.root == Path('/home/ubuntu/seatour-release').resolve():
                allowed_directories.add(Path('/home/ubuntu/seatour').resolve())
            working_directory = Path(labels.get('com.docker.compose.project.working_dir', ''))
            require(labels.get('com.docker.compose.project') == 'seatour-production' and
                    labels.get('com.docker.compose.service') == service and
                    working_directory.is_absolute() and working_directory.resolve() in allowed_directories,
                    'Contenedor de otro proyecto/ruta.')
            if service == 'postgres':
                # Instancia persistente existente: nunca se construye ni se recrea.
                # Su identidad y capacidades se verifican abajo, sin equivalencia Compose.
                continue
            desired = self.compose_run('config', '--hash', service).decode().split()[-1]
            actual_hash = labels.get('com.docker.compose.config-hash')
            require(isinstance(actual_hash, str) and bool(actual_hash.strip()),
                    'No se puede verificar el hash Compose del contenedor: ' + service)
            try:
                fields = self.configuration_differences(service, c)
            except Exception:
                raise RuntimeError('No se pudo verificar la configuración efectiva de ' + service
                                   + '; detalles privados omitidos. No se continúa.') from None
            require(not fields, 'La configuración efectiva difiere del contenedor: ' + service
                    + '. Campos diferentes (valores ocultos): ' + ', '.join(fields))
            if desired != actual_hash:
                hash_warnings.append(service)
            if service != 'postgres':
                require(self.run(['docker', 'image', 'inspect', c['Config']['Image'], '--format', '{{.Id}}']).decode().strip()
                        == c['Image'], 'La etiqueta Docker difiere de la imagen activa: ' + service)
        self.db = self.baseline['postgres']
        volume_name = self.config.get('volumes', {}).get('postgres_data', {}).get('name')
        data_mounts = [m for m in self.db['Mounts'] if m['Destination'] == '/var/lib/postgresql/data']
        require(volume_name and len(data_mounts) == 1 and data_mounts[0]['Type'] == 'volume'
                and data_mounts[0].get('Name') == volume_name and data_mounts[0].get('RW'),
                'Volumen PostgreSQL no reconocido o no escribible.')
        mounts = [m for m in self.baseline['backend']['Mounts'] if m['Destination'] == '/app/uploads']
        require(len(mounts) == 1 and mounts[0]['Type'] == 'bind' and mounts[0]['RW'] and
                mounts[0]['Source'] == '/var/lib/seatour/uploads', 'Montaje persistente no reconocido.')
        self.uploads = Path(mounts[0]['Source'])
        require(self.run(['test', '-d', str(self.uploads)]) is not None, 'No existe uploads.')
        self.baseline_hashes = self.protected_hashes()
        database = dict(entry.split('=', 1) for entry in self.db['Config'].get('Env', []) if '=' in entry)
        self.db_command = ['docker', 'exec', '-i', self.db['Id']]
        self.db_user = database.get('POSTGRES_USER')
        self.db_name = database.get('POSTGRES_DB') or self.db_user
        require(self.db_user and self.db_name, 'No se puede identificar el usuario/base de la instancia PostgreSQL.')
        self.verify_existing_database()
        self.http_checks()
        self.check_protected()
        for service in self.baseline:
            self.healthy(service, 1)
        # Advertir únicamente después de superar todas las validaciones previas.
        for service in hash_warnings:
            print('ADVERTENCIA: hash Compose distinto en ' + service
                  + '; configuración efectiva, identidad, rutas, persistencia y salud verificadas.', flush=True)

    def verify_existing_database(self):
        """Solo lectura: identificar el destino real y comprobar capacidades antes de parar servicios."""
        backend = self.baseline['backend']
        environment = dict(e.split('=', 1) for e in backend['Config'].get('Env', []) if '=' in e)
        url = environment.get('SPRING_DATASOURCE_URL', '')
        require(url.startswith('jdbc:postgresql://'), 'No se puede verificar el destino PostgreSQL del backend.')
        parsed = urllib.parse.urlsplit(url[len('jdbc:'):])
        require(parsed.hostname and parsed.port in (None, 5432) and
                urllib.parse.unquote(parsed.path.lstrip('/')) == self.db_name,
                'El backend no apunta a la base PostgreSQL seleccionada.')
        addresses = {n.get(key) for n in self.db['NetworkSettings']['Networks'].values()
                     for key in ('IPAddress', 'GlobalIPv6Address') if n.get(key)}
        resolved = self.run(['docker', 'exec', backend['Id'], 'getent', 'hosts', parsed.hostname])
        resolved_addresses = {line.split()[0] for line in resolved.decode().splitlines() if line.split()}
        require(resolved_addresses and resolved_addresses <= addresses,
                'El destino SQL del backend no resuelve exclusivamente a la instancia PostgreSQL protegida.')
        # No se crean tablas de prueba. Se comprueban permisos y estado del servidor mediante SELECT.
        capabilities = json.loads(self.sql("""
            SELECT json_build_object(
                'database', current_database(), 'role', current_user,
                'data_directory', current_setting('data_directory'),
                'writable', NOT pg_is_in_recovery() AND current_setting('transaction_read_only') = 'off',
                'migration', has_schema_privilege(current_user, 'public', 'CREATE')
                    AND has_schema_privilege(current_user, 'public', 'USAGE')
                    AND pg_has_role(current_user, (SELECT nspowner FROM pg_namespace WHERE nspname = 'public'), 'USAGE')
                    AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                        WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
                          AND NOT pg_has_role(current_user, c.relowner, 'USAGE')),
                'backup', NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
                      AND NOT has_table_privilege(current_user, c.oid, 'SELECT')));
            """))
        data_directory = PurePosixPath(capabilities['data_directory'])
        require(PurePosixPath('/var/lib/postgresql/data') in (data_directory, *data_directory.parents),
                'Los datos PostgreSQL no están cubiertos por el volumen protegido.')
        require(capabilities['database'] == self.db_name and capabilities['role'] == self.db_user
                and all(capabilities.get(k) is True for k in ('writable', 'migration', 'backup')),
                'PostgreSQL no permite verificar conectividad, respaldo o permisos de migración.')
        # Verifica disponibilidad/compatibilidad de pg_dump; el respaldo completo obligatorio
        # permanece en su ubicación original, antes de aplicar cualquier migración.
        self.run(self.db_command + ['pg_dump', '--schema-only', '--no-owner', '-U', self.db_user,
                                   '-d', self.db_name], output=subprocess.DEVNULL)

    def sql(self, statement):
        return self.run(self.db_command + ['psql', '-X', '-v', 'ON_ERROR_STOP=1', '-At',
                                         '-U', self.db_user, '-d', self.db_name], data=statement.encode())

    def http_checks(self, require_galleries=False):
        for path in ('/healthz', '/api/tours'):
            with urllib.request.urlopen('http://127.0.0.1:8088' + path, timeout=15) as response:
                require(response.status == 200, 'Falló HTTP ' + path)
                if path == '/api/tours':
                    tours = json.load(response)
                    require(isinstance(tours, list), 'Respuesta de tours inválida.')
                    if require_galleries:
                        require(all(isinstance(t.get('imagenesAdicionales'), list) for t in tours),
                                'La API activa no devuelve las galerías de tours.')

    def music_checks(self, loaded=False):
        """Read-only checks: empty catalogue allowed before import; loaded requires media."""
        base = 'http://127.0.0.1:8088'
        def request(path, status=200, method='GET', headers=None, maximum=1024 * 1024, read_body=True):
            require(path.startswith('/api/music/') and not path.startswith('//'), 'Ruta musical inesperada.')
            req = urllib.request.Request(base + path, method=method, headers=headers or {})
            try:
                response = urllib.request.urlopen(req, timeout=20)
            except urllib.error.HTTPError as error:
                response = error
            with response:
                require(response.status == status, 'HTTP musical incorrecto: ' + path)
                require(response.geturl() == base + path, 'Redireccion musical inesperada.')
                # Content-Length describe la representación también en HEAD. No es
                # un cuerpo a descargar; tampoco se necesita el cuerpo de un 416.
                if method == 'HEAD' or not read_body:
                    return response.headers, b''
                declared = response.headers.get('Content-Length')
                require(declared is None or (declared.isdigit() and int(declared) <= maximum),
                        f'Respuesta musical demasiado grande o longitud invalida: {method} {path}; limite={maximum} bytes.')
                data = response.read(maximum + 1)
                require(len(data) <= maximum,
                        f'Respuesta musical demasiado grande: {method} {path}; limite={maximum} bytes.')
                return response.headers, data
        def document(path):
            headers, data = request(path)
            require('application/json' in headers.get('Content-Type', ''), 'Contrato JSON musical incorrecto.')
            return json.loads(data)
        genres = document('/api/music/clasificaciones')
        require(isinstance(genres, list) and all(isinstance(x, str) for x in genres), 'Clasificaciones invalidas.')
        songs, ids, page = [], set(), 0
        while True:
            result = document('/api/music/canciones?tamanio=50&pagina=' + str(page))
            require(isinstance(result, dict) and result.get('pagina') == page and result.get('tamanio') == 50
                    and type(result.get('haySiguiente')) is bool and isinstance(result.get('canciones'), list),
                    'Paginacion musical invalida.')
            for song in result['canciones']:
                require(isinstance(song, dict) and type(song.get('id')) is int and song['id'] > 0
                        and song['id'] not in ids and all(isinstance(song.get(k), str) and song[k].strip()
                        for k in ('titulo', 'artista')) and type(song.get('duracionMs')) is int
                        and song['duracionMs'] > 0, 'Cancion musical invalida.')
                ids.add(song['id'])
                songs.append(song)
            if not result['haySiguiente']:
                break
            page += 1
            require(page < 100 and bool(result['canciones']), 'Paginacion musical sin limite.')
        request('/api/music/canciones?pagina=-1', status=400)
        # With no imported media only contracts, validation and a missing resource are checked.
        if not songs:
            request('/api/music/canciones/9223372036854775807', status=404)
            require(not loaded, 'Catalogo vacio: comprobacion posterior a importacion pendiente.')
        covers = 0
        for song in songs:
            path = '/api/music/canciones/' + str(song['id'])
            require(document(path) == song, 'Detalle musical distinto al catalogo.')
            require(song.get('audioUrl') == path + '/audio', 'URL de audio inesperada.')
            headers, body = request(path + '/audio', method='HEAD', maximum=0)
            size = int(headers.get('Content-Length', '0'))
            # Coincide con MAX_AUDIO del importador; se comprueba el tamaño por HEAD.
            require(0 < size <= 100 * 1024 * 1024 and headers.get('Content-Type', '').split(';')[0] == 'audio/mpeg'
                    and headers.get('Accept-Ranges') == 'bytes' and not body, 'HEAD de audio incorrecto.')
            end = min(1023, size - 1)
            partial, body = request(path + '/audio', status=206, headers={'Range': f'bytes=0-{end}'}, maximum=1024)
            require(partial.get('Content-Range') == f'bytes 0-{end}/{size}' and len(body) == end + 1
                    and int(partial.get('Content-Length', '0')) == len(body)
                    and partial.get('Content-Type', '').split(';')[0] == 'audio/mpeg', 'Range de audio incorrecto.')
            invalid, unused = request(path + '/audio', status=416, headers={'Range': f'bytes={size}-'}, read_body=False)
            require(invalid.get('Content-Range') == f'bytes */{size}', 'Content-Range de 416 incorrecto: ' + path + '/audio')
            # HEAD 200 y Range 206 verifican existencia, MIME, tamaño y entrega de
            # bytes sin abrir un GET de la canción completa. El 416 solo usa cabeceras.
            cover = song.get('portadaUrl')
            if cover is not None:
                require(cover == path + '/portada', 'URL de portada inesperada.')
                headers, image = request(cover, maximum=5 * 1024 * 1024)
                mime = headers.get('Content-Type', '').split(';')[0]
                require((mime == 'image/jpeg' and image.startswith(b'\xff\xd8\xff'))
                        or (mime == 'image/png' and image.startswith(b'\x89PNG\r\n\x1a\n')), 'Portada invalida.')
                cover_head, unused = request(cover, method='HEAD', maximum=0)
                require(cover_head.get('Content-Type', '').split(';')[0] == mime
                        and int(cover_head.get('Content-Length', '0')) == len(image), 'HEAD de portada incorrecto.')
                covers += 1
        require(not loaded or covers == len(songs), 'Faltan portadas tras la importacion.')
        return dict(fase='posterior-importacion' if loaded else 'previa-importacion', canciones=len(songs),
                    portadas=covers, medios='verificados' if songs else 'pendientes de importar')

    def gallery_references(self, table='embarcacion_imagenes_adicionales', owner='embarcacion_id'):
        exists = self.sql(f"SELECT to_regclass('public.{table}') IS NOT NULL;").strip() == b't'
        return self.sql(f"SELECT coalesce(json_agg(x ORDER BY {owner},orden),'[]') FROM "
                        f"(SELECT {owner},orden,imagen_url FROM {table}) x;") if exists else b'[]\n'

    def music_snapshot(self):
        catalog = b'[]'
        if self.sql("SELECT to_regclass('public.music_canciones') IS NOT NULL;").strip() == b't':
            catalog = self.sql("SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY id),'[]'::jsonb) FROM music_canciones m;")
        associations = b'[]'
        if self.sql("SELECT count(*) = 2 FROM information_schema.columns WHERE table_schema='public' "
                    "AND table_name='experiencias_publicaciones' AND column_name IN "
                    "('music_cancion_id','music_inicio_segundo');").strip() == b't':
            associations = self.sql("SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY id),'[]'::jsonb) FROM "
                                    "(SELECT id,music_cancion_id,music_inicio_segundo FROM experiencias_publicaciones "
                                    "WHERE music_cancion_id IS NOT NULL OR music_inicio_segundo IS NOT NULL) m;")
        return {'catalogo': json.loads(catalog), 'asociaciones': json.loads(associations)}

    def backup_data(self, release):
        # Backend detenido: ni cargas HTTP ni tareas programadas escriben durante el respaldo.
        with open(release / 'postgres.dump', 'xb') as output:
            self.run(self.db_command + ['pg_dump', '-Fc', '--no-owner', '-U', self.db_user,
                                       '-d', self.db_name], output=output)
        with open(release / 'postgres.dump', 'rb') as source:
            self.run(self.db_command + ['pg_restore', '--list'], stdin=source)
        with open(release / 'uploads.tar.gz', 'xb') as output:
            self.run(['tar', '-czpf', '-', '-C', str(self.uploads), '.'], output=output)
        self.run(['tar', '-tzf', str(release / 'uploads.tar.gz')])
        with open(release / 'uploads.sha256', 'xb') as output:
            self.run(['find', str(self.uploads), '-type', 'f', '-exec', 'sha256sum', '{}', '+'], output=output)
        (release / 'referencias.json').write_bytes(self.sql(
            "SELECT coalesce(json_agg(x ORDER BY id),'[]') FROM (SELECT id, imagen_url FROM embarcaciones) x;"))
        (release / 'conteos.json').write_bytes(self.sql(
            "SELECT json_build_array((SELECT count(*) FROM embarcaciones),"
            "(SELECT count(*) FROM tours),(SELECT count(*) FROM reservas));"))
        (release / 'galeria.json').write_bytes(self.gallery_references())
        (release / 'tours-galeria.json').write_bytes(self.gallery_references('tour_imagenes_adicionales', 'tour_id'))
        (release / 'tours-principales.json').write_bytes(self.sql(
            "SELECT coalesce(json_agg(x ORDER BY id),'[]') FROM (SELECT id, imagen_url FROM tours) x;"))
        (release / 'music.json').write_text(json.dumps(self.music_snapshot()), encoding='utf-8')
        (release / 'checksums.json').write_text(json.dumps({name: sha(release / name)
            for name in ('postgres.dump', 'uploads.tar.gz', 'uploads.sha256', 'referencias.json', 'galeria.json', 'tours-galeria.json', 'tours-principales.json', 'music.json', 'conteos.json', 'images.tar')}))

    def verify_data(self, release):
        self.run(['sha256sum', '--check', '--status', str(release / 'uploads.sha256')])
        require(self.music_snapshot() == json.loads((release / 'music.json').read_text(encoding='utf-8')),
                'Cambió el catálogo musical o sus asociaciones existentes.')
        require(self.sql("SELECT coalesce(json_agg(x ORDER BY id),'[]') FROM "
                         "(SELECT id, imagen_url FROM embarcaciones) x;") == (release / 'referencias.json').read_bytes(),
                'Cambiaron embarcaciones o fotografías principales.')
        counts = json.loads(self.sql("SELECT json_build_array((SELECT count(*) FROM embarcaciones),"
                                    "(SELECT count(*) FROM tours),(SELECT count(*) FROM reservas));"))
        require(all(a >= b for a, b in zip(counts, json.loads((release / 'conteos.json').read_bytes()))),
                'Disminuyó el número de registros protegidos.')
        require(self.sql("SELECT to_regclass('public.embarcacion_imagenes_adicionales') IS NOT NULL;").strip() == b't',
                'No se encuentra la tabla de galería.')
        require(self.gallery_references() == (release / 'galeria.json').read_bytes(),
                'Cambiaron las referencias de fotografías adicionales existentes.')

        require(self.sql("SELECT to_regclass('public.tour_imagenes_adicionales') IS NOT NULL;").strip() == b't',
                'No se encuentra la tabla de galería de tours.')
        require(self.gallery_references('tour_imagenes_adicionales', 'tour_id') == (release / 'tours-galeria.json').read_bytes(),
                'Cambiaron las fotografías adicionales de tours existentes.')
        require(self.sql("SELECT coalesce(json_agg(x ORDER BY id),'[]') FROM (SELECT id, imagen_url FROM tours) x;")
                == (release / 'tours-principales.json').read_bytes(), 'Cambiaron tours o fotografías principales.')

    def recover_runtime(self, manifest):
        self.check_protected()
        for service in ('backend', 'frontend'):
            image = manifest['images'][service]
            self.run(['docker', 'image', 'tag', image['backup'], image['active']])
        self.compose_run('up', '-d', '--no-deps', '--no-build', '--pull', 'never', '--force-recreate', 'backend')
        self.healthy('backend')
        self.compose_run('up', '-d', '--no-deps', '--no-build', '--pull', 'never', '--force-recreate', 'frontend')
        self.healthy('frontend')
        self.check_protected()
        self.http_checks()

    def deploy(self, archive, expected_sha):
        require(sha(archive) == expected_sha, 'SHA256 del paquete no coincide.')
        version = time.strftime('%Y%m%dT%H%M%SZ', time.gmtime()) + '-' + os.urandom(4).hex()
        parent = self.root.parent / ('.' + self.root.name + '-releases')
        require(not parent.is_symlink(), 'Ruta de respaldo insegura.')
        parent.mkdir(mode=0o700, exist_ok=True)
        if os.name == 'posix':
            require(parent.stat().st_uid == os.getuid() and parent.stat().st_mode & 0o077 == 0,
                    'Respaldos requieren propietario operador y modo 700.')
        release = parent / version
        release.mkdir(mode=0o700)
        print('Respaldo y recuperación: ' + str(release), flush=True)
        candidate = release / 'candidate'
        candidate.mkdir()
        extract_package(archive, candidate)
        properties = (candidate / 'src/main/resources/application.properties').read_text(encoding='utf-8-sig')
        require(any(line.strip() == 'spring.jpa.hibernate.ddl-auto=update' for line in properties.splitlines()),
                'El paquete debe conservar la política Hibernate update de producción.')
        shutil.copyfile(archive, release / 'package.tar.gz')
        shutil.copyfile(__file__, release / 'actualizar.py')
        (release / 'RECUPERAR.txt').write_text(
            'Desde la misma cuenta operadora, si la recuperación automática se interrumpió:\n'
            'python3 ' + str(release / 'actualizar.py') + ' --project ' + str(self.root)
            + ' --recover ' + str(release) + '\n'
            'No vacía ni restaura PostgreSQL. Conserva el esquema aditivo y todos los archivos.\n'
            'postgres.dump, uploads.tar.gz y checksums.json son el respaldo coordinado de datos.\n', encoding='utf-8')
        services = []
        if any(not (self.root / n).exists() or tree_hash(self.root / n) != tree_hash(candidate / n)
               for n in APP_ENTRIES[:-1]):
            services.append('backend')
        if tree_hash(self.root / APP_ENTRIES[-1]) != tree_hash(candidate / APP_ENTRIES[-1]):
            services.append('frontend')
        manifest = {'project': str(self.root), 'env_file': str(self.env_file), 'images': {},
                    'hashes': self.baseline_hashes, 'postgres': {k: self.db[k] for k in ('Id', 'Mounts', 'RestartCount')},
                    'postgres_started': self.db['State']['StartedAt'], 'sources': [], 'state': 'preparing'}
        for service in ('backend', 'frontend'):
            c = self.baseline[service]
            tag = 'seatour-' + service + '-respaldo:' + version
            self.run(['docker', 'image', 'tag', c['Image'], tag])
            manifest['images'][service] = {'backup': tag, 'active': c['Config']['Image']}
        with open(release / 'images.tar', 'xb') as output:
            self.run(['docker', 'image', 'save'] + [i['backup'] for i in manifest['images'].values()], output=output)
        previous = release / 'previous'
        previous.mkdir()
        stopped = False
        try:
            for name in APP_ENTRIES:
                original = self.root / name
                manifest['sources'].append(name)
                self.write_manifest(release, manifest)
                if original.exists():
                    original.rename(previous / name)
                (candidate / name).rename(original)
            if services:
                print('Construyendo: ' + ', '.join(services), flush=True)
                self.compose_run('build', *services)
            self.check_protected()
            stopped = True
            self.write_manifest(release, manifest | {'state': 'stopping'})
            self.compose_run('stop', 'frontend', 'backend')
            self.backup_data(release)
            manifest['state'] = 'backed-up'
            self.write_manifest(release, manifest)
            for migration in MIGRATIONS:
                self.sql((candidate / migration).read_text(encoding='utf-8-sig'))
            # Nunca up de postgres ni down; el contenedor y volumen existentes siguen intactos.
            self.compose_run('up', '-d', '--no-deps', '--no-build', '--pull', 'never', 'backend')
            self.healthy('backend')
            # Hibernate update puede tocar CHECK existentes; reponer el contrato versionado actual.
            restrictions = self.root / 'deploy/production/restricciones-post-hibernate.sql'
            if restrictions.exists():
                self.sql(restrictions.read_text(encoding='utf-8-sig'))
            self.verify_data(release)
            self.check_protected()
            # Recrear frontend vuelve a resolver la IP del backend en Nginx.
            self.compose_run('up', '-d', '--no-deps', '--no-build', '--pull', 'never', '--force-recreate', 'frontend')
            self.healthy('frontend')
            self.http_checks(require_galleries=True)
            self.music_checks()
            self.check_protected()
            manifest['state'] = 'complete'
            self.write_manifest(release, manifest)
            print('Actualización verificada. PostgreSQL, principales y originales conservados.', flush=True)
        except BaseException:
            print('Error: recuperando fuentes e imágenes anteriores; no se restaura ni vacía la BD.', flush=True)
            try:
                self.restore_sources(release, manifest)
                if stopped:
                    self.recover_runtime(manifest)
                else:
                    for image in manifest['images'].values():
                        self.run(['docker', 'image', 'tag', image['backup'], image['active']])
                manifest['state'] = 'rolled-back'
                self.write_manifest(release, manifest)
            except BaseException:
                print('Recuperación incompleta. Ejecutar --recover con: ' + str(release), flush=True)
            raise

    @staticmethod
    def write_manifest(release, manifest):
        temporary = release / 'manifest.tmp'
        temporary.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
        temporary.replace(release / 'manifest.json')

    def restore_sources(self, release, manifest):
        for name in manifest['sources']:
            old = release / 'previous' / name
            if old.exists():
                current = self.root / name
                if current.exists():
                    failed = release / ('failed-' + name)
                    require(not failed.exists(), 'Fuentes fallidas ya conservadas; revisar recuperación.')
                    current.rename(failed)
                old.rename(current)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project', required=True)
    parser.add_argument('--env-file', default='/etc/seatour/.env.production')
    parser.add_argument('--package', type=Path)
    parser.add_argument('--sha256')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--recover', type=Path)
    parser.add_argument('--verify-music', choices=('before-import', 'loaded'))
    args = parser.parse_args()
    if args.verify_music:
        require(not args.package and not args.recover and not args.check, 'Modo de verificacion independiente.')
        print(json.dumps(Update(args.project, args.env_file).music_checks(args.verify_music == 'loaded')))
        return
    # Se usa el mismo candado que deploy-frontend.ps1 para excluir despliegues concurrentes.
    import fcntl
    os.umask(0o077)
    update = Update(args.project, args.env_file)
    lock_path = update.root / '.seatour-frontend-deploy.lock'
    require(not lock_path.is_symlink(), 'Candado inseguro.')
    with open(lock_path, 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.recover:
            release = args.recover.resolve(strict=True)
            require(release.parent == update.root.parent / ('.' + update.root.name + '-releases'), 'Respaldo fuera del proyecto.')
            manifest = json.loads((release / 'manifest.json').read_text())
            require(manifest['project'] == str(update.root) and manifest['env_file'] == str(update.env_file),
                    'El respaldo pertenece a otro proyecto/entorno.')
            # Recuperación admite backend/frontend fallidos, sin exigir salud previa.
            update.privileged = not os.access(update.env_file, os.R_OK)
            try:
                update.run(['docker', 'info', '--format', '{{.ServerVersion}}'])
            except RuntimeError:
                update.privileged = True
            update.baseline_hashes = manifest['hashes']
            update.db = manifest['postgres'] | {'State': {'StartedAt': manifest['postgres_started']}}
            update.check_protected()
            update.restore_sources(release, manifest)
            update.run(['docker', 'image', 'load', '-i', str(release / 'images.tar')])
            update.recover_runtime(manifest)
            print('Recuperación verificada; base de datos y fotografías conservadas.')
        else:
            update.preflight()
            if args.check:
                print('Preflight correcto. No se modificó producción.')
            else:
                require(args.package and args.sha256, 'Se requieren --package y --sha256.')
                update.deploy(args.package.resolve(strict=True), args.sha256)


if __name__ == '__main__':
    def interrupted(_signum, _frame):
        raise KeyboardInterrupt()
    signal.signal(signal.SIGTERM, interrupted)
    try:
        main()
    except BaseException as error:
        print(str(error) if isinstance(error, RuntimeError) else type(error).__name__ + ': actualización interrumpida.', file=sys.stderr)
        sys.exit(1)
