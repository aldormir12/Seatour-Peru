"""Auditoria operativa sin HTTP, sin escrituras SQL ni cambios de servicios."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys
import time

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'datos'))
sys.path.insert(0,str(ROOT/'k6/observabilidad'))
import administrar as db
import monitor
from seguridad_memoria import memory_issues, minimum_gib
from generar import canonical

def sql(select):
    return monitor.run('docker','exec',db.PG,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U',db.USER,'-d',db.DB,
        '-c',"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout='10000ms'; "+select+'; COMMIT;')
def digest(data):return hashlib.sha256(data).hexdigest()
def resources(levels="5,20,50,100,200"):
    host=monitor.Host();host.sample();time.sleep(1);a=host.sample();time.sleep(1);b=host.sample()
    free=b['ram_total_bytes']-b['ram_used_bytes'];disk=shutil.disk_usage(ROOT)
    cpu=[s['cpu_pct'] for s in [a,b] if s.get('cpu_pct') is not None]
    average=sum(cpu)/len(cpu) if cpu else None
    issues=memory_issues(b,levels,starting=True)
    if disk.free<10*1024**3:issues.append('Menos de 10 GiB libres en el disco del workspace')
    if average is None or average>=75:issues.append('CPU base no disponible o >=75% en la muestra breve')
    return {'utc':monitor.utc(),'ram_total_gib':b['ram_total_bytes']/1024**3,'ram_libre_gib':free/1024**3,
            'niveles':levels,'ram_minima_gib':minimum_gib(levels),
            'commit_disponible_gib':b['commit_available_bytes']/1024**3,
            'cpu_base_pct':average,'disco_workspace_libre_gib':disk.free/1024**3,
            'apto_segun_minimos_orientativos':not issues,'advertencias':issues,
            'alcance':'Solo host Windows; no garantiza capacidad para 100/200 VUs ni espacio del VHD Docker'}

def audit():
    db.run=monitor.run
    before=db.protected_snapshot()
    identities=monitor.guard()
    config=json.loads(monitor.run(*db.COMPOSE,'config','--format','json'))
    service_names={'backend':db.APP,'postgres':db.PG,'entrada':db.ENTRY}
    containers={key:db.inspect('container',name) for key,name in service_names.items()}
    def require(condition,message):
        if not condition:raise RuntimeError(message)
    for key,c in containers.items():
        require(c['State'].get('Health',{}).get('Status')=='healthy','Servicio no saludable: '+key)
        env=dict(item.split('=',1) for item in c['Config']['Env'])
        expected=config['services'][key].get('environment',{})
        require(all(str(env.get(k))==str(v) for k,v in expected.items()),'Entorno efectivo distinto: '+key)
        for name in ('HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy','JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','SPRING_APPLICATION_JSON','SPRING_CONFIG_IMPORT'):
            require(not env.get(name),'Variable adicional no permitida: '+name)
        expected_mounts={'backend':1,'postgres':2,'entrada':1}[key]
        require(len(c['Mounts'])==expected_mounts,'Montajes adicionales: '+key)
        for m in c['Mounts']:
            if m['Type']=='bind':require(not m['RW'],'Bind de infraestructura escribible')
        if key!='entrada':require(not c['HostConfig']['PortBindings'],'Puerto directo privado')
    entry=containers['entrada']
    require(entry['HostConfig']['PortBindings']=={'80/tcp':[{'HostIp':'127.0.0.1','HostPort':'18080'}],'5432/tcp':[{'HostIp':'127.0.0.1','HostPort':'15432'}]},'Puertos de ingreso distintos')
    require(set(entry['NetworkSettings']['Networks'])=={'seatour_perf_private','seatour_perf_ingress'},'Red de ingreso distinta')
    for network,members in [('seatour_perf_private',set(identities.values())),('seatour_perf_ingress',{identities[db.ENTRY]})]:
        net=db.inspect('network',network)
        require(set(net['Containers'])==members,'Miembros ajenos en '+network)
    actual=monitor.run('docker','exec',db.ENTRY,'cat','/etc/nginx/nginx.conf')
    require(actual==(ROOT/'nginx-aislado.conf').read_text(encoding='utf-8').strip(),'Nginx efectivo distinto')
    ddl=monitor.run('docker','exec',db.PG,'cat','/docker-entrypoint-initdb.d/00-seatour-schema.sql')
    require(ddl==(ROOT/'estructura.sql').read_text(encoding='utf-8').strip(),'DDL montado distinto')
    manifest=json.loads((ROOT/'.local/datos/activo.json').read_text(encoding='utf-8'))
    marker=json.loads(monitor.run('docker','exec',db.APP,'cat','/app/uploads/.seatour-perf-sintetico.json'))
    require(marker==manifest['marker'],'Marcador de archivos distinto')
    source=(ROOT/'datos/validar.sql').read_text(encoding='utf-8')
    values=source.split('INSERT INTO fixture_checks VALUES\n',1)[1].split(';\nDO $checks$',1)[0]
    checks=json.loads(sql('WITH fixture_checks(nombre,correcto) AS (VALUES '+values+') SELECT json_object_agg(nombre,correcto) FROM fixture_checks'))
    tables=re.findall(r'CREATE TABLE public\.(\w+) \(', (ROOT/'estructura.sql').read_text(encoding='utf-8'))
    query=' UNION ALL '.join("SELECT '"+t+"' nombre,count(*) n FROM public."+t for t in tables)
    counts=json.loads(sql('SELECT json_object_agg(nombre,n) FROM ('+query+') x'))
    expected={t:manifest['tablas'].get(t,0) for t in tables}
    differences={t:{'esperado':expected[t],'actual':counts[t]} for t in tables if counts[t]!=expected[t]}
    output=monitor.run('docker','exec',db.APP,'find','/app/uploads','-type','f','-exec','sha256sum','{}','+')
    files={}
    for line in output.splitlines():
        sha,path=line.split(maxsplit=1);files[path.removeprefix('/app/uploads/')]=sha
    expected_files={p:v['sha256'] for p,v in manifest['archivos'].items()}
    expected_files['.seatour-perf-sintetico.json']=digest(canonical(marker))
    require(files==expected_files,'Archivos diferentes del lote sintetico (faltantes, adicionales o hash distinto)')
    evidence=json.loads(sql("SELECT coalesce(json_agg(json_build_object('archivo',archivo_imagen,'sha',huella_entrada)),'[]') FROM experiencias_evaluaciones_ia WHERE tipo='IMAGEN'"))
    require(all(files.get('experiencias/'+e['archivo'])==e['sha'] for e in evidence),'Evidencia IA no coincide con archivos')
    from catalogo import catalog,COLUMNS
    data={}
    for table,cols in COLUMNS.items():
        data[table]=json.loads(sql('SELECT coalesce(json_agg(x),\'[]\'::json) FROM (SELECT '+','.join(cols)+' FROM '+table+' ORDER BY id) x'))
    catalog_actual=catalog(data,manifest)
    capacity={'clientes':len(catalog_actual['cuentas']['CLIENTE']),'operadores':len(catalog_actual['cuentas']['OPERADOR']),
              'administradores':len(catalog_actual['cuentas']['ADMIN']),
              'salidas_exclusivas':sum('salida' in a for a in catalog_actual['cuentas']['CLIENTE'])}
    supported=capacity['clientes']>=110 and capacity['operadores']>=8 and capacity['administradores']>=2 and capacity['salidas_exclusivas']>=37
    docker_samples=monitor.docker_stats(identities)
    pg_stats=monitor.postgres(identities[db.PG]) # Una unica lectura de la misma consulta del recolector.
    docker_memory=int(monitor.run('docker','info','--format','{{.MemTotal}}'))
    docker_cpu=int(monitor.run('docker','info','--format','{{.NCPU}}'))
    unchanged=db.protected_snapshot()==before
    require(unchanged,'Cambio en identidad/inicio/montajes del principal durante auditoria')
    result={'utc':monitor.utc(),'proyecto':'seatour-perf','http_generado':False,'carga_ejecutada':False,
            'servicios_saludables':3,'configuracion_efectiva_igual':True,'miembros_red_aislados':True,
            'credenciales_comparadas_sin_exponer':True,'bloqueo_proveedores':'Verificado por flags, claves vacias y red interna; sin sonda externa',
            'relaciones':checks,'registros_actuales':sum(counts.values()),'conteos':counts,'diferencias_snapshot':differences,
            'archivos_verificados':len(files)-1,'evidencias_imagen_ia_verificadas':len(evidence),'dataset':marker['dataset'],
            'instante_base':manifest['opciones']['instante_base'],'capacidad_catalogo':capacity,'capacidad_200_vus':supported,
            'muestras_docker_monitor':len(docker_samples),'consulta_monitor_postgresql_valida':pg_stats['database']==db.DB,'docker_ram_gib':docker_memory/1024**3,
            'docker_cpu':docker_cpu,'principal_identidad_montajes_inicio_sin_cambios':unchanged,
            'limitacion':'No autentica, no ejecuta recorridos, no verifica respuestas HTTP ni salida externa activa; healthchecks previos propios de Docker siguen funcionando'}
    result['integridad_actual_valida']=all(checks.values())
    return result

def contracts():
    source=(ROOT/'k6/integral.js').read_text(encoding='utf-8')
    names=re.findall(r"'([^']+)'",source.split('const journeys=[',1)[1].split('];',1)[0])
    expected={'visitante','cliente','reservas','experiencias','comentarios','resenas','notificaciones','operador','administrador','moderacion','live','autenticacion'}
    if len(names)!=12 or set(names)!=expected:raise ValueError('Los 12 recorridos esperados no coinciden')
    if not all("journey('"+name+"'" in source for name in names):raise ValueError('Falta instrumentacion de recorrido')
    if "summaryTrendStats:['avg','med','p(90)','p(95)','p(99)','max']" not in source:raise ValueError('Metricas de latencia incompletas')
    if "BASE !== 'http://127.0.0.1:18080'" not in source or 'PERF_CONFIRMACION' not in source:raise ValueError('Guardas k6 ausentes')
    return {'recorridos':names,'validacion':'Contratos, metricas y guardas presentes; ningun recorrido ejecutado','http_generado':False}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('modo',choices=['recursos','auditar','contratos']);parser.add_argument('--exigir',action='store_true');parser.add_argument('--niveles',default='5,20,50,100,200');a=parser.parse_args()
    target=ROOT/'.local/k6/validacion-final';target.mkdir(parents=True,exist_ok=True)
    result={'recursos':lambda:resources(a.niveles),'auditar':audit,'contratos':contracts}[a.modo]()
    (target/(a.modo+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    if a.modo=='recursos':print(json.dumps(result,ensure_ascii=False,indent=2))
    else:print(json.dumps({k:v for k,v in result.items() if k not in ('conteos','relaciones')},ensure_ascii=False,indent=2))
    if a.modo=='recursos' and a.exigir and not result['apto_segun_minimos_orientativos']:sys.exit(2)
    if a.modo=='auditar' and not (result['integridad_actual_valida'] and result['capacidad_200_vus']):sys.exit(3)
if __name__=='__main__':main()
