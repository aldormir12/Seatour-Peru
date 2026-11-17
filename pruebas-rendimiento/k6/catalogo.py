"""Catalogo exclusivo: exportacion local sin HTTP; --activo lee SOLO PG aislado."""
import argparse, hashlib, json, re, sys
from collections import defaultdict
from datetime import datetime, timezone, timedelta
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'datos'))
import administrar as isolated

COLUMNS = {
    'usuarios':['id','activo','correo','rol_id'],
    'tours':['id','activo','imagen_url'],
    'salidas_programadas':['id','estado','es_demo','cupos_disponibles','fecha'],
    'reservas':['id','cliente_id','salida_id','estado'],
    'resenas':['id','reserva_id','puntuacion','comentario'],
    'experiencias_publicaciones':['id','oculta','eliminada_en','estado_publicacion_ia','reserva_id'],
    'experiencias_fotografias':['id','publicacion_id'],
}
TABLES = list(COLUMNS)
def decode(s):
    if s == r'\N': return None
    return re.sub(r'\\([\\tnr])', lambda m: {'t':'\t','n':'\n','r':'\r','\\':'\\'}[m[1]], s)
def catalog(tables, manifest):
    users = tables['usuarios']
    if any(not re.fullmatch(r'(admin|operador|cliente)[0-9]{6}@seatour-perf\.example\.invalid', u['correo']) for u in users):
        raise ValueError('Cuentas ajenas a fixtures')
    byid = lambda name: {str(r['id']):r for r in tables[name]}
    salidas, tours, reservas = byid('salidas_programadas'), byid('tours'), byid('reservas')
    truth = lambda x: x in (True, 't', 'true')
    if any(not truth(u['activo']) for u in users): raise ValueError('Hay cuentas desactivadas; preparar lote limpio')
    visible = [p for p in tables['experiencias_publicaciones'] if not truth(p['oculta']) and not p['eliminada_en'] and p['estado_publicacion_ia']=='PUBLICADO']
    if len(visible)<3: raise ValueError('Faltan publicaciones visibles')
    moderation = visible[:2]
    public = visible[2:]
    future = [s for s in salidas.values() if s['estado']=='PROGRAMADA' and not truth(s['es_demo']) and int(s['cupos_disponibles'])>=1 and s['fecha']>(datetime.now(timezone.utc).date()+timedelta(days=1)).isoformat()]
    by_client=defaultdict(list)
    for r in reservas.values(): by_client[str(r['cliente_id'])].append(r)
    active_publications={str(p['reserva_id']) for p in tables['experiencias_publicaciones'] if not p['eliminada_en']}
    reviews_by_client={}
    for review in tables['resenas']:
        r=reservas[str(review['reserva_id'])]
        if r['estado']=='CONFIRMADA' and salidas[str(r['salida_id'])]['estado']=='COMPLETADA':
            reviews_by_client.setdefault(str(r['cliente_id']),review)
    accounts = {r:[] for r in ['ADMIN','OPERADOR','CLIENTE']}
    for u in sorted(users, key=lambda u:int(u['id'])):
        role = {'1':'ADMIN','2':'OPERADOR','3':'CLIENTE'}[str(u['rol_id'])]
        a = dict(id=int(u['id']), correo=u['correo'])
        if role=='CLIENTE':
            own=by_client[str(u['id'])]
            review=reviews_by_client.get(str(u['id']))
            a['elegible']=any(r['estado']=='CONFIRMADA' and salidas[str(r['salida_id'])]['estado']=='COMPLETADA' and str(r['id']) not in active_publications for r in own)
            if review: a['resena']={'reserva':int(review['reserva_id']),'puntuacion':int(review['puntuacion']),'comentario':review['comentario']}
        accounts[role].append(a)
    # Priorizar clientes con reservas historicas para cubrir resenas desde el nivel 5.
    accounts['CLIENTE'].sort(key=lambda a:(not bool(a.get('resena')),not a.get('elegible',False),a['id']))
    used=set()
    for idx,a in enumerate(accounts['CLIENTE']):
        a.pop('salida',None)
        if idx%3==0:
            existing={str(r['salida_id']) for r in by_client[str(a['id'])] if r['estado'] in ['PENDIENTE','CONFIRMADA']}
            s=next((s for s in future if str(s['id']) not in used and str(s['id']) not in existing),None)
            if s: used.add(str(s['id'])); a['salida']=int(s['id'])

    available_counts={role:len(pool) for role,pool in accounts.items()}
    accounts={role:pool[:{'ADMIN':2,'OPERADOR':8,'CLIENTE':110}[role]] for role,pool in accounts.items()}
    return dict(cuentas_disponibles=available_counts,proyecto='seatour-perf', base='http://127.0.0.1:18080',dataset=manifest['marker']['dataset'],
                generado=datetime.now(timezone.utc).isoformat(),password=manifest['password_fixture'],cuentas=accounts,
                tours=[int(t['id']) for t in tours.values() if truth(t['activo'])],
                publicacion=int(public[0]['id']),moderacion=[int(p['id']) for p in moderation],
                fotos=[{'publicacion':int(p['publicacion_id']),'id':int(p['id'])} for p in tables['experiencias_fotografias'] if str(p['publicacion_id'])==str(public[0]['id'])],
                imagenes=[t['imagen_url'] for t in tours.values() if t.get('imagen_url')])
