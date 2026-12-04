#Requires -Version 5.1
<#
.SYNOPSIS
Actualiza solo el servicio frontend de la instalacion Compose existente.
.DESCRIPTION
Incluye TODO el frontend local actual, tambien cambios sin commit y public/videos.
No instala herramientas. Requiere tar/ssh/scp locales y Python 3, Docker Compose v2
y acceso Docker en Ubuntu. Usa sudo -n si el entorno privado o Docker lo requiere;
no cambia permisos, propietarios, Compose, entorno ni Nginx del host.
Conserva imagen y fuentes anteriores en un directorio privado junto al proyecto.
Si falla tras cambiar las fuentes, las restaura; si se intento activar, restaura
tambien la imagen y recrea exclusivamente frontend. No elimina los respaldos.
Una interrupcion de energia o perdida del host puede requerir recuperacion manual
con el archivo RECUPERAR.txt conservado en el respaldo remoto.
Reutiliza por defecto el servidor, usuario y rutas del despliegue anterior.
La clave privada permanece fuera del repositorio: solo se guarda su ruta.
Los parametros explicitos permiten sustituir estos valores sin editar el script.
.EXAMPLE
.\deploy-frontend.ps1 -ValidarSolo
.EXAMPLE
.\deploy-frontend.ps1
#>
[CmdletBinding()]
param(
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9.-]*$')][string]$Servidor = '144.22.189.6',
    [ValidatePattern('^[a-z_][a-z0-9_-]*$')][string]$UsuarioSsh = 'ubuntu',
    [string]$ClaveSsh = 'D:\Usuario\Descargas\ssh-key-2026-11-23.key',
    [ValidateRange(1, 65535)][int]$PuertoSsh = 22,
    [ValidatePattern('^/[A-Za-z0-9_./-]+$')][string]$RutaProyectoRemota = '/home/ubuntu/seatour-release',
    [ValidatePattern('^[A-Za-z0-9_.-]+\.ya?ml$')][string]$ArchivoCompose = 'compose.production.yaml',
    [ValidatePattern('^/[A-Za-z0-9_./-]+$')][string]$ArchivoEntorno = '/etc/seatour/.env.production',
    [ValidatePattern('^[a-z0-9][a-z0-9_-]*$')][string]$ProyectoCompose = 'seatour-production',
    [string]$UrlPublica = 'https://seatour.duckdns.org',
    [ValidateRange(30, 600)][int]$EsperaSalud = 90,
    [switch]$ValidarSolo
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$frontendName = 'seatour-frontend-angular'
$frontendPath = Join-Path $PSScriptRoot $frontendName
$release = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$temporary = Join-Path ([IO.Path]::GetTempPath()) ('seatour-frontend-' + $release)
$remoteArchive = '/tmp/seatour-frontend-' + $release + '.tar.gz'

function Invoke-Native {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw ('Fallo de {0}, codigo {1}.' -f $Executable, $LASTEXITCODE) }
}

function Quote-Posix {
    param([string]$Value)
    # Todos los argumentos remotos se citan; no se interpolan en codigo Python.
    return "'" + $Value.Replace("'", "'" + '"' + "'" + '"' + "'") + "'"
}

# Python se ejecuta en el servidor por stdin. Su salida nunca incluye inspect,
# Compose resuelto, variables privadas ni respuestas de la API.
$remotePython = @'
import base64, fcntl, hashlib, html.parser, json, os, pathlib, re, shlex, shutil
import signal, subprocess, sys, tarfile, time, urllib.parse, urllib.request

class DeployError(Exception):
    pass

class CommandError(DeployError):
    def __init__(self, message, permission=False):
        super().__init__(message)
        self.permission = permission

docker_privileged = False
phase = 'initialization'

def require(condition, message):
    if not condition:
        raise DeployError(message)

def digest(path):
    if docker_privileged and path == env_file:
        # El secreto no se lee ni copia al usuario SSH: solo retorna su hash.
        return run(['sha256sum', str(path)], privileged=True).split()[0]
    h = hashlib.sha256()
    with open(path, 'rb') as stream:
        for block in iter(lambda: stream.read(1048576), b''):
            h.update(block)
    return h.hexdigest()

def contract_digest(path):
    # Git/Windows can change CRLF without changing production configuration.
    return hashlib.sha256(path.read_text(encoding='utf-8-sig').encode('utf-8')).hexdigest()

