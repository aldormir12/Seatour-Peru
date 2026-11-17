"""Reportes estaticos locales. Procesa JSONL por streaming; no ejecuta k6/Docker/HTTP."""
import argparse
from collections import Counter
from datetime import datetime
import html
import json
import math
from pathlib import Path
import re

VERSION=1

def load(path): return json.loads(Path(path).read_text(encoding='utf-8-sig'))
def stamp(value): return datetime.fromisoformat(value.replace('Z','+00:00')).timestamp()
def seconds(value):
    if not re.fullmatch(r'[1-9][0-9]*[sm]',value): raise ValueError('Duracion invalida')
    return int(value[:-1])*(60 if value[-1]=='m' else 1)
def write(path,data):
    Path(path).write_text(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False),encoding='utf-8')
def esc(value): return html.escape(str(value),quote=True)
def fmt(value):
    if value is None:return 'Sin muestras'
    if isinstance(value,bool):return 'S?' if value else 'No'
    return f'{value:.3f}' if isinstance(value,(float,int)) else esc(value)

def phase(offset,config):
    if offset<0:return 'fuera_plan'
    ramp,hold=seconds(config['rampa']),seconds(config['duracion'])
    elapsed=0
    for level in config['niveles']:
        if offset<elapsed+ramp:return 'rampa_'+str(level)
        elapsed+=ramp
        if offset<elapsed+hold:return 'nivel_'+str(level)
        elapsed+=hold
    return 'bajada_o_gracia'

class Histogram:
    """Limite superior de cubo logaritmico: error relativo <=1% (minimo 0.001 ms)."""
    def __init__(self):self.count=0;self.total=0.;self.bins=Counter()
    def add(self,v):
        if not math.isfinite(v) or v<0:raise ValueError('Latencia invalida')
        key=math.ceil(math.log(max(v,.001)/.001,1.01))
        self.bins[key]+=1;self.count+=1;self.total+=v
    def percentile(self,p):
        if not self.count:return None
        rank=(self.count-1)*p;low=math.floor(rank);high=math.ceil(rank)
        current=0;lo=None;hi=None
        for key,count in sorted(self.bins.items()):
            current+=count;upper=.001*1.01**key
            if lo is None and current>low:lo=upper
            if current>high:hi=upper;break
        return lo+(hi-lo)*(rank-low)
    def values(self):
        return {'samples':self.count,'avg_ms':self.total/self.count if self.count else None,
                **{'p'+str(p)+'_ms':self.percentile(p/100) for p in (90,95,99)}}

class Metrics:
    def __init__(self):
        self.latency=Histogram();self.reqs=0;self.failed=0;self.fail_samples=0;self.http_status_errors=0
        self.checks=0;self.passes=0;self.statuses=Counter();self.check_failures=Counter()
    def add(self,name,data):
        value=float(data['value']);tags=data.get('tags') or {}
        if not math.isfinite(value):raise ValueError('Valor no finito')
        if name=='http_req_duration':
            self.latency.add(value)
            status=str(tags.get('status',''))
            if status.isdigit():self.statuses[status]+=1
            if status=='0' or (status.isdigit() and int(status)>=400):self.http_status_errors+=1
        elif name=='http_reqs':self.reqs+=value
        elif name=='http_req_failed':self.failed+=value;self.fail_samples+=1
        elif name=='checks':
            self.checks+=1;self.passes+=value
            if not value:self.check_failures[str(tags.get('check','sin_nombre'))[:100]]+=1
    def values(self,duration):
        return {**self.latency.values(),'requests':self.reqs,'rps':self.reqs/duration if duration>0 else None,
                'http_failed':self.failed,'http_failed_rate':self.failed/self.fail_samples if self.fail_samples else None,
                'http_status_errors':self.http_status_errors,'checks':self.checks,
                'checks_passed':self.passes,'status_counts':dict(self.statuses),'check_failures':dict(self.check_failures),'checks_rate':self.passes/self.checks if self.checks else None}

