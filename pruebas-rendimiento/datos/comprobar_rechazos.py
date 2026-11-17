"""Pruebas SQL negativas en transacciones revertidas, exclusivamente en seatour-perf."""
from pathlib import Path
import subprocess
from administrar import guard, sql, LOCAL, PG, USER, DB


def main():
    guard()
    reference=sql('SELECT precio_total FROM reservas WHERE id=1')
    validators=(Path(__file__).parent/'validar.sql').read_text()
    cases=[('total_incorrecto','UPDATE reservas SET precio_total=precio_total+1 WHERE id=1;', 'pasajeros_y_tarifas'),
           ('cupos_incorrectos','UPDATE salidas_programadas SET cupos_disponibles=cupos_disponibles+1 WHERE id=1;', 'capacidad_y_cupos'),
           ('fk_inexistente',"INSERT INTO experiencias_me_gusta(id,publicacion_id,usuario_id,creada_en) VALUES (999999999,999999999,1,CURRENT_TIMESTAMP);",'foreign key')]
    results=[]
    for name, mutation, expected in cases:
        query='BEGIN;\n'+mutation+'\n'+validators+'\nROLLBACK;'
        p=subprocess.run(['docker','exec',PG,'psql','-X','-v','ON_ERROR_STOP=1','-U',USER,'-d',DB,'-c',query],capture_output=True,text=True,encoding='utf-8',errors='replace')
        if p.returncode==0 or expected not in p.stderr:
            raise RuntimeError('La validacion no rechazo el caso '+name)
        results.append(name)
    if sql('SELECT precio_total FROM reservas WHERE id=1')!=reference:
        raise RuntimeError('Una prueba negativa confirmo datos indebidamente')
    sql('BEGIN;\n'+validators+'\nROLLBACK;')
    (LOCAL/'rechazos.txt').write_text('\n'.join(results)+'\nTodas las transacciones revirtieron; integridad conservada.\n',encoding='utf-8')
    print('OK: 3 casos invalidos rechazados y revertidos; datos aislados conservados.')


if __name__=='__main__':
    main()