def validate_contract_file(path, name, expected, allow_music_transition=False):
    require(path.is_file() and not path.is_symlink(), 'Missing/unsafe build configuration: ' + name)
    actual = contract_digest(path)
    if actual == expected:
        return
    # Music autorizo este archivo desde Git, no desde el workspace. Solo permitir
    # su contenido exacto y las dos exclusiones locales adicionales revisadas.
    # Dockerfile, Nginx y las demas configuraciones siguen exigiendo igualdad.
    historical = '.git\n.angular\n.vscode\nnode_modules\ndist\n.env\n.env.*\n*.log\n'
    hardened = historical.replace('dist\n', 'dist\nlocal-media\n**/*.[mM][pP]3\n')
    historical_hash = hashlib.sha256(historical.encode('utf-8')).hexdigest()
    hardened_hash = hashlib.sha256(hardened.encode('utf-8')).hexdigest()
    require(allow_music_transition and name == '.dockerignore' and
            actual == historical_hash and path.read_text(encoding='utf-8-sig') == historical and
            expected == hardened_hash,
            'Dockerfile/Nginx/build configuration differs: ' + name)
    print('Verified Music .dockerignore baseline: SHA256=' + actual +
          '; reviewed frontend package SHA256=' + expected +
          '; only added exclusions: local-media, **/*.[mM][pP]3. '
          'Existing frontend backup/rollback will retain the previous file.', flush=True)

def run(args, capture=True, privileged=False):
    # Incluso con un login SSH, Docker recibe solo PATH/HOME, sin COMPOSE_*.
    clean = {'PATH': os.environ.get('PATH', '/usr/bin:/bin'), 'HOME': os.environ['HOME']}
    elevated = privileged or (args[0] == 'docker' and docker_privileged)
    command = args
    if elevated:
        # Elegir root ANTES de limpiar el entorno; nunca sudo entre env y Docker.
        command = ['sudo', '-n', '-H', 'env', '-i', 'PATH=' + clean['PATH'], 'HOME=/root'] + args
    process = subprocess.Popen(command, env=clean, stdout=subprocess.PIPE if capture else None,
                               stderr=subprocess.PIPE if capture else None, start_new_session=True)
    try:
        out, error_output = process.communicate()
    except BaseException:
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        process.wait()
        raise
    if process.returncode:
        # Clasificar stderr sin publicarlo: config/inspect pueden contener secretos.
        detail = (error_output or b'').decode('utf-8', errors='replace').lower()
        denied = any(text in detail for text in ('permission denied', 'access denied', 'operation not permitted'))
        sudo_denied = elevated and any(text in detail for text in
            ('a password is required', 'not in the sudoers', 'not allowed to execute', 'a terminal is required', 'no tty present'))
        operation = ' '.join(args[:2])
        if args[:2] == ['docker', 'compose']:
            operation = 'docker compose ' + args[len(dc)] + ' (environment: ' + str(env_file) + ')'
        elif args[0] in ('test', 'sha256sum'):
            operation = args[0] + ' ' + args[-1]
        reason = 'command returned nonzero status; private stderr withheld'
        if sudo_denied:
            reason = 'sudo -n is not authorized for this SSH account or requires a password; no permissions were changed'
        elif denied:
            reason = 'permission denied' + (' even with sudo -n' if elevated else ' for the SSH account')
        elif args[:2] == ['test', '-f']:
            reason = 'production environment file is missing or is not a regular file, checked with sudo -n'
        elif args[:2] == ['test', '-r']:
            reason = 'production environment file is not readable even with sudo -n'
        elif 'cannot connect to the docker daemon' in detail or 'is the docker daemon running' in detail:
            reason = 'Docker daemon is unavailable'
        raise CommandError('%s failed during %s (exit %s): %s' %
                           (operation, phase, process.returncode, reason), permission=denied and not sudo_denied)
    return out.decode('utf-8').strip() if capture else ''

def prepare_access():
    global docker_privileged, phase
    phase = 'checking access to production environment ' + str(env_file)
    try:
        environment_exists = env_file.is_file()
        readable = environment_exists and os.access(env_file, os.R_OK)
    except PermissionError:
        # /etc/seatour puede tener modo 700 y el .env modo 600 para root.
        environment_exists = False
        readable = False
    if not readable:
        run(['test', '-f', str(env_file)], privileged=True)
        run(['test', '-r', str(env_file)], privileged=True)
        docker_privileged = True
        print('Protected production environment: using existing sudo -n access for Docker and environment hashes.', flush=True)
    else:
        require(environment_exists, 'Production environment file does not exist: ' + str(env_file))
    phase = 'checking Docker daemon access'
    try:
        run(['docker', 'info', '--format', '{{.ServerVersion}}'])
    except CommandError as error:
        if docker_privileged or not error.permission:
            raise
        docker_privileged = True
        run(['docker', 'info', '--format', '{{.ServerVersion}}'])
        print('Docker requires existing sudo -n access; source files remain owned by the SSH operator.', flush=True)