def aggregate(directory,meta):
    groups={};stages={};malformed=0;first=None;last=None;points=0
    path=directory/'metricas.json'
    if path.exists():
        with path.open(encoding='utf-8-sig') as stream:
            for line in stream:
                try:
                    obj=json.loads(line)
                    if obj.get('type')!='Point':continue
                    name=obj.get('metric')
                    if name not in ('http_reqs','http_req_duration','http_req_failed','checks'):continue
                    d=obj['data'];t=stamp(d['time']);tags=d.get('tags') or {}
                    first=t if first is None else min(first,t);last=t if last is None else max(last,t)
                    keys=['global']
                    for dimension in ('scenario','recorrido'):
                        value=tags.get(dimension)
                        if value:keys.append(dimension+':'+str(value)[:80])
                    if len(groups)>80:raise ValueError('Cardinalidad excesiva')
                    for key in keys:groups.setdefault(key,Metrics()).add(name,d)
                    # Primer punto HTTP/check: k6 inicia VUs despues de setup. Diferencia <= primer intervalo de emision.
                    stage=phase(t-first,meta['configuracion'])
                    stages.setdefault(stage,Metrics()).add(name,d);points+=1
                except (ValueError,KeyError,TypeError,OverflowError):malformed+=1
    duration=(last-first) if first is not None and last is not None else 0
    native={}
    summary_path=directory/'resumen-seatour-perf.json'
    if summary_path.exists():native=load(summary_path)
    # El resumen nativo conserva los percentiles exactos de k6, no los del histograma.
    exact={key:metric.get('values',{}) for key,metric in native.get('metrics',{}).items() if key.startswith(('http_req_duration','recorrido_ms'))}
    thresholds={key:m['thresholds'] for key,m in native.get('metrics',{}).items() if m.get('thresholds')}
    hold=seconds(meta['configuracion']['duracion']);ramp=seconds(meta['configuracion']['rampa'])
    return {'points':points,'malformed_lines':malformed,'observed_http_window_s':duration,
            'groups':{k:v.values(duration) for k,v in groups.items()},
            'stages':{k:v.values(hold if k.startswith('nivel_') else ramp if k.startswith('rampa_') else max(0,duration-len(meta['configuracion']['niveles'])*(hold+ramp))) for k,v in stages.items()},
            'native_latency':exact,'thresholds':thresholds,
            'summary_available':bool(native),'stage_clock':'Primera muestra HTTP/check; alineacion aproximada, no marca exacta del cambio de VUs',
            'percentiles':'Histograma local: limite superior con error relativo <=1%, minimo 0.001 ms. Ver native_latency para percentiles exactos de k6.'}

COUNTERS=('xact_commit','xact_rollback','deadlocks','blks_read','blks_hit','temp_files','temp_bytes',
          'tup_returned','tup_fetched','tup_inserted','tup_updated','tup_deleted')
def byte_size(text):
    match=re.fullmatch(r'([0-9.]+)\s*([A-Za-z]+)',text.strip())
    if not match:return None
    units={'b':1,'kb':1000,'mb':1000**2,'gb':1000**3,'tb':1000**4,
           'kib':1024,'mib':1024**2,'gib':1024**3,'tib':1024**4}
    factor=units.get(match[2].lower())
    return float(match[1])*factor if factor else None

