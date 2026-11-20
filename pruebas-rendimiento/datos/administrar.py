"""Operaciones EXCLUSIVAS sobre seatour-perf. No admite host, BD ni volumen por CLI."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tarfile
import time
import urllib.request
import uuid

from generar import ROOT, VERSION, PASSWORD, generate, canonical, sha

PG = 'seatour-perf-postgres-1'
APP = 'seatour-perf-backend-1'
ENTRY = 'seatour-perf-entrada-1'
DB = 'seatour_perf_db'
USER = 'seatour_perf_user'
VOLUME = 'seatour_perf_uploads_data'
IMAGE = 'seatour-perf-backend:local'
LOCAL = ROOT / '.local' / 'datos'
COMPOSE = ['docker','compose','--project-directory',str(ROOT),'--env-file',str(ROOT/'.local/aislado.env'),
           '-p','seatour-perf','-f',str(ROOT/'compose.aislado.yaml')]


def run(*args, input=None):
    p = subprocess.run(args, input=input, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if p.returncode:
        # No mostrar env, contrasenas ni argumentos. La salida operativa queda local.
        LOCAL.mkdir(parents=True, exist_ok=True)
        (LOCAL/'ultimo-error.log').write_text(p.stderr+p.stdout, encoding='utf-8')
        raise RuntimeError(f'Operacion Docker rechazada/fallida ({p.returncode}); ver .local/datos/ultimo-error.log')
    return p.stdout.strip()


def inspect(kind, name):
    return json.loads(run('docker',kind,'inspect',name))[0]


def guard():
    for name, expected_volume, expected_target in [(PG,'seatour_perf_postgres_data','/var/lib/postgresql/data'),(APP,VOLUME,'/app/uploads')]:
        c = inspect('container',name)
        labels = c['Config']['Labels']
        if labels.get('com.docker.compose.project') != 'seatour-perf' or labels.get('com.seatour.environment') != 'performance-isolated':
            raise RuntimeError('Contenedor sin identidad aislada')
        mounts = c['Mounts']
        volumes = [m for m in mounts if m['Type']=='volume']
        if len(volumes)!=1 or volumes[0]['Name']!=expected_volume or volumes[0]['Destination']!=expected_target or not volumes[0]['RW']:
            raise RuntimeError('Volumen no autorizado; se prohíbe tocar recursos principales')
        if name==APP and len(mounts)!=1:
            raise RuntimeError('Bind mount adicional en backend')
        if set(c['NetworkSettings']['Networks'])!={'seatour_perf_private'} or c['HostConfig']['Privileged']:
            raise RuntimeError('Red o privilegios no permitidos')
        e = dict(item.split('=',1) for item in c['Config']['Env'])
        if name==APP:
            expected = {'SPRING_DATASOURCE_URL':'jdbc:postgresql://postgres:5432/'+DB,
                        'SPRING_DATASOURCE_USERNAME':USER, 'SEATOUR_IA_HABILITADA':'false',
                        'SEATOUR_IA_ACCIONES_AUTOMATICAS':'false','SEATOUR_IA_POLITICA_REVISADA':'false',
                        'SEATOUR_GROQ_CONTEXTUAL_HABILITADO':'false','SEATOUR_CORREO_HABILITADO':'false',
                        'OPENAI_API_KEY':'','GROQ_API_KEY':'','LIVEKIT_API_KEY':'','LIVEKIT_API_SECRET':''}
        else:
            expected = {'POSTGRES_DB':DB,'POSTGRES_USER':USER}
        if any(e.get(k)!=v for k,v in expected.items()):
            raise RuntimeError('Configuracion efectiva no aislada')
        volume = inspect('volume',expected_volume)
        if volume['Driver']!='local' or volume.get('Options') or volume['Labels'].get('com.docker.compose.project')!='seatour-perf':
            raise RuntimeError('Volumen con driver/opciones no autorizados')
    net = inspect('network','seatour_perf_private')
    if not net['Internal'] or net['EnableIPv6']:
        raise RuntimeError('La red permite salida externa')
    ref = json.loads((ROOT/'estructura-referencia.json').read_text())
    if sha((ROOT/'estructura.sql').read_bytes())!=ref['sha256']:
        raise RuntimeError('DDL de referencia modificado')
    # Se consulta SOLO el PostgreSQL aislado, nunca el principal.
    if inspect('container',PG)['State']['Running']:
        if sql('SELECT current_database() || chr(124) || current_user') != DB+'|'+USER:
            raise RuntimeError('Identidad SQL incorrecta')
        if sql((ROOT/'estructura-firma.sql').read_text())!=ref['firma_estructura']:
            raise RuntimeError('Esquema aislado distinto de la referencia')


def sql(query):
    return run('docker','exec',PG,'psql','-X','-v','ON_ERROR_STOP=1','-U',USER,'-d',DB,'-At','-c',query)


def helper(mounts, command):
    args = ['docker','run','--rm','--pull','never','--network','none','--read-only','--user','0',
            '--label','com.seatour.environment=performance-isolated']
    for mount in mounts:
        args += ['--mount',mount]
    return run(*args,'--entrypoint','sh',IMAGE,'-ceu',command)


def protected_snapshot():
    names = run('docker','ps','-a','--format','{{.Names}}').splitlines()
    result = []
    for name in ['seatour-postgres-1','seatour-backend-1','seatour-frontend-1']:
        if name in names:
            c = inspect('container',name)
            result.append(dict(nombre=name,id=c['Id'],inicio=c['State']['StartedAt'],montajes=c['Mounts']))
    return result


def archive_backup(directory):
    run('docker','exec',PG,'pg_dump','-U',USER,'-d',DB,'-Fc','-f','/tmp/seatour-perf-antes.dump')
    run('docker','cp',PG+':/tmp/seatour-perf-antes.dump',str(directory/'postgres.dump'))
    helper([f'type=volume,src={VOLUME},dst=/data,readonly',f'type=bind,src={directory},dst=/work'],
           'tar -czf /work/uploads.tar.gz -C /data .')
    with tarfile.open(directory/'uploads.tar.gz') as archive:
        files = [m for m in archive.getmembers() if m.isfile()]
        markers = [m for m in files if Path(m.name).name=='.seatour-perf-sintetico.json']
        if markers:
            marker = json.loads(archive.extractfile(markers[0]).read())
            if marker.get('version')!=VERSION or marker.get('proyecto')!='seatour-perf' or marker.get('volumen')!=VOLUME:
                raise RuntimeError('Marcador de archivos ajeno; no se restablece')
        elif files:
            raise RuntimeError('Archivos aislados sin marcador sintetico: respaldo creado, no se borran')
    hashes = {p.name:sha(p.read_bytes()) for p in directory.iterdir() if p.is_file()}
    (directory/'sha256.json').write_bytes(canonical(hashes))


def install_files(directory, restore=False):
    # Los paths son constantes Linux de un volumen previamente inspeccionado.
    # No se admite ningun nombre de volumen ni ruta de destino del usuario.
    guard()
    command = 'find /data -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +; '
    if restore:
        command += 'tar -xzf /seed/uploads.tar.gz -C /data; '
    else:
        command += 'cp -a /seed/. /data/; '
    command += 'chown -R 999:999 /data; find /data -type d -exec chmod 750 {} +; find /data -type f -exec chmod 640 {} +'
    helper([f'type=volume,src={VOLUME},dst=/data',f'type=bind,src={directory},dst=/seed,readonly'],command)


def validate_files(manifest):
    output = helper([f'type=volume,src={VOLUME},dst=/data,readonly'], 'find /data -type f -exec sha256sum {} +')
    actual = {}
    for line in output.splitlines():
        digest, path = line.split(maxsplit=1)
        actual[path.removeprefix('/data/')] = digest
    expected = {p:v['sha256'] for p,v in manifest['archivos'].items()}
    expected['.seatour-perf-sintetico.json'] = sha(canonical(manifest['marker']))
    if actual!=expected:
        raise RuntimeError('Archivos faltantes, adicionales o SHA256 incorrectos')
    rows = sql("SELECT archivo_imagen,huella_entrada FROM experiencias_evaluaciones_ia WHERE tipo='IMAGEN'")
    for line in rows.splitlines():
        name, digest = line.split('|')
        if actual.get('experiencias/'+name)!=digest:
            raise RuntimeError('Evidencia de imagen IA no coincide con el archivo')
    # El hash de contenido usa la misma longitud big-endian del servicio Java.
    from generar import huella
    photos = {}
    for line in sql('SELECT publicacion_id,archivo,posicion FROM experiencias_fotografias ORDER BY publicacion_id,posicion').splitlines():
        pid,name,pos = line.split('|')
        photos.setdefault(pid,[]).extend([name,pos])
    for line in sql("SELECT p.id,p.descripcion,e.huella_contexto FROM experiencias_evaluaciones_ia e JOIN experiencias_publicaciones p ON p.id=e.publicacion_id WHERE e.tipo='TEXTO_PUBLICACION'").splitlines():
        pid,desc,context = line.split('|')
        if sha((huella(desc,*photos[pid])+':-').encode())!=context:
            raise RuntimeError('Huella de contexto de publicacion incorrecta')


ORDER = ['roles','usuarios','categorias_tour','tours','embarcaciones','adicionales','tour_adicionales',
         'fotos_perfil','usuario_horarios_preferidos','usuario_categorias_favoritas',
         'salidas_programadas','reservas','reserva_adicionales','pagos','resenas','experiencias_publicaciones',
         'experiencias_fotografias','experiencias_comentarios','experiencias_me_gusta','experiencias_evaluaciones_ia',
         'experiencias_evaluaciones_ia_categorias','experiencias_evaluaciones_contextuales','experiencias_incidentes',
         'experiencias_denuncias','experiencias_eventos_moderacion','experiencias_ia_cola','experiencias_ia_cuota','notificaciones']


def build_sql(directory, manifest, remote):
    tables = re.findall(r'CREATE TABLE public\.(\w+) \(', (ROOT/'estructura.sql').read_text())
    if set(manifest['tablas'])-set(ORDER) or len(tables)!=35:
        raise RuntimeError('Tablas de referencia no reconocidas')
    content = """\\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout='10s';