def error_diagnostic(error):
    if isinstance(error, DeployError):
        return str(error)
    if isinstance(error, OSError):
        path = ('; path=' + repr(error.filename)) if error.filename else ''
        # strerror y filename identifican el acceso, no el contenido del archivo.
        return '%s during %s: %s (errno=%s%s, effective_uid=%s)' % (
            type(error).__name__, phase, error.strerror or 'OS operation failed', error.errno,
            path, os.geteuid())
    return type(error).__name__ + ' during ' + phase

def inspect_container(cid):
    return json.loads(run(['docker', 'inspect', cid]))[0]

def snapshot(container):
    return {key: container[key] for key in ('Id', 'Image', 'Mounts', 'RestartCount')} | {
        'StartedAt': container['State']['StartedAt']}

def running(container):
    require(container['State']['Running'] and container['State'].get('Health', {}).get('Status') == 'healthy',
            'A required container is not running and healthy.')

def get(url):
    request = urllib.request.Request(url, headers={'Cache-Control': 'no-cache', 'Accept-Encoding': 'identity'})
    with urllib.request.urlopen(request, timeout=15) as response:
        require(response.status == 200, 'HTTP check failed.')
        require(urllib.parse.urlsplit(response.url).netloc == urllib.parse.urlsplit(url).netloc and
                urllib.parse.urlsplit(response.url).scheme == urllib.parse.urlsplit(url).scheme,
                'Unexpected HTTP redirect to another origin.')
        return response.read(), response.headers.get_content_type()