def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--activo',action='store_true'); args=parser.parse_args()
    manifest=json.loads((ROOT/'.local/datos/activo.json').read_text(encoding='utf-8'))
    if manifest['marker']['proyecto']!='seatour-perf': raise ValueError('Marcador ajeno')
    if args.activo:
        isolated.guard() # inspeccion Docker + SELECT; no helpers de escritura ni HTTP
        entry=isolated.inspect('container',isolated.ENTRY)
        if entry['Config']['Labels'].get('com.docker.compose.project')!='seatour-perf' or not entry['State']['Running']:
            raise ValueError('Entrada ajena o detenida')
        if entry['NetworkSettings']['Ports'].get('80/tcp')!=[{'HostIp':'127.0.0.1','HostPort':'18080'}]:
            raise ValueError('Puerto de entrada incorrecto')
        if set(entry['NetworkSettings']['Networks'])!={'seatour_perf_private','seatour_perf_ingress'}:
            raise ValueError('Red de entrada incorrecta')
        if isolated.sql("SELECT count(*) FROM salidas_programadas WHERE estado='EN_CURSO'")!='0':
            raise ValueError('Live requiere fixtures sin transmisiones EN_CURSO; no se evalua proveedor')
        tables={}
        for t in TABLES:
            columns=COLUMNS[t]
            query='SELECT coalesce(json_agg(x),\'[]\'::json) FROM (SELECT '+','.join(columns)+' FROM '+t+' ORDER BY id) x'
            tables[t]=json.loads(isolated.sql(query))
        # Marcador del volumen, lectura dentro del backend, sin crear contenedores.
        marker=json.loads(isolated.run('docker','exec',isolated.APP,'cat','/app/uploads/.seatour-perf-sintetico.json'))
        if marker!=manifest['marker']: raise ValueError('Dataset/volumen distinto del manifiesto')
    else:
        matches=[]
        for path in (ROOT/'.local/datos/generados').glob('*/manifest.json'):
            if json.loads(path.read_text(encoding='utf-8'))['marker']==manifest['marker']: matches.append(path.parent)
        if len(matches)!=1: raise ValueError('No hay lote original unico')
        directory=matches[0]; tables={}
        for t in TABLES:
            content=(directory/(t+'.copy')).read_bytes()
            if hashlib.sha256(content).hexdigest()!=manifest['copias_sha256'][t]: raise ValueError('COPY alterado: '+t)
            tables[t]=[dict(zip(manifest['columnas'][t],map(decode,line.split('\t')))) for line in content.decode().splitlines()]
    result=catalog(tables,manifest)
    dest=ROOT/'.local/k6'; dest.mkdir(exist_ok=True)
    (dest/'catalogo.json').write_text(json.dumps(result,ensure_ascii=False),encoding='utf-8')
    print(json.dumps({'resenas_disponibles':sum('resena' in a for a in result['cuentas']['CLIENTE']), 'origen':'PG aislado (SELECT)' if args.activo else 'COPY original (sin Docker ni HTTP)', 'cuentas_disponibles':result['cuentas_disponibles'],'cuentas_exportadas':{r:len(a) for r,a in result['cuentas'].items()},'reservas_exclusivas':sum('salida' in a for a in result['cuentas']['CLIENTE'])}))
if __name__=='__main__': main()