DO $guard$ BEGIN
 IF current_database()<>'seatour_perf_db' OR current_user<>'seatour_perf_user' THEN
 RAISE EXCEPTION 'DESTINO NO AUTORIZADO'; END IF;
END $guard$;
"""
    content += 'TRUNCATE TABLE '+','.join('public.'+t for t in tables)+' RESTART IDENTITY;\n'
    for table in ORDER:
        if table in manifest['tablas']:
            if sha((directory/(table+'.copy')).read_bytes())!=manifest['copias_sha256'][table]:
                raise RuntimeError('Dataset modificado antes de copiar')
            content += f"COPY public.{table} ({','.join(manifest['columnas'][table])}) FROM '{remote}/{table}.copy';\n"
    content += """DO $sequences$ DECLARE r record; x bigint; BEGIN
 FOR r IN SELECT c.relname,a.attname,pg_get_serial_sequence('public.'||quote_ident(c.relname),a.attname) seq
 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped
 AND pg_get_serial_sequence('public.'||quote_ident(c.relname),a.attname) IS NOT NULL LOOP
 EXECUTE format('SELECT max(%I) FROM public.%I',r.attname,r.relname) INTO x;
 PERFORM setval(r.seq::regclass,coalesce(x,1),x IS NOT NULL);
 END LOOP; END $sequences$;