class Assets(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' and attrs.get('src'):
            self.paths.append((attrs['src'], 'script'))
        if tag == 'link' and attrs.get('rel') == 'stylesheet' and attrs.get('href'):
            self.paths.append((attrs['href'], 'style'))

def verify_http(origins, version, index_hash=None, new=False):
    for origin in origins:
        suffix = '?seatour_release=' + version
        page, mime = get(origin + '/' + suffix)
        require(mime == 'text/html', 'The entry page is not HTML.')
        if index_hash:
            require(hashlib.sha256(page).hexdigest() == index_hash, 'The served index is not the expected version.')
        api, mime = get(origin + '/api/tours' + suffix)
        require(mime == 'application/json' and isinstance(json.loads(api), list), 'API proxy check failed.')
        if new:
            text = page.decode('utf-8')
            require(re.search(r'<title>SeaTour</title>', text) and re.search(r'<html\b[^>]*\blang="es"', text),
                    'SeaTour title/language check failed.')
            assets = Assets()
            assets.feed(text)
            require(any(kind == 'script' for unused, kind in assets.paths), 'No application scripts in HTML.')
            for resource, kind in assets.paths:
                require(not urllib.parse.urlsplit(resource).netloc and not urllib.parse.urlsplit(resource).scheme,
                        'Unexpected external application asset.')
                body, asset_mime = get(urllib.parse.urljoin(origin + '/', resource) + suffix)
                allowed = ('text/javascript', 'application/javascript') if kind == 'script' else ('text/css',)
                require(asset_mime in allowed and body, 'An application asset is missing or has wrong MIME.')
            for resource, expected_mime in [('favicon.svg', 'image/svg+xml'),
                                             ('images/inicio/hero-seatour.jpg', 'image/jpeg')]:
                body, asset_mime = get(origin + '/' + resource + suffix)
                require(asset_mime == expected_mime and hashlib.sha256(body).hexdigest() ==
                        digest(front / 'public' / resource), 'Public resource hash/MIME mismatch.')

def validate_container_origin(container, service):
    # Procedencia exacta para frontend/backend. Solo postgres puede conservar
    # el par de rutas historico confirmado; no admitir mezclas ni overrides.
    labels = container.get('Config', {}).get('Labels') or {}
    expected = {
        'project': expected_project,
        'service': service,
        'working_dir': str(root),
        'config_files': str(compose_file),
    }
    label_names = {
        'project': 'com.docker.compose.project',
        'service': 'com.docker.compose.service',
        'working_dir': 'com.docker.compose.project.working_dir',
        'config_files': 'com.docker.compose.project.config_files',
    }
    found = {field: labels.get(label_names[field]) for field in expected}
    historical_postgres = (
        service == 'postgres' and expected_project == 'seatour-production' and
        str(root) == '/home/ubuntu/seatour-release' and
        str(compose_file) == '/home/ubuntu/seatour-release/compose.production.yaml' and
        found['project'] == expected_project and found['service'] == service and
        found['working_dir'] == '/home/ubuntu/seatour' and
        found['config_files'] == '/home/ubuntu/seatour/compose.production.yaml'
    )
    differences = [field for field in expected if found[field] != expected[field]]
    if differences and not historical_postgres:
        # Solo metadatos de procedencia. Nunca imprimir Config.Env ni secretos.
        details = ['%s: expected=%s, found=%s%s' %
                   (field, json.dumps(expected[field], ensure_ascii=True),
                    json.dumps(found[field], ensure_ascii=True),
                    ' [MISMATCH]' if field in differences else '') for field in expected]
        historical_hint = ('; postgres also permits the exact historical pair '
                           'working_dir=/home/ubuntu/seatour, '
                           'config_files=/home/ubuntu/seatour/compose.production.yaml') if service == 'postgres' else ''
        raise DeployError('Active container is not from the exact selected Compose file/project. '
                          'service=%s, container=%s; %s; environment_file selected=%s' %
                          (service, container.get('Id', '<unknown>'), '; '.join(details),
                           json.dumps(str(env_file), ensure_ascii=True)) + historical_hint)

def validate_postgres_mounts(container):
    # Fijar como referencia los montajes existentes, sin crear ni escoger volumenes.
    data = [mount for mount in container.get('Mounts', [])
            if mount.get('Destination') == '/var/lib/postgresql/data']
    require(len(data) == 1 and data[0].get('Type') in ('volume', 'bind') and
            data[0].get('RW') is True and bool(data[0].get('Source')),
            'PostgreSQL must retain one existing writable data mount at /var/lib/postgresql/data; '
            'no volume or permissions will be changed.')

def preflight():
    global phase
    phase = 'checking project/source paths'
    require(root.is_dir() and str(root) == project_path and root != pathlib.Path('/'), 'Invalid/canonical project path required.')
    require(front.is_dir() and not front.is_symlink() and front.stat().st_dev == root.parent.stat().st_dev,
            'Frontend must be a real directory on the same filesystem as its backup.')
    require(compose_file.is_file() and not compose_file.is_symlink(), 'Compose file missing: ' + str(compose_file))
    require(os.access(root, os.W_OK) and os.access(root.parent, os.W_OK),
            'SSH operator needs write access to project %s and backup parent %s; permissions were not changed.' % (root, root.parent))
    prepare_access()
    phase = 'validating existing Compose configuration'
    cfg = json.loads(run(dc + ['config', '--format', 'json']))
    require(cfg.get('name') == expected_project and set(cfg['services']) == {'frontend', 'backend', 'postgres'},
            'Unexpected Compose project/services. No deployment performed.')
    f = cfg['services']['frontend']
    build = f.get('build', {})
    require(isinstance(build, dict) and pathlib.Path(build.get('context', '')).resolve() == front and
            build.get('dockerfile', 'Dockerfile') == 'Dockerfile' and not build.get('args') and not build.get('target'),
            'Unexpected frontend build context/options.')
    require(f.get('platform') == 'linux/arm64' and not f.get('volumes') and not f.get('environment') and
            not f.get('command') and not f.get('entrypoint'), 'Unexpected frontend runtime configuration.')
    ports = f.get('ports', [])
    require(len(ports) == 1 and str(ports[0].get('published')) == '8088' and ports[0].get('target') == 80 and
            ports[0].get('host_ip') == '127.0.0.1', 'Frontend must retain 127.0.0.1:8088 -> 80.')
    require(cfg['services']['backend'].get('environment', {}).get('SEATOUR_PUBLIC_URL', '').rstrip('/') == public_url,
            'Public URL does not match the selected production configuration.')
    containers = {}
    for service in ('frontend', 'backend', 'postgres'):
        ids = run(dc + ['ps', '--all', '-q', service]).splitlines()
        require(len(ids) == 1, 'Expected one existing container for ' + service)
        c = inspect_container(ids[0])
        validate_container_origin(c, service)
        running(c)
        if service == 'postgres':
            validate_postgres_mounts(c)
        containers[service] = c
    expected_tag = f.get('image') or expected_project + '-frontend'
    require(containers['frontend']['Config']['Image'].removesuffix(':latest') == expected_tag.removesuffix(':latest'),
            'Active frontend image tag differs from Compose.')
    require(not containers['frontend']['Mounts'], 'Active frontend has unexpected mounts.')
    desired_hash = run(dc + ['config', '--hash', 'frontend']).split()[-1]
    require(desired_hash == containers['frontend']['Config']['Labels'].get('com.docker.compose.config-hash'),
            'Frontend service configuration has drifted. Review it before deploying.')
    for name, expected in contract.items():
        validate_contract_file(front / name, name, expected, allow_music_transition=True)
    verify_http(origins, version)
    return containers, expected_tag

def protected_unchanged(baseline):
    for service in ('backend', 'postgres'):
        ids = run(dc + ['ps', '--all', '-q', service]).splitlines()
        require(len(ids) == 1, 'Expected one protected container for ' + service)
        current = inspect_container(ids[0])
        validate_container_origin(current, service)
        running(current)
        if service == 'postgres':
            validate_postgres_mounts(current)
        require(snapshot(current) == snapshot(baseline[service]),
                'Protected service changed: ' + service + '. No attempt will be made to restart it.')

def image_index(cid):
    return run(['docker', 'exec', cid, 'sha256sum', '/usr/share/nginx/html/index.html']).split()[0]

def extract(archive, target):
    with tarfile.open(archive, 'r:gz') as tf:
        members = tf.getmembers()
        require(len(members) <= 100000 and sum(m.size for m in members) <= 2147483648, 'Archive too large.')
        seen = set()
        for m in members:
            p = pathlib.PurePosixPath(m.name)
            require(p.parts and p.parts[0] == 'seatour-frontend-angular' and not p.is_absolute() and
                    '..' not in p.parts and '\\' not in m.name and (m.isdir() or m.isfile()), 'Unsafe archive entry.')
            require(str(p) not in seen, 'Duplicate archive entry.')
            seen.add(str(p))
            require(not any(part.startswith('.env') or part in ('node_modules', '.angular', '.git', 'dist')
                            for part in p.parts), 'Private/generated files in archive.')
        # No links, devices, absolute paths or traversal remain; target is new/private.
        for m in members:
            destination = target.joinpath(*pathlib.PurePosixPath(m.name).parts)
            if m.isdir():
                destination.mkdir(parents=True, exist_ok=True)
            else:
                destination.parent.mkdir(parents=True, exist_ok=True)
                with tf.extractfile(m) as src, open(destination, 'xb') as dst:
                    shutil.copyfileobj(src, dst)
                destination.chmod(m.mode & 0o777)

def main():
    baseline, tag = preflight()
    print('Remote project, service configuration and baseline HTTP checks passed.', flush=True)
    if mode == 'preflight':
        return
    require(mode == 'deploy' and archive_path.is_file() and not archive_path.is_symlink() and
            digest(archive_path) == archive_hash, 'Transferred archive hash mismatch.')
    backup_root = root.parent / ('.' + root.name + '-frontend-releases')
    require(not backup_root.is_symlink(), 'Invalid backup directory.')
    backup_root.mkdir(mode=0o700, exist_ok=True)
    require(backup_root.stat().st_uid == os.getuid() and backup_root.stat().st_mode & 0o077 == 0,
            'Backup directory must belong to the operator with mode 700.')
    release_dir = backup_root / version
    release_dir.mkdir(mode=0o700)
    # Retener tambien el paquete dentro del respaldo privado; no dejarlo en /tmp.
    retained_archive = release_dir / 'frontend.tar.gz'
    shutil.copyfile(archive_path, retained_archive)
    require(digest(retained_archive) == archive_hash, 'Retained archive hash mismatch.')
    archive_path.unlink()
    staging = release_dir / 'staging'
    staging.mkdir()
    extract(retained_archive, staging)
    candidate = staging / 'seatour-frontend-angular'
    for name, expected in contract.items():
        # El paquete siempre debe contener exactamente el contrato local; aqui
        # nunca se admite la version historica de Music.
        validate_contract_file(candidate / name, name, expected)
    require((candidate / 'public/videos/hero-seatour.mp4').is_file(), 'Welcome video missing from package.')
    backup_tag = 'seatour-frontend-respaldo:' + version
    old_image = baseline['frontend']['Image']
    old_index = image_index(baseline['frontend']['Id'])
    run(['docker', 'image', 'tag', old_image, backup_tag])
    original_files = {str(p): digest(p) for p in (compose_file, env_file)}
    previous = release_dir / 'frontend-anterior'
    manifest = {'project': expected_project, 'compose': str(compose_file), 'environment_file': str(env_file),
                'previous_image': old_image, 'previous_tag': backup_tag, 'active_tag': tag,
                'archive_sha256': archive_hash, 'protected': {s: snapshot(baseline[s]) for s in ('backend', 'postgres')}}
    (release_dir / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    recovery_prefix = ['sudo', '-n', '-H'] if docker_privileged else []
    recovery_home = '/root' if docker_privileged else os.environ['HOME']
    recovery = ('Only if automatic recovery could not complete; inspect sources before moving anything.\n'
                'Previous sources: ' + str(previous) + '\nPrevious index SHA256: ' + old_index + '\n' +
                shlex.join(recovery_prefix + ['docker', 'image', 'tag', backup_tag, tag]) + '\n' +
                shlex.join(recovery_prefix + ['env', '-i', 'PATH=' + os.environ.get('PATH', '/usr/bin:/bin'),
                            'HOME=' + recovery_home] + dc + activate) + '\n')
    (release_dir / 'RECUPERAR.txt').write_text(recovery, encoding='utf-8')
    print('Backup retained at ' + str(release_dir), flush=True)
    moved = False
    activation_attempted = False
    try:
        front.rename(previous)
        moved = True
        candidate.rename(front)
        print('Building frontend only; existing containers remain running.', flush=True)
        run(dc + ['build', 'frontend'], capture=False)
        new_image = run(['docker', 'image', 'inspect', tag, '--format', '{{.Id}}'])
        require(all(digest(pathlib.Path(p)) == h for p, h in original_files.items()), 'Compose/environment changed during build.')
        protected_unchanged(baseline)
        activation_attempted = True
        run(dc + activate, capture=False)
        cid = run(dc + ['ps', '-q', 'frontend'])
        current = inspect_container(cid)
        running(current)
        require(current['Image'] == new_image, 'New image is not running.')
        run(['docker', 'exec', cid, 'nginx', '-t'])
        verify_http(origins, version, image_index(cid), new=True)
        video = 'public/videos/hero-seatour.mp4'
        require(run(['docker', 'exec', cid, 'sha256sum', '/usr/share/nginx/html/videos/hero-seatour.mp4']).split()[0] ==
                digest(front / video), 'Built video does not match the source.')
        protected_unchanged(baseline)
        print('SUCCESS: frontend verified; backend/PostgreSQL IDs, start times and mounts unchanged.', flush=True)
    except BaseException:
        print('Deployment failed. Restoring frontend only.', flush=True)
        try:
            if moved:
                if front.exists():
                    front.rename(release_dir / 'frontend-fallido')
                previous.rename(front)
            run(['docker', 'image', 'tag', backup_tag, tag])
            if activation_attempted:
                require(all(digest(pathlib.Path(p)) == h for p, h in original_files.items()),
                        'Compose/environment changed; automatic container recovery stopped.')
                run(dc + activate, capture=False)
            cid = run(dc + ['ps', '-q', 'frontend'])
            require(inspect_container(cid)['Image'] == old_image, 'Previous image was not restored.')
            running(inspect_container(cid))
            verify_http(origins, version + '-rollback', old_index)
            protected_unchanged(baseline)
            print('Previous frontend restored and verified. Backup: ' + str(release_dir), flush=True)
        except BaseException:
            print('RECOVERY NEEDS ATTENTION. Retained backup and instructions: ' + str(release_dir), flush=True)
            raise DeployError('Automatic frontend recovery could not be verified.') from None
        raise DeployError('Deployment failed; previous frontend restored.') from None

if __name__ == '__main__':
    try:
        mode, project_path, compose_name, environment_path, expected_project, public_url, version, archive, archive_hash, timeout, contract_json = sys.argv[1:]
        require(sys.version_info >= (3, 9), 'Python 3.9 or later is required on Ubuntu.')
        require(re.fullmatch(r'[0-9]{8}T[0-9]{6}Z-[a-f0-9]{8}', version), 'Invalid release ID.')
        root = pathlib.Path(project_path).resolve(strict=True)
        front = root / 'seatour-frontend-angular'
        compose_file = root / compose_name
        env_file = pathlib.Path(environment_path)
        archive_path = pathlib.Path(archive)
        require(str(archive_path) == '/tmp/seatour-frontend-' + version + '.tar.gz', 'Unexpected upload path.')
        contract = json.loads(base64.b64decode(contract_json).decode('utf-8'))
        parsed = urllib.parse.urlsplit(public_url)
        require(parsed.scheme == 'https' and parsed.hostname and not parsed.username and not parsed.password and
                not parsed.query and not parsed.fragment and parsed.path in ('', '/'), 'HTTPS origin required.')
        public_url = public_url.rstrip('/')
        origins = ['http://127.0.0.1:8088', public_url]
        dc = ['docker', 'compose', '--env-file', str(env_file), '-f', str(compose_file)]
        activate = ['up', '-d', '--no-deps', '--no-build', '--pull', 'never', '--force-recreate',
                    '--wait', '--wait-timeout', timeout, 'frontend']
        os.chdir(root)
        os.umask(0o077)
        # A single lock covers preflight, source swap, activation and recovery.
        lock_path = root / '.seatour-frontend-deploy.lock'
        if mode == 'deploy':
            require(not lock_path.is_symlink(), 'Unsafe deployment lock.')
            lock = open(lock_path, 'a')
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        for signum in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
            signal.signal(signum, lambda unused_sig, unused_frame: (_ for _ in ()).throw(DeployError('Deployment interrupted.')))
        main()
    except BaseException as error:
        # Only controlled diagnostics; arbitrary exceptions can contain private data.
        print('ERROR: ' + error_diagnostic(error), file=sys.stderr)
        sys.exit(1)
'@

function Invoke-Remote {
    param([string]$Mode, [string]$Hash, [string]$ContractJson)
    $encodedContract = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($ContractJson))
    $remoteArgs = @($Mode, $RutaProyectoRemota, $ArchivoCompose, $ArchivoEntorno,
        $ProyectoCompose, $UrlPublica.TrimEnd('/'), $release, $remoteArchive, $Hash,
        [string]$EsperaSalud, $encodedContract)
    $quoted = @($remoteArgs | ForEach-Object { Quote-Posix $_ })
    $remoteCommand = 'python3 - ' + ($quoted -join ' ')
    $oldEncoding = $OutputEncoding
    try {
        $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
        $remotePython | & $sshExe @sshOptions ($UsuarioSsh + '@' + $Servidor) $remoteCommand
        if ($LASTEXITCODE -ne 0) {
            if ($Mode -eq 'preflight') {
                throw "Validacion remota fallida (codigo $LASTEXITCODE). La causa y operacion concretas aparecen en ERROR arriba. No se transfirio el paquete ni se modificaron contenedores."
            }
            throw "Operacion remota fallida (codigo $LASTEXITCODE). Revise la salida y el respaldo remoto antes de reintentar."
        }
    } finally { $OutputEncoding = $oldEncoding }
}

try {
    $tarExe = (Get-Command tar -CommandType Application -ErrorAction Stop).Source
    if (-not $ValidarSolo) {
        if (-not $Servidor -or -not $ClaveSsh -or -not $RutaProyectoRemota) {
            throw 'Indique -Servidor, -ClaveSsh y -RutaProyectoRemota; o utilice -ValidarSolo sin conexion.'
        }
        if ($RutaProyectoRemota -eq '/' -or $RutaProyectoRemota -match '/\.\.?(/|$)' -or $ArchivoEntorno -match '/\.\.?(/|$)') {
            throw 'Utilice rutas remotas absolutas canonicas, sin segmentos . o ..'
        }
        $sshExe = (Get-Command ssh -CommandType Application -ErrorAction Stop).Source
        $scpExe = (Get-Command scp -CommandType Application -ErrorAction Stop).Source
        $keyPath = (Resolve-Path -LiteralPath $ClaveSsh -ErrorAction Stop).Path
        $sshOptions = @('-T', '-p', [string]$PuertoSsh, '-i', $keyPath, '-o', 'BatchMode=yes',
            '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3')
    }
    $publicOrigin = [Uri]$UrlPublica
    if (-not $publicOrigin.IsAbsoluteUri -or $publicOrigin.Scheme -ne 'https' -or $publicOrigin.UserInfo -or
        $publicOrigin.Query -or $publicOrigin.Fragment -or $publicOrigin.AbsolutePath -ne '/') {
        throw '-UrlPublica debe ser un origen HTTPS, sin ruta ni credenciales.'
    }
    # Allowlist: no checkout completo, caches, uploads ni secretos en el paquete.
    $entries = @('src', 'public', 'Dockerfile', '.dockerignore', 'nginx.conf', 'nginx-api.conf',
        'package.json', 'package-lock.json', 'angular.json', 'tsconfig.json', 'tsconfig.app.json', '.postcssrc.json')
    foreach ($entry in $entries) {
        $entryPath = Join-Path $frontendPath $entry
        if (-not (Test-Path -LiteralPath $entryPath)) { throw "Falta el archivo/directorio frontend: $entry" }
        $items = @(Get-Item -LiteralPath $entryPath -Force)
        if ($items[0].PSIsContainer) { $items += @(Get-ChildItem -LiteralPath $entryPath -Recurse -Force) }
        foreach ($item in $items) {
            if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or
                $item.Name -match '^\.env|\.(pem|key|pfx|p12|jks|keystore|log)$') {
                throw "Enlace o archivo privado inesperado en frontend: $($item.FullName)"
            }
        }
    }
    foreach ($requiredAsset in @('public/videos/hero-seatour.mp4', 'public/favicon.svg', 'public/images/inicio/hero-seatour.jpg')) {
        if (-not (Test-Path -LiteralPath (Join-Path $frontendPath $requiredAsset) -PathType Leaf)) { throw "Falta recurso: $requiredAsset" }
    }
    $contract = [ordered]@{}
    foreach ($file in @('Dockerfile', '.dockerignore', 'nginx.conf', 'nginx-api.conf', 'angular.json', 'package.json', 'package-lock.json')) {
        $text = [IO.File]::ReadAllText((Join-Path $frontendPath $file)).Replace("`r`n", "`n")
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $contract[$file] = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text)))).Replace('-', '').ToLowerInvariant() }
        finally { $sha.Dispose() }
    }
    $contractJson = ConvertTo-Json -InputObject $contract -Compress
    New-Item -ItemType Directory -Path $temporary -ErrorAction Stop | Out-Null
    $archivePath = Join-Path $temporary 'frontend.tar.gz'
    $packagePaths = @($entries | ForEach-Object { $frontendName + '/' + $_ })
    Invoke-Native $tarExe (@('-czf', $archivePath, '-C', $PSScriptRoot) + $packagePaths)
    $archiveEntries = @(Invoke-Native $tarExe @('-tzf', $archivePath))
    foreach ($archiveEntry in $archiveEntries) {
        if (-not $archiveEntry.StartsWith($frontendName + '/', [StringComparison]::Ordinal) -or
            $archiveEntry -match '(^|/)(\.\.|\.env[^/]*|node_modules|dist|\.angular|\.git)(/|$)') {
            throw "Contenido inesperado en el paquete: $archiveEntry"
        }
    }
    $archiveHash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host 'El paquete incluye TODO el frontend actual, tambien cambios locales y archivos nuevos.'
    Write-Host ('Paquete: {0:N2} MB, {1} entradas; SHA256: {2}' -f ((Get-Item $archivePath).Length / 1MB), $archiveEntries.Count, $archiveHash)
    if ($ValidarSolo) {
        Write-Host 'Validacion local correcta. No se ha usado SSH ni modificado el servidor.'
        return
    }
    Write-Host '[1/3] Validando instalacion remota existente (solo lectura)...'
    Invoke-Remote 'preflight' $archiveHash $contractJson
    Write-Host '[2/3] Transfiriendo exclusivamente el frontend...'
    $scpOptions = @('-P', [string]$PuertoSsh, '-i', $keyPath, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15')
    Invoke-Native $scpExe ($scpOptions + @($archivePath, ($UsuarioSsh + '@' + $Servidor + ':' + $remoteArchive)))
    Write-Host '[3/3] Respaldando, construyendo y verificando frontend; recuperacion automatica ante fallo...'
    Invoke-Remote 'deploy' $archiveHash $contractJson
} finally {
    # Solo elimina nuestro directorio temporal local, nunca fuentes ni respaldos.
    $expectedTemporary = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) ('seatour-frontend-' + $release)))
    $temporaryRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
    if ([IO.Path]::GetFullPath($temporary) -ne $expectedTemporary -or
        -not $expectedTemporary.StartsWith($temporaryRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta temporal inesperada; no se elimina.' }
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Recurse -Force }
}
