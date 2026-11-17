"""Crea evidencia de exportacion ficticia; no ejecuta escenarios ni comandos externos."""
from datetime import datetime, timezone
import json
from pathlib import Path
import uuid
from test_observabilidad import fixture
from reportes import report,compare

def main():
    root=Path(__file__).resolve().parents[2]/'.local/k6/observabilidad-validacion'
    target=root/(datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex[:8])
    a=fixture(target/'sintetica-a');b=fixture(target/'sintetica-b','sintetica-b',1.25)
    report(a);report(b);compare([a,b],target/'comparacion')
    (target/'validacion.json').write_text(json.dumps({'solo_validacion_sintetica':True,'http_requests':0,'k6_run':False,
        'docker_invocado':False,'postgres_consultado':False,'exports':['sintetica-a/reporte.html','sintetica-a/reporte.json',
        'sintetica-b/reporte.html','sintetica-b/reporte.json','comparacion/comparacion.html','comparacion/comparacion.json']},indent=2),encoding='utf-8')
    (root/'ultima.txt').write_text(str(target),encoding='utf-8')
    print('HTML/JSON de validacion sintetica: '+str(target))
if __name__=='__main__':main()