"""
    for table in tables:
        content += f"DO $count$ BEGIN IF (SELECT count(*) FROM public.{table})<>{manifest['tablas'].get(table,0)} THEN RAISE EXCEPTION 'Conteo {table}'; END IF; END $count$;\n"
    content += (ROOT/'datos/validar.sql').read_text()+'\nCOMMIT;\n'
    (directory/'semilla.sql').write_text(content,encoding='utf-8',newline='\n')
    archive = directory/'base.tar'
    with tarfile.open(archive,'w') as tar:
        for file in sorted(directory.glob('*.copy')):
            tar.add(file,arcname=file.name)
        tar.add(directory/'semilla.sql',arcname='semilla.sql')
    return archive


def count_report(manifest, snapshot=False):
    checks = sql('BEGIN;\n'+(ROOT/'datos/validar.sql').read_text()+'\nROLLBACK;')
    checks = next(json.loads(line) for line in checks.splitlines() if line.startswith('{'))
    counts = {}
    tables = re.findall(r'CREATE TABLE public\.(\w+) \(', (ROOT/'estructura.sql').read_text())
    query = ' UNION ALL '.join(f"SELECT '{t}',count(*) FROM public.{t}" for t in tables)
    for line in sql(query).splitlines():
        table,n = line.split('|')
        counts[table] = int(n)
    expected = {t:manifest['tablas'].get(t,0) for t in tables}
    operational = set() if snapshot else {'intentos_login','tokens_revocados'}
    if any(counts[t]!=expected[t] for t in tables if t not in operational):
        raise RuntimeError('Conteos difieren del snapshot; los jobs o usos posteriores pueden haber avanzado el estado')
    validate_files(manifest)
    return dict(tablas=counts,registros=sum(expected.values()),registros_actuales=sum(counts.values()),
                tablas_operativas={t:counts[t] for t in ['intentos_login','tokens_revocados']},archivos=len(manifest['archivos']),
                relaciones=checks,instante_base=manifest['opciones']['instante_base'],dataset=manifest['marker']['dataset'])


def smoke():
    status = {}
    token = None
    for role in ['admin','operador','cliente']:
        req = urllib.request.Request('http://127.0.0.1:18080/api/auth/login',data=canonical({'correo':role+'000001@seatour-perf.example.invalid','password':PASSWORD}),
                                     headers={'Content-Type':'application/json'},method='POST')
        with urllib.request.urlopen(req,timeout=30) as response:
            payload=json.loads(response.read())  # JWT solo en memoria.
            if payload.get('rol')!=role.upper():
                raise RuntimeError('Rol autenticado incorrecto')
            if role=='admin':
                token=payload['token']
            status[role]=response.status
    image_paths = [sql('SELECT imagen_url FROM tours ORDER BY id LIMIT 1'),
                   sql('SELECT imagen_url FROM embarcaciones ORDER BY id LIMIT 1')]
    pid,fid=sql('SELECT f.publicacion_id,f.id FROM experiencias_fotografias f JOIN experiencias_publicaciones p ON p.id=f.publicacion_id WHERE p.oculta ORDER BY f.id LIMIT 1').split('|')
    image_paths.append(f'/api/admin/experiencias/{pid}/fotos/{fid}')
    for path in image_paths:
        request=urllib.request.Request('http://127.0.0.1:18080'+path,headers={'Authorization':'Bearer '+token})
        with urllib.request.urlopen(request,timeout=30) as response:
            data=response.read()
            if response.status!=200 or not response.headers.get('Content-Type','').startswith('image/') or not data.startswith(b'\x89PNG'):
                raise RuntimeError('Fotografia sintetica no accesible o no decodificable')
    return status, len(image_paths)


def apply(args):
    guard()
    LOCAL.mkdir(parents=True,exist_ok=True)
    # Un candado exclusivo evita dos reinicios/siembras simultaneas.
    lock = LOCAL/'operacion.lock'
    stream = lock.open('x')
    try:
        _apply(args)
    finally:
        stream.close()
        lock.unlink()


def _apply(args):
    initial = protected_snapshot()
    op = uuid.uuid4().hex
    directory = LOCAL/'generados'/op
    directory.parent.mkdir(parents=True,exist_ok=True)
    active = LOCAL/'activo.json'
    previous_active = active.read_bytes() if active.exists() else None
    if args.mode=='restablecer':
        if not active.exists():
            raise RuntimeError('No hay dataset activo para restablecer')
        previous = json.loads(active.read_text())
        options = previous['opciones']
        manifest = generate(directory,options['perfil'],options['semilla'],options['instante_base'],options['escala'],options['salidas'],
                            options['comentarios_por_experiencia'],options['fotos_por_experiencia'],options['pixeles'])
        if manifest!=previous:
            raise RuntimeError('El generador o sus reglas cambiaron; no es una reproduccion exacta. Usar preparar con -Reemplazar para una nueva version.')
    else:
        if active.exists() and not args.reemplazar:
            raise RuntimeError('Ya existe una siembra; usa restablecer-datos.ps1 o retira explicitamente el dataset con otro perfil usando -Reemplazar')
        manifest = generate(directory,args.perfil,args.semilla,args.instante_base,args.escala,args.salidas,args.comentarios,args.fotos,args.pixeles)
    # No se consulta informacion personal en el principal. Tampoco se admite una
    # base aislada poblada con cuentas ajenas al dominio exclusivo de fixtures.
    run(*COMPOSE,'up','-d','--no-build','--pull','never','--wait','--wait-timeout','90','postgres')
    guard()
    if sql("SELECT count(*) FROM usuarios WHERE correo !~ '^(admin|operador|cliente)[0-9]{6}@seatour-perf[.]example[.]invalid$'")!='0':
        raise RuntimeError('Usuarios fuera del dominio sintetico: no se restablece')
    if args.mode=='preparar' and not (args.reemplazar and active.exists()) and sql('SELECT count(*) FROM usuarios')!='0':
        raise RuntimeError('Base no vacia sin manifiesto sintetico; no se modifica')
    print('Guardas correctas. Deteniendo solo backend/entrada aislados y respaldando...',flush=True)
    run(*COMPOSE,'stop','entrada','backend')
    backup = LOCAL/'backups'/op
    backup.mkdir(parents=True)
    archive_backup(backup)
    remote = '/tmp/seed-'+op
    archive = build_sql(directory,manifest,remote)
    run('docker','cp',str(archive),PG+':'+remote+'.tar')
    run('docker','exec',PG,'mkdir','-p',remote)
    run('docker','exec',PG,'tar','-xf',remote+'.tar','-C',remote)
    journal = dict(operacion=op,estado='preparado',respaldo=str(backup),dataset=manifest['marker']['dataset'])
    (LOCAL/'operacion.json').write_bytes(canonical(journal))
    changed = False
    committed = False
    try:
        guard()
        changed = True
        install_files(directory/'uploads')
        out = run('docker','exec',PG,'psql','-X','-v','ON_ERROR_STOP=1','-U',USER,'-d',DB,'-f',remote+'/semilla.sql')
        committed = True
        sql('ANALYZE')
        (directory/'aplicar.log').write_text(out,encoding='utf-8')
        report = count_report(manifest,snapshot=True)
        journal['estado']='confirmado'
        (LOCAL/'operacion.json').write_bytes(canonical(journal))
        active.write_bytes(canonical(manifest))
        report['backup']=str(backup)
        report['principal_sin_cambios']=protected_snapshot()==initial
        if not report['principal_sin_cambios']:
            raise RuntimeError('Cambio de contenedores principales detectado')
        (LOCAL/'resultado.json').write_bytes(canonical(report))
    except Exception:
        # Backend detenido: restaurar ambos respaldos exclusivamente en perf.
        guard()
        if committed:
            run('docker','cp',str(backup/'postgres.dump'),PG+':/tmp/seatour-perf-recuperar.dump')
            run('docker','exec',PG,'pg_restore','-U',USER,'-d',DB,'--clean','--if-exists','--no-owner','--exit-on-error','/tmp/seatour-perf-recuperar.dump')
        if changed:
            install_files(backup,restore=True)
        if previous_active is not None:
            active.write_bytes(previous_active)
        elif active.exists():
            active.unlink()
        journal['estado']='restaurado_tras_error'
        (LOCAL/'operacion.json').write_bytes(canonical(journal))
        raise
    run(*COMPOSE,'up','-d','--no-build','--pull','never','--wait','--wait-timeout','180')
    guard()
    report['login_tres_roles'],report['imagenes_http_200']=smoke()
    report['intentos_login_creados_por_verificacion']=int(sql('SELECT count(*) FROM intentos_login'))
    report['principal_sin_cambios']=protected_snapshot()==initial
    (LOCAL/'resultado.json').write_bytes(canonical(report))
    print(json.dumps(report,ensure_ascii=False,indent=2))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('mode',choices=['preparar','restablecer','verificar'])
    p.add_argument('--perfil',choices=['pequeno','mediano','grande'],default='pequeno')
    p.add_argument('--semilla',type=int,default=20261026)
    p.add_argument('--instante-base')
    p.add_argument('--escala',type=int,default=1)
    p.add_argument('--salidas',type=int)
    p.add_argument('--comentarios',type=int,default=6)
    p.add_argument('--fotos',type=int,default=2)
    p.add_argument('--pixeles',type=int,default=128)
    p.add_argument('--reemplazar',action='store_true')
    args = p.parse_args()
    if args.mode=='verificar':
        guard()
        manifest=json.loads((LOCAL/'activo.json').read_text())
        report=count_report(manifest)
        (LOCAL/'verificacion.json').write_bytes(canonical(report))
        print(json.dumps(report,ensure_ascii=False,indent=2))
    else:
        apply(args)


if __name__=='__main__':
    main()
