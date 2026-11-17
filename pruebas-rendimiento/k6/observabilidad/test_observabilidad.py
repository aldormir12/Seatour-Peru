"""Validacion totalmente offline: ninguna invocacion Docker/k6/HTTP."""
from datetime import datetime, timezone, timedelta
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import monitor
import reportes as r

BASE=datetime(2026,10,26,12,tzinfo=timezone.utc)
def fixture(directory,run_id='sintetica-a',factor=1):
    directory=Path(directory);directory.mkdir(parents=True,exist_ok=True)
    config={'niveles':[5],'rampa':'1s','duracion':'2s','pausa_s':2,'monitor_habilitado':True,'monitor_intervalo_s':10}
    meta={'proyecto':'seatour-perf','id':run_id,'inicio_utc':BASE.isoformat(),'fin_utc':(BASE+timedelta(seconds=30)).isoformat(),
          'configuracion':config,'dataset':'fixture-validacion-local','hashes':{'demo':'abc'},'commit':'fixture',
          'k6_exit_code':0,'monitor_estado':'finalizado','validacion_sintetica':True}
    r.write(directory/'ejecucion.json',meta)
    with (directory/'metricas.json').open('w',encoding='utf-8') as f:
        f.write(json.dumps({'type':'Metric','metric':'http_reqs','data':{}})+'\n')
        for i,v in enumerate([10,20,30,40,50]):
            tags={'scenario':'integral','recorrido':'cliente','status':'500' if i==4 else '200'}
            for name,value in [('http_req_duration',v*factor),('http_reqs',1),('http_req_failed',int(i==4)),('checks',int(i!=4))]:
                f.write(json.dumps({'type':'Point','metric':name,'data':{'value':value,'time':(BASE+timedelta(seconds=i)).isoformat(),'tags':tags}})+'\n')
    native={'metrics':{'http_req_duration':{'values':{'avg':30*factor,'p(90)':46*factor,'p(95)':48*factor,'p(99)':49.6*factor}},
                       'http_req_failed':{'values':{'rate':.2},'thresholds':{'rate<0.01':{'ok':False}}}}}
    r.write(directory/'resumen-seatour-perf.json',native)
    with (directory/'recursos.jsonl').open('w',encoding='utf-8') as f:
        for i in range(2):
            pg={k:100+i*10 for k in r.COUNTERS}
            pg.update(stats_reset='2026-10-26',connections=4,active=2,waiting=0,ungranted_locks=0)
            f.write(json.dumps({'utc':(BASE+timedelta(seconds=i*10)).isoformat(),'errors':[],
                'host':{'cpu_pct':10+i,'ram_pct':70,'ram_used_bytes':8000000000},'postgres':pg,
                'containers':[{'Name':name,'CPUPerc':'12.5%','MemPerc':'8.1%','MemUsage':'80MiB / 1GiB','PIDs':'10'} for name in monitor.NAMES]})+'\n')
    return directory

class ReportingTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
        # Si un test intenta lanzar un comando local por accidente, debe fallar.
        self.block=patch('subprocess.run',side_effect=AssertionError('No subprocess en validacion offline'));self.block.start()
    def tearDown(self):self.block.stop();self.tmp.cleanup()
    def test_summary_and_dimensions(self):
        result=r.report(fixture(self.root/'a'));g=result['k6']['groups']['global']
        self.assertEqual(g['requests'],5);self.assertEqual(g['avg_ms'],30)
        self.assertAlmostEqual(g['rps'],1.25);self.assertEqual(g['http_failed_rate'],.2)
        self.assertEqual(g['http_status_errors'],1);self.assertEqual(g['checks_rate'],.8)
        self.assertGreaterEqual(g['p95_ms'],48);self.assertLessEqual(g['p95_ms'],48*1.01)
        self.assertEqual(result['k6']['native_latency']['http_req_duration']['p(95)'],48)
        self.assertIn('scenario:integral',result['k6']['groups']);self.assertIn('recorrido:cliente',result['k6']['groups'])
    def test_partial_and_missing_data(self):
        d=fixture(self.root/'a');(d/'resumen-seatour-perf.json').unlink();(d/'recursos.jsonl').unlink()
        (d/'metricas.json').write_text('{truncado\n',encoding='utf-8')
        result=r.report(d)
        self.assertFalse(result['complete']);self.assertEqual(result['k6']['malformed_lines'],1)
        self.assertEqual(result['k6']['groups'],{});self.assertIsNone(result['resources']['pg_last'])
    def test_resource_deltas_and_reset(self):
        d=fixture(self.root/'a');result=r.resources(d)
        self.assertEqual(result['pg_delta']['xact_commit'],10);self.assertEqual(result['pg_delta']['commits_per_s'],1)
        path=d/'recursos.jsonl';rows=[json.loads(s) for s in path.read_text().splitlines()]
        rows[1]['postgres']['stats_reset']='cambiado';path.write_text('\n'.join(map(json.dumps,rows)))
        self.assertTrue(r.resources(d)['pg_stats_reset_detected']);self.assertEqual(r.resources(d)['pg_delta'],{})
    def test_html_is_self_contained_and_escaped(self):
        d=fixture(self.root/'a');meta=r.load(d/'ejecucion.json');meta['id']='<script>alert(1)</script>';r.write(d/'ejecucion.json',meta)
        r.report(d);text=(d/'reporte.html').read_text(encoding='utf-8')
        self.assertIn('&lt;script&gt;',text);self.assertNotIn('<script>',text)
        self.assertNotIn('src="http',text);self.assertNotIn('href="http',text)
        self.assertIn('VALIDACIÓN SINTÉTICA',text)
    def test_comparison(self):
        a=fixture(self.root/'a');b=fixture(self.root/'b','sintetica-b',2)
        r.report(a);r.report(b);result=r.compare([a,b],self.root/'comparacion')
        self.assertAlmostEqual(result['rows'][1]['p95_delta_pct'],100,places=6)
        self.assertEqual(len(result['groups']),6);self.assertTrue(result['warnings'])
    def test_phase_boundaries(self):
        c={'niveles':[5,20],'rampa':'1s','duracion':'2s'}
        self.assertEqual(r.phase(.5,c),'rampa_5');self.assertEqual(r.phase(1,c),'nivel_5')
        self.assertEqual(r.phase(3,c),'rampa_20');self.assertEqual(r.phase(6,c),'bajada_o_gracia')
    def test_monitor_offline_and_pinned_containers(self):
        with patch.object(monitor,'ROOT',self.root):
            d=self.root/'.local/k6/resultados/a';d.mkdir(parents=True)
            (d/'ejecucion.json').write_text('{}');(d/'monitor-stop').touch()
            ids={n:'id-'+str(i) for i,n in enumerate(monitor.NAMES)}
            with patch.object(monitor,'guard',return_value=ids),patch.object(monitor.Host,'sample',return_value={'ram_pct':40}),patch.object(monitor,'docker_stats',return_value=[]),patch.object(monitor,'postgres',return_value={}) as pg:
                monitor.collect(d,10)
                pg.assert_called_once_with(ids[monitor.NAMES[1]])
            self.assertEqual(len((d/'recursos.jsonl').read_text().splitlines()),1)
            with self.assertRaises(ValueError):monitor.collect(self.root/'fuera',10)
    def test_postgres_is_read_only_and_fixed_database(self):
        result={'database':'seatour_perf_db','user':'seatour_perf_user'}
        with patch.object(monitor,'run',return_value=json.dumps(result)) as cmd:
            monitor.postgres('id-pinned')
            args=cmd.call_args.args
            self.assertIn('id-pinned',args);self.assertIn('seatour_perf_db',args)
            self.assertIn('BEGIN READ ONLY',args[-1]);self.assertIn('statement_timeout',args[-1])
        with patch.object(monitor,'run',return_value='{"database":"seatour_db","user":"real"}'):
            with self.assertRaises(ValueError):monitor.postgres('id-pinned')
    def test_docker_memory_units(self):
        self.assertEqual(r.byte_size('80MiB'),80*1024**2)
        self.assertEqual(r.byte_size('1.5GB'),1.5*1000**3)
        self.assertIsNone(r.byte_size('N/A'))
    def test_bad_project_is_rejected(self):
        d=fixture(self.root/'a');m=r.load(d/'ejecucion.json');m['proyecto']='seatour';r.write(d/'ejecucion.json',m)
        with self.assertRaises(ValueError):r.report(d)

if __name__=='__main__':unittest.main()