def resources(directory):
    samples=0;errors=0;first=None;last=None;first_pg=None;last_pg=None;resets=False
    peaks={};containers={};series=[];max_len=600;stride=1
    path=directory/'recursos.jsonl'
    if path.exists():
        with path.open(encoding='utf-8') as stream:
            for line in stream:
                try:r=json.loads(line)
                except ValueError:errors+=1;continue
                samples+=1;errors+=len(r.get('errors',[]));t=stamp(r['utc']);first=t if first is None else first;last=t
                h=r.get('host',{})
                for name in ('cpu_pct','ram_pct','ram_used_bytes'):
                    v=h.get(name)
                    if isinstance(v,(int,float)):peaks[name]=max(peaks.get(name,v),v)
                pg=r.get('postgres')
                if pg:
                    if first_pg is None:first_pg=(t,pg)
                    if last_pg and (last_pg[1].get('stats_reset')!=pg.get('stats_reset') or any(pg.get(k,0)<last_pg[1].get(k,0) for k in COUNTERS)):resets=True
                    last_pg=(t,pg)
                    for k in ('connections','active','waiting','ungranted_locks'):
                        peaks['pg_'+k]=max(peaks.get('pg_'+k,0),pg.get(k,0))
                for c in r.get('containers',[]):
                    name=c['Name'];entry=containers.setdefault(name,{'samples':0,'cpu_pct_peak':None,'ram_pct_peak':None,'ram_bytes_peak':None,'pids_peak':None,'last':{}})
                    entry['samples']+=1;entry['last']=c
                    memory=byte_size(c.get('MemUsage','').split('/')[0])
                    if memory is not None:entry['ram_bytes_peak']=max(entry['ram_bytes_peak'] or 0,memory)
                    try:entry['pids_peak']=max(entry['pids_peak'] or 0,int(c['PIDs']))
                    except (KeyError,ValueError):pass
                    for source,target in [('CPUPerc','cpu_pct_peak'),('MemPerc','ram_pct_peak')]:
                        try:v=float(c[source].rstrip('%'));entry[target]=max(entry[target] or 0,v)
                        except (KeyError,ValueError):pass
                if samples%stride==0:series.append({'utc':r['utc'],'cpu':h.get('cpu_pct'),'ram':h.get('ram_pct'),'pg_active':pg.get('active') if pg else None})
                if len(series)>max_len:series=series[::2];stride*=2
    delta={};period=0
    if first_pg and last_pg and not resets:
        period=last_pg[0]-first_pg[0]
        delta={k:last_pg[1][k]-first_pg[1][k] for k in COUNTERS}
        reads=delta['blks_hit']+delta['blks_read']
        delta['buffer_hit_ratio']=delta['blks_hit']/reads if reads else None
        delta['commits_per_s']=delta['xact_commit']/period if period>0 else None
        delta['rollbacks_per_s']=delta['xact_rollback']/period if period>0 else None
    return {'samples':samples,'errors':errors,'peaks':peaks,'containers':containers,'timeline':series,
            'pg_delta':delta,'pg_delta_window_s':period,'pg_stats_reset_detected':resets,
            'pg_last':last_pg[1] if last_pg else None,'window_s':last-first if first is not None else 0,
            'note':'CPU Docker puede superar 100% (multicore). Host Windows incluye toda la laptop; Docker mide la VM Linux. PostgreSQL incluye scheduler y consultas del monitor; sin pg_stat_statements ni cambios de configuracion.'}

def display_group(result,name):
    values=dict(result['k6']['groups'].get(name,{}))
    metric='http_req_duration' if name=='global' else 'http_req_duration{'+name+'}'
    native=result['k6']['native_latency'].get(metric,{})
    used=[]
    for target,source in [('avg_ms','avg'),('p90_ms','p(90)'),('p95_ms','p(95)'),('p99_ms','p(99)')]:
        if native.get(source) is not None:values[target]=native[source];used.append(target)
    values['latency_source']='k6 nativo' if len(used)==4 else 'mixto: '+','.join(used) if used else 'histograma <=1%'
    return values

STYLE='''body{font:15px system-ui;margin:2rem auto;max-width:1200px;padding:0 1rem;color:#162b3b;background:#f7fafc}h1,h2{color:#075985}table{border-collapse:collapse;width:100%;background:white;margin:1rem 0}td,th{text-align:left;padding:.5rem;border:1px solid #cbd5e1}th{background:#e0f2fe}pre{white-space:pre-wrap;word-break:break-word;background:#eef2f6;padding:1rem}.warn{border-left:5px solid #d97706;padding:1rem;background:#fffbeb}svg{width:100%;background:white}small{color:#475569}.scroll{overflow-x:auto}'''
def table(rows,columns):
    return '<div class="scroll"><table><thead><tr>'+''.join('<th>'+esc(label)+'</th>' for key,label in columns)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+fmt(row.get(key))+'</td>' for key,label in columns)+'</tr>' for row in rows)+'</tbody></table></div>'
def chart(series):
    if not series:return '<p>Sin muestras de recursos.</p>'
    lines=[]
    start=stamp(series[0]['utc']);duration=max(.001,stamp(series[-1]['utc'])-start)
    for key,color in [('cpu','#0369a1'),('ram','#b45309')]:
        points=' '.join(f'{20+(stamp(r['utc'])-start)*940/duration:.2f},{210-max(0,min(100,r[key]))*1.8:.2f}' for i,r in enumerate(series) if r.get(key) is not None)
        lines.append(f'<polyline fill="none" stroke="{color}" stroke-width="2" points="{points}"/>')
    return '<p>CPU host (azul), RAM host (naranja), escala 0–100%. Tiempo: primera a última muestra, puntos decimados para limitar tamaño.</p><svg viewBox="0 0 1000 240" role="img" aria-label="CPU y RAM host">'+''.join(lines)+'</svg>'

