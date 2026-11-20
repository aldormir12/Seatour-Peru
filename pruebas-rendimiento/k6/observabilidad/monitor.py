"""Muestreo ligero, sin HTTP, sin agentes ni cambios de PostgreSQL/Docker."""
import argparse
import ctypes
from ctypes import wintypes
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
NAMES = ('seatour-perf-backend-1','seatour-perf-postgres-1','seatour-perf-entrada-1')
SQL = """BEGIN READ ONLY;
SET LOCAL statement_timeout='2000ms';
SELECT json_build_object(
 'database',current_database(),'user',current_user,'stats_reset',d.stats_reset,
 'connections',d.numbackends,'max_connections',current_setting('max_connections')::int,
 'active',(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND state='active' AND pid<>pg_backend_pid()),
 'waiting',(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'),
 'ungranted_locks',(SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid WHERE a.datname=current_database() AND NOT l.granted),
 'xact_commit',d.xact_commit,'xact_rollback',d.xact_rollback,'deadlocks',d.deadlocks,
 'blks_read',d.blks_read,'blks_hit',d.blks_hit,'temp_files',d.temp_files,'temp_bytes',d.temp_bytes,
 'tup_returned',d.tup_returned,'tup_fetched',d.tup_fetched,'tup_inserted',d.tup_inserted,
 'tup_updated',d.tup_updated,'tup_deleted',d.tup_deleted,
 'database_bytes',pg_database_size(current_database()),
 'track_io_timing',current_setting('track_io_timing'),
 'blk_read_time_ms',d.blk_read_time,'blk_write_time_ms',d.blk_write_time)
FROM pg_stat_database d WHERE d.datname=current_database();
COMMIT;"""

def utc(): return datetime.now(timezone.utc).isoformat()
def run(*args, input=None):
    p=subprocess.run(args,input=input,capture_output=True,text=True,encoding='utf-8',
                     errors='replace',timeout=12,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    if p.returncode: raise RuntimeError('Fallo de comando local de observabilidad; no se registra salida sensible')
    return p.stdout.strip()

def guard():
    sys.path.insert(0,str(ROOT/'datos'))
    import administrar
    administrar.run=run
    administrar.guard()  # Solo inspecciones y SELECT. No invocar helpers de escritura.
    identities={}
    for name in NAMES:
        c=json.loads(run('docker','container','inspect',name))[0]
        labels=c['Config']['Labels']
        if labels.get('com.docker.compose.project')!='seatour-perf' or labels.get('com.seatour.environment')!='performance-isolated' or not c['State']['Running']:
            raise ValueError('Contenedor ajeno o detenido')
        identities[name]=c['Id']
    return identities

def postgres(container_id):
    value=json.loads(run('docker','exec',container_id,'psql','-X','-qAt','-v','ON_ERROR_STOP=1',
                         '-U','seatour_perf_user','-d','seatour_perf_db','-c',SQL))
    if value['database']!='seatour_perf_db' or value['user']!='seatour_perf_user':
        raise ValueError('Identidad PostgreSQL ajena')
    return value

class Host:
    def __init__(self): self.previous=None
    def sample(self):
        if os.name!='nt': return {'unavailable':'El muestreo host esta implementado para Windows'}
        idle,kernel,user=wintypes.FILETIME(),wintypes.FILETIME(),wintypes.FILETIME()
        if not ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle),ctypes.byref(kernel),ctypes.byref(user)):
            raise OSError('GetSystemTimes')
        number=lambda x:(x.dwHighDateTime<<32)+x.dwLowDateTime
        current=(number(idle),number(kernel)+number(user))
        cpu=None
        if self.previous:
            total=current[1]-self.previous[1]
            if total>0: cpu=max(0,min(100,100*(1-(current[0]-self.previous[0])/total)))
        self.previous=current
        class Memory(ctypes.Structure):
            _fields_=[('length',wintypes.DWORD),('load',wintypes.DWORD)]+[(n,ctypes.c_ulonglong) for n in
                ['total_phys','avail_phys','total_page','avail_page','total_virtual','avail_virtual','extended']]
        m=Memory();m.length=ctypes.sizeof(m)
        if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)): raise OSError('GlobalMemoryStatusEx')
        return {'cpu_pct':cpu,'ram_used_bytes':m.total_phys-m.avail_phys,'ram_total_bytes':m.total_phys,'ram_pct':m.load,
                'commit_limit_bytes':m.total_page,'commit_available_bytes':m.avail_page}

def docker_stats(ids):
    output=run('docker','stats','--no-stream','--format','{{json .}}',*ids.values())
    rows=[json.loads(line) for line in output.splitlines() if line]
    if {r['Name'] for r in rows}!=set(NAMES): raise ValueError('Muestra incompleta o contenedores reemplazados')
    return rows

def parent_alive(pid):
    if pid is None:return True
    if os.name!='nt':return Path('/proc',str(pid)).exists()
    kernel=ctypes.windll.kernel32
    kernel.OpenProcess.argtypes=[wintypes.DWORD,wintypes.BOOL,wintypes.DWORD]
    kernel.OpenProcess.restype=wintypes.HANDLE
    kernel.WaitForSingleObject.argtypes=[wintypes.HANDLE,wintypes.DWORD]
    kernel.CloseHandle.argtypes=[wintypes.HANDLE]
    handle=kernel.OpenProcess(0x100000,False,pid)
    if not handle:return False
    try:return kernel.WaitForSingleObject(handle,0)==258
    finally:kernel.CloseHandle(handle)

def collect(directory, interval, parent=None, max_seconds=3600):
    directory=Path(directory).resolve()
    allowed=(ROOT/'.local/k6/resultados').resolve()
    if not directory.is_relative_to(allowed) or not (directory/'ejecucion.json').is_file():
        raise ValueError('Destino fuera de resultados aislados o sin metadatos')
    deadline=time.monotonic()+max_seconds
    ids=guard(); host=Host()
    (directory/'monitor-listo.json').write_text(json.dumps({'utc':utc(),'ids':ids}),encoding='utf-8')
    with (directory/'recursos.jsonl').open('x',encoding='utf-8',buffering=1) as output:
        while time.monotonic()<deadline and parent_alive(parent):
            start=time.monotonic(); row={'utc':utc(),'errors':[]}
            for key,fn in [('host',host.sample),('containers',lambda:docker_stats(ids)),('postgres',lambda:postgres(ids[NAMES[1]]))]:
                try: row[key]=fn()
                except Exception as e: row['errors'].append({'component':key,'error':type(e).__name__})
            row['sample_duration_s']=time.monotonic()-start
            output.write(json.dumps(row,ensure_ascii=False)+'\n')
            if (directory/'monitor-stop').exists(): break
            # Espera interrumpible por archivo, no mantiene un comando Docker abierto.
            until=start+interval
            while time.monotonic()<until:
                if (directory/'monitor-stop').exists(): return
                time.sleep(min(.25,max(0,until-time.monotonic())))

def main():
    p=argparse.ArgumentParser();p.add_argument('--directorio',required=True);p.add_argument('--intervalo',type=int,default=10)
    p.add_argument('--padre',type=int);p.add_argument('--max-segundos',type=int,default=3600)
    a=p.parse_args()
    if not 5<=a.intervalo<=300: p.error('intervalo permitido: 5..300 segundos')
    if a.max_segundos<1 or (a.padre is not None and a.padre<1):p.error('limites de proceso invalidos')
    collect(a.directorio,a.intervalo,a.padre,a.max_segundos)
if __name__=='__main__': main()