def report(directory):
    directory=Path(directory).resolve();meta=load(directory/'ejecucion.json')
    if meta.get('proyecto')!='seatour-perf':raise ValueError('Metadatos ajenos a seatour-perf')
    result={'schema_version':VERSION,'metadata':meta,'k6':aggregate(directory,meta),'resources':resources(directory)}
    result['complete']=meta.get('k6_exit_code')==0 and result['k6']['summary_available'] and result['k6']['points']>0 and result['k6']['malformed_lines']==0
    if any(not state.get('ok',False) for metric in result['k6']['thresholds'].values() for state in metric.values()):result['complete']=False
    result['http_complete']=result['complete']
    result['monitor_complete']=(result['resources']['samples']>=2 and result['resources']['errors']==0 and len(result['resources']['containers'])==3 and result['resources']['pg_last'] is not None and meta.get('monitor_estado')=='finalizado' and result['resources']['peaks'].get('cpu_pct') is not None and not result['resources']['pg_stats_reset_detected'])
    if meta['configuracion'].get('monitor_habilitado',True):result['complete']=result['complete'] and result['monitor_complete']
    result['synthetic']=bool(meta.get('validacion_sintetica'))
    rows=[{'group':k,**display_group(result,k)} for k in result['k6']['groups']]
    cols=[('group','Grupo'),('samples','Latencias'),('latency_source','Fuente latencia'),('avg_ms','Media ms'),('p90_ms','P90 ≈ ms'),('p95_ms','P95 ≈ ms'),('p99_ms','P99 ≈ ms'),('rps','RPS'),('http_failed_rate','Error HTTP (0–1)'),('http_status_errors','HTTP ≥400/0'),('checks_rate','Checks (0–1)')]
    stage=[{'group':k,**v} for k,v in result['k6']['stages'].items()]
    badge='VALIDACIÓN SINTÉTICA — NO ES UNA PRUEBA DE RENDIMIENTO' if result['synthetic'] else 'Resultado completo' if result['complete'] else 'RESULTADO PARCIAL / UMBRALES FALLIDOS / EJECUCIÓN INTERRUMPIDA'
    doc='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SeaTour perf</title><style>'+STYLE+'</style><body><h1>SeaTour Perú · Rendimiento</h1><p class="warn">'+esc(badge)+'</p>'
    doc+='<h2>Ejecución y configuración</h2><pre>'+esc(json.dumps(meta,ensure_ascii=False,indent=2))+'</pre>'
    doc+='<h2>HTTP por escenario y recorrido</h2><p>'+esc(result['k6']['percentiles'])+'</p>'+table(rows,cols)
    doc+='<p>RPS por grupo = solicitudes / ventana HTTP observada de toda la ejecución; incluye rampas y tiempo de espera. Sin muestras no significa cero errores.</p>'
    doc+='<h2>Checks fallidos y estados HTTP</h2><pre>'+esc(json.dumps({k:{'estados':v['status_counts'],'checks_fallidos':v['check_failures']} for k,v in result['k6']['groups'].items()},ensure_ascii=False,indent=2))+'</pre>'
    doc+='<h2>Percentiles nativos exactos y umbrales k6</h2><pre>'+esc(json.dumps({'latencia':result['k6']['native_latency'],'umbrales':result['k6']['thresholds']},ensure_ascii=False,indent=2))+'</pre>'
    doc+='<h2>Niveles y rampas</h2><p>'+esc(result['k6']['stage_clock'])+'. RPS de meseta usa la duración configurada, no la duración real si hubo interrupción.</p>'+table(stage,cols)
    doc+='<h2>Recursos</h2>'+chart(result['resources']['timeline'])+'<pre>'+esc(json.dumps({k:v for k,v in result['resources'].items() if k!='timeline'},ensure_ascii=False,indent=2))+'</pre>'
    doc+='<p>Archivos locales: ejecucion.json, metricas.json, resumen-seatour-perf.json, recursos.jsonl y reporte.json. No se descargan librerías ni se envían datos a servicios externos.</p></body></html>'
    write(directory/'reporte.json',result);(directory/'reporte.html').write_text(doc,encoding='utf-8')
    return result

def compare(directories,output):
    runs=[load(Path(d)/'reporte.json') for d in directories]
    if any(r['metadata'].get('proyecto')!='seatour-perf' for r in runs):raise ValueError('Reporte ajeno')
    reference=runs[0];rows=[];warnings=[]
    base=display_group(reference,'global')
    for r in runs:
        m=r['metadata'];g=display_group(r,'global')
        differences=[k for k in ('dataset','configuracion','hashes','imagenes','commit','k6_version') if m.get(k)!=reference['metadata'].get(k)]
        if differences:warnings.append(str(m.get('id'))+': diferencias en '+', '.join(differences))
        if not r['complete'] or r['synthetic']:warnings.append(str(m.get('id'))+': parcial o sintético; no interpretar como benchmark válido')
        delta=lambda key:((g[key]/base[key]-1)*100 if g.get(key) is not None and base.get(key) not in (None,0) else None)
        rows.append({'id':m.get('id'),'fecha':m.get('inicio_utc'),'niveles':str(m['configuracion']['niveles']),
                     'avg_ms':g.get('avg_ms'),'p95_ms':g.get('p95_ms'),'p99_ms':g.get('p99_ms'),'rps':g.get('rps'),
                     'error':g.get('http_failed_rate'),'p95_delta_pct':delta('p95_ms'),'rps_delta_pct':delta('rps'),
                     'complete':r['complete'],'synthetic':r['synthetic'],'latency_source':g['latency_source'],
                     'host_cpu_peak':r['resources']['peaks'].get('cpu_pct'),
                     'host_ram_peak':r['resources']['peaks'].get('ram_pct'),
                     'pg_active_peak':r['resources']['peaks'].get('pg_active'),
                     'pg_deadlocks_delta':r['resources']['pg_delta'].get('deadlocks')})
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    groups=[]
    for r in runs:
        for name in r['k6']['groups']:
            group=display_group(r,name)
            baseline=display_group(reference,name)
            groups.append({'run':r['metadata'].get('id'),'group':name,**group,
                'p95_delta_pct':(100*(group['p95_ms']/baseline['p95_ms']-1) if group.get('p95_ms') is not None and baseline.get('p95_ms') else None)})
    value={'schema_version':VERSION,'reference':reference['metadata'].get('id'),'rows':rows,'groups':groups,'warnings':warnings}
    write(output/'comparacion.json',value)
    cols=[(k,k) for k in ('id','fecha','niveles','avg_ms','p95_ms','p99_ms','rps','error','p95_delta_pct','rps_delta_pct','host_cpu_peak','host_ram_peak','pg_active_peak','pg_deadlocks_delta','latency_source','complete','synthetic')]
    (output/'comparacion.html').write_text('<!doctype html><html lang="es"><meta charset="utf-8"><title>Comparación SeaTour</title><style>'+STYLE+'</style><body><h1>Comparación SeaTour perf</h1><p>Referencia: '+esc(value['reference'])+'</p><p>Se priorizan percentiles nativos de k6 y se indica si se usa el histograma aproximado; no son una prueba de significancia estadística. Menor latencia y mayor RPS no equivalen a mejor resultado si cambia la mezcla de recorridos.</p><pre>'+esc('\n'.join(warnings))+'</pre>'+table(rows,cols)+'<h2>Comparaci?n por escenario y recorrido</h2>'+table(groups,[(k,k) for k in ('run','group','avg_ms','p90_ms','p95_ms','p99_ms','rps','http_failed_rate','checks_rate','p95_delta_pct','latency_source')])+'</body></html>',encoding='utf-8')
    return value

def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest='command',required=True)
    r=sub.add_parser('generar');r.add_argument('directorio')
    c=sub.add_parser('comparar');c.add_argument('directorios',nargs='+');c.add_argument('--salida',required=True)
    a=p.parse_args()
    if a.command=='generar':report(a.directorio)
    else:compare(a.directorios,a.salida)
if __name__=='__main__':main()
