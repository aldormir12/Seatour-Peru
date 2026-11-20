"""Fixtures deterministas sin dependencias de terceros, red ni datos principales."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import random
import re
import struct
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import uuid
import zlib

ROOT = Path(__file__).resolve().parents[1]
VERSION = 'seatour-perf-sintetico-v1'
PASSWORD = 'Perf-Solo-Pruebas-2026!'
LIMA = timezone(timedelta(hours=-5))
PROFILES = {
    'pequeno': dict(clientes=120, operadores=8, administradores=2, tours=12, salidas=120),
    'mediano': dict(clientes=1200, operadores=24, administradores=3, tours=48, salidas=1200),
    'grande': dict(clientes=12000, operadores=96, administradores=4, tours=192, salidas=12000),
}
CATEGORIES = ['sexual', 'sexual/minors', 'harassment', 'harassment/threatening', 'hate',
              'hate/threatening', 'illicit', 'illicit/violent', 'self-harm', 'self-harm/intent',
              'self-harm/instructions', 'violence', 'violence/graphic']


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode('utf-8')


def money(value):
    return Decimal(value).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)


def huella(*values):
    h = hashlib.sha256()
    for value in values:
        b = str(value).encode('utf-8')
        h.update(struct.pack('>I', len(b)))
        h.update(b)
    return h.hexdigest()


def png(seed, pixels):
    """Imagen geométrica local; no originales, fotos personales ni proveedores."""
    digest = hashlib.sha256(str(seed).encode()).digest()
    raw = bytearray()
    for y in range(pixels):
        raw.append(0)
        for x in range(pixels):
            raw.extend(((digest[0] + x * 3 + y) % 256,
                        (digest[1] + y * 3 + x // 8) % 256,
                        (digest[2] + (x // 16 + y // 16) * 19) % 256))
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', pixels, pixels, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b'')


def text_copy(value):
    if value is None:
        return r'\N'
    if isinstance(value, bool):
        return 't' if value else 'f'
    if isinstance(value, datetime):
        value = value.isoformat()
    if isinstance(value, bytes):
        value = '\\x' + value.hex()
    return str(value).replace('\\', '\\\\').replace('\t', '\\t').replace('\n', '\\n').replace('\r', '\\r')


class Dataset:
    def __init__(self, destination, options):
        self.dest = Path(destination)
        self.dest.mkdir(parents=True, exist_ok=False)
        self.options = options
        self.handles = {}
        self.columns = {}
        self.counts = {}
        self.files = {}

    def row(self, table, **values):
        if table not in self.handles:
            self.handles[table] = (self.dest / (table + '.copy')).open('w', encoding='utf-8', newline='\n')
            self.columns[table] = list(values)
            self.counts[table] = 0
        assert list(values) == self.columns[table], table
        self.handles[table].write('\t'.join(text_copy(v) for v in values.values()) + '\n')
        self.counts[table] += 1
        return self.counts[table]

    def photo(self, category, identity):
        name = str(uuid.uuid5(uuid.NAMESPACE_URL, f'{VERSION}/{self.options["semilla"]}/{category}/{identity}')) + '.png'
        relative = category + '/' + name
        data = png(relative, self.options['pixeles'])
        path = self.dest / 'uploads' / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        self.files[relative] = {'sha256': sha(data), 'bytes': len(data)}
        return name

    def close(self):
        for stream in self.handles.values():
            stream.close()


def generate(destination, profile='pequeno', seed=20261026, reference=None, scale=1,
             departures=None, comments=6, photos=2, pixels=128):
    if profile not in PROFILES or not 1 <= scale <= 20 or not 0 <= comments <= 30 or not 1 <= photos <= 5 or not 32 <= pixels <= 1024:
        raise ValueError('Parametros fuera de rango')
    config = {k: v * scale for k, v in PROFILES[profile].items()}
    if departures is not None:
        if not 20 <= departures <= 240000:
            raise ValueError('Salidas debe estar entre 20 y 240000')
        config['salidas'] = departures
    now = datetime.fromisoformat(reference.replace('Z', '+00:00')) if reference else datetime.now(timezone.utc).replace(microsecond=0)
    if now.utcoffset() is None:
        raise ValueError('InstanteBase debe incluir zona horaria')
    now = now.astimezone(timezone.utc)
    options = dict(version=VERSION, perfil=profile, semilla=seed, instante_base=now.isoformat(), escala=scale,
                   comentarios_por_experiencia=comments, fotos_por_experiencia=photos, pixeles=pixels, **config)
    d = Dataset(destination, options)
    rng = random.Random(seed)
    nc, no, na, nt, ns = (config[k] for k in ['clientes','operadores','administradores','tours','salidas'])
    # Mismo algoritmo, salt, iteraciones y longitud que PasswordConfig v5_8. Una
    # credencial pública de fixture evita hacer PBKDF2 N veces al poblar volúmenes grandes.
    salt = hashlib.sha256(f'{VERSION}:{seed}:password'.encode()).digest()[:16]
    password_hash = (salt + hashlib.pbkdf2_hmac('sha256', PASSWORD.encode(), salt, 310000, dklen=32)).hex()
    epoch = now - timedelta(days=ns // max(1, no * 4) + 500)
    accounts = {}
    for role_id, role in enumerate(['ADMIN','OPERADOR','CLIENTE'], 1):
        d.row('roles', id=role_id, nombre=role)
        count = {'ADMIN':na,'OPERADOR':no,'CLIENTE':nc}[role]
        accounts[role] = []
        for i in range(count):
            uid = len(accounts['ADMIN']) + len(accounts.get('OPERADOR', [])) + len(accounts.get('CLIENTE', [])) + 1
            accounts[role].append(uid)
            d.row('usuarios', id=uid, activo=True, nombre=f'{role.title()} Sintetico {i+1:06d}', apellido='Fixture Sin Identidad Real',
                  correo=f'{role.lower()}{i+1:06d}@seatour-perf.example.invalid', password=password_hash, rol_id=role_id,
                  preferencias_configuradas=role == 'CLIENTE', presupuesto_maximo=money(300 + i % 15 * 25),
                  duracion_preferida_minutos=120, horario_preferido='MANANA', nivel_actividad='MODERADO', tipo_grupo='FAMILIA',
                  fecha_creacion=epoch, ultimo_login_exitoso=None)
            if role == 'CLIENTE':
                d.row('usuario_horarios_preferidos', usuario_id=uid, orden=0, horario='MANANA')
            if i % 10 == 0:
                d.row('fotos_perfil', usuario_id=uid, tipo='image/png', contenido=png(uid, 32))
    for i in range(1, 5):
        d.row('categorias_tour', id=i, nombre=f'Categoria Sintetica {i}', descripcion='Catalogo ficticio para rendimiento', activo=True)
    extras = [('Traslado desde hotel', 'POR_PERSONA', 5), ('Almuerzo', 'POR_PERSONA', 15), ('Fotografía profesional', 'POR_RESERVA', 15)]
    for i, (name, kind, price) in enumerate(extras, 1):
        d.row('adicionales', id=i, nombre=name, descripcion='Adicional de fixture sin proveedor externo', tipo_cobro=kind, precio=money(price), activo=True)
    for i in range(1, nt+1):
        image = d.photo('tours', i)
        d.row('tours', id=i, activo=True, descripcion=f'DATOS SINTETICOS. Recorrido ficticio {i} para pruebas, sin proveedor real.',
              duracion_minutos=120, imagen_url='/api/tours/imagenes/'+image, nombre=f'Tour Sintetico {i:05d}',
              precio_base=money(60+(i % 10)*10), zona_maritima=['MANCORA','LOS_ORGANOS','CABO_BLANCO','TALARA'][(i-1)%4], categoria_tour_id=(i-1)%4+1)
        for j in range(1, 4):
            d.row('tour_adicionales', tour_id=i, adicional_id=j)
    for i in range(no):
        image = d.photo('embarcaciones', i+1)
        d.row('embarcaciones', id=i+1, nombre=f'Nave Sintetica {i+1:05d}', matricula=f'ST-{i+1:05d}-PF', capacidad=20 if i%2 == 0 else 40,
              estado='ACTIVA', activo=True, tipo='EMBARCACION_TURISTICA', imagen_url='/api/embarcaciones/imagenes/'+image)
    for i, uid in enumerate(accounts['CLIENTE']):
        d.row('usuario_categorias_favoritas', usuario_id=uid, categoria_id=i%4+1)

    def notification(uid, key, kind, time, message, read=False):
        nid = d.counts.get('notificaciones', 0)+1
        d.row('notificaciones', id=nid, usuario_id=uid, clave_deduplicacion=key, tipo=kind, titulo='Notificacion sintetica',
              mensaje=message, creada_en=time, leida_en=time+timedelta(minutes=1) if read else None)

    def experience(reserve, uid, end, tid):
        pid = d.counts.get('experiencias_publicaciones', 0)+1
        created = end+timedelta(hours=2)
        description = f'DATOS SINTETICOS. Experiencia ficticia numero {pid}: paseo tranquilo y atencion de prueba.'
        scenario = pid % 10
        hidden = scenario == 2
        deleted = scenario == 9
        preventive = {1:'REVISION_ADMIN',3:'PENDIENTE_OPENAI',4:'PENDIENTE_GROQ'}.get(scenario, 'PUBLICADO')
        d.row('experiencias_publicaciones', id=pid, reserva_id=reserve, descripcion=description,
              creada_en=created, actualizada_en=created+timedelta(minutes=30), eliminada_en=created+timedelta(minutes=30) if deleted else None,
              oculta=hidden, version=0, estado_publicacion_ia=preventive, autor_oficial_id=None)
        file_refs = []
        for position in range(1, photos+1):
            name = d.photo('experiencias', f'{pid}/{position}')
            fid = d.counts.get('experiencias_fotografias', 0)+1
            d.row('experiencias_fotografias', id=fid, publicacion_id=pid, archivo=name, posicion=position)
            file_refs.append((fid,name,position))
        content_hash = huella(description, *[x for _, name, pos in file_refs for x in (name,pos)])
        context_hash = sha((content_hash+':-').encode())
        comment_refs = []
        principal = None
        for j in range(comments):
            cid = d.counts.get('experiencias_comentarios', 0)+1
            author = accounts['CLIENTE'][(pid+j+7)%nc] if j%3 else accounts['OPERADOR'][pid%no]
            # Los comentarios se escribieron antes de una eventual retencion/ocultacion.
            body = f'Comentario sintetico {cid}: gracias por compartir este recorrido de prueba.'
            parent = principal if j%2 else None
            if parent is None:
                principal = cid
            d.row('experiencias_comentarios', id=cid, publicacion_id=pid, autor_id=author, texto=body,
                  creada_en=created+timedelta(minutes=1, seconds=j), actualizada_en=created+timedelta(minutes=1, seconds=j),
                  eliminada_en=None, oculto=False, version=0, principal_id=parent, en_respuesta_a_id=parent,
                  estado_publicacion_ia='PUBLICADO', aviso_pendiente=False)
            comment_refs.append((cid, body))
            if author != uid:
                notification(uid, f'EXPERIENCIA_COMENTARIO:{pid}:{cid}', 'EXPERIENCIA_COMENTARIO', created+timedelta(minutes=2),
                             f'Interaccion sintetica en experiencia #{pid}.', j%2 == 0)
        for j in range(2):
            liker = accounts['CLIENTE'][(pid+j+1)%nc]
            if liker == uid:
                liker = accounts['CLIENTE'][(pid+j+10)%nc]
            lid = d.counts.get('experiencias_me_gusta', 0)+1
            d.row('experiencias_me_gusta', id=lid, publicacion_id=pid, usuario_id=liker, creada_en=created+timedelta(minutes=3))
        targets = [('TEXTO_PUBLICACION',None,None,None,description,sha(description.encode()),context_hash)]
        targets += [('IMAGEN',None,fid,name,None,d.files['experiencias/'+name]['sha256'],context_hash) for fid,name,_ in file_refs]
        if comment_refs:
            cid, body = comment_refs[0]
            targets.append(('TEXTO_COMENTARIO',cid,None,None,body,sha(body.encode()),context_hash))
        first_eval = None
        for kind, cid, fid, filename, body, digest, context in targets:
            eid = d.counts.get('experiencias_evaluaciones_ia', 0)+1
            if first_eval is None:
                first_eval = eid
            state = {3:'PENDIENTE',4:'EN_PROCESO',5:'OBSOLETA'}.get(scenario,'COMPLETADA')
            decision = {1:'REVISION',2:'BLOQUEADO'}.get(scenario,'APROBADO') if state == 'COMPLETADA' else None
            objective = fid if kind == 'IMAGEN' else cid if kind == 'TEXTO_COMENTARIO' else pid
            requested = created+timedelta(minutes=10)
            d.row('experiencias_evaluaciones_ia', id=eid, publicacion_id=pid, comentario_id=cid, fotografia_id=fid,
                  archivo_imagen=filename, texto=body, tipo=kind, clave_objetivo=f'{kind}:{objective}',
                  version_contenido=0, version_publicacion=0, huella_entrada=digest, huella_contexto=context,
                  modelo='fixture-ia-sin-proveedor', politica='fixture-sintetica-v1', estado=state, decision=decision,
                  modelo_respuesta='fixture-ia-sin-proveedor' if decision else None, marcado=decision != 'APROBADO' if decision else None,
                  solicitada_en=requested, iniciada_en=requested+timedelta(seconds=1) if state != 'PENDIENTE' else None,
                  evaluada_en=requested+timedelta(seconds=2) if decision else None, aplicada_en=None,
                  reintentar_en=None, ultima_falla_en=None, vence_en=requested+timedelta(minutes=5) if state == 'EN_PROCESO' else None,
                  token=uuid.uuid5(uuid.NAMESPACE_URL,f'{seed}/lease/{eid}') if state == 'EN_PROCESO' else None,
                  intentos=0 if state == 'PENDIENTE' else 1, ultimo_error=None,
                  motivo_no_aplicacion='SIMULACION_SIN_ACCIONES_AUTOMATICAS' if decision == 'BLOQUEADO' else None,
                  version=0, reintentos_agotados=False)
            if decision:
                for category in CATEGORIES:
                    flagged = decision == 'BLOQUEADO' and category in ['violence','violence/graphic'] or decision == 'REVISION' and category == 'harassment'
                    d.row('experiencias_evaluaciones_ia_categorias', evaluacion_id=eid, categoria=category, marcada=flagged,
                          puntuacion=.999 if flagged else .0001, aplica_texto=kind != 'IMAGEN', aplica_imagen=kind == 'IMAGEN')
            if kind == 'TEXTO_PUBLICACION' and decision == 'REVISION':
                xid = d.counts.get('experiencias_evaluaciones_contextuales', 0)+1
                d.row('experiencias_evaluaciones_contextuales', id=xid, evaluacion_id=eid, modelo='fixture-contextual-sin-proveedor',
                      politica='fixture-sintetica-v1', huella_politica=sha(b'fixture-sintetica-v1'), estado='COMPLETADA',
                      decision_final='REVISION', decision_contextual='REVISION', categoria='OTRO',
                      explicacion='SIMULACION LOCAL: no es una respuesta de Groq.', revision_humana=True,
                      modelo_respuesta='fixture-contextual-sin-proveedor', creada_en=requested+timedelta(seconds=3),
                      iniciada_en=requested+timedelta(seconds=4), evaluada_en=requested+timedelta(seconds=5),
                      finalizada_en=requested+timedelta(seconds=6), intentos=1, fallos=0, tokens_entrada=0, tokens_salida=0,
                      tokens_total=0, motivo='SIMULACION_LOCAL', version=0)
        d.row('experiencias_ia_cola', clave=f'PUBLICACION:{pid}', publicacion_id=pid, comentario_id=None, revision=1,
              procesada=0 if scenario in (3,4) else 1, disponible_en=created+timedelta(minutes=10), token=None, vence_en=None,
              intentos=0, agotado=False, ultimo_error=None)
        if scenario in (1,2,6):
            iid = d.counts.get('experiencias_incidentes', 0)+1
            closed = scenario == 6
            state = 'CERRADO' if closed else 'EN_REVISION' if hidden else 'ABIERTO'
            reviewed = created+timedelta(minutes=25)
            d.row('experiencias_incidentes', id=iid, publicacion_id=pid, comentario_id=None, estado=state, ciclo=1,
                  resolucion='SIN_INFRACCION' if closed else None, huella_revisada=content_hash if closed else None,
                  version_revisada=0 if closed else None, medidas_tomadas=hidden,
                  creada_en=created+timedelta(minutes=15), actualizada_en=reviewed, cerrada_en=reviewed if closed else None, version=0)
            did = d.counts.get('experiencias_denuncias', 0)+1
            d.row('experiencias_denuncias', id=did, incidente_id=iid, denunciante_id=accounts['CLIENTE'][(pid+17)%nc], ciclo=1,
                  motivo='OTRO', detalle='Denuncia ficticia de laboratorio', evidencia=description,
                  huella_contenido=content_hash, version_contenido=0, creada_en=created+timedelta(minutes=15))
            for action, before, after, origin, actor, minute in [('ABIERTO',None,'ABIERTO','USUARIO',accounts['CLIENTE'][(pid+17)%nc],15),
                    ('DENUNCIA_REGISTRADA','ABIERTO','ABIERTO','USUARIO',accounts['CLIENTE'][(pid+17)%nc],16)] + (
                    [('EN_REVISION','ABIERTO','EN_REVISION','ADMIN',accounts['ADMIN'][0],18)] if hidden or closed else []) + (
                    [('OCULTADO','EN_REVISION','EN_REVISION','ADMIN',accounts['ADMIN'][0],20)] if hidden else
                    [('CERRADO','EN_REVISION','CERRADO','ADMIN',accounts['ADMIN'][0],25)] if closed else []):
                event = d.counts.get('experiencias_eventos_moderacion',0)+1
                d.row('experiencias_eventos_moderacion', id=event, publicacion_id=pid, comentario_id=None, incidente_id=iid,
                      actor_id=actor, ciclo=1, origen=origin, accion=action, estado_anterior=before, estado_nuevo=after,
                      resolucion='SIN_INFRACCION' if action == 'CERRADO' else None, medidas_tomadas=hidden,
                      oculto_anterior=False, oculto_nuevo=action == 'OCULTADO', detalle='HISTORIAL SINTETICO; sin ejecucion IA real.',
                      evidencia=description, huella_contenido=content_hash, version_contenido=0,
                      creada_en=created+timedelta(minutes=minute), evaluacion_ia_id=first_eval if action == 'OCULTADO' else None)

    for index in range(ns):
        sid = index+1
        past = index < ns//2
        ordinal = index if past else index-ns//2
        boat = ordinal % no+1
        round_ = ordinal//no
        day_offset = -(round_//4+5) if past else round_//4+5
        date = now.astimezone(LIMA).date()+timedelta(days=day_offset)
        start = datetime.combine(date, datetime.min.time(), LIMA).replace(hour=[6,10,14,18][round_%4])
        end = start+timedelta(minutes=120)
        state = ('CANCELADA' if index%10 == 0 else 'NO_REALIZADA' if index%10 == 1 else 'COMPLETADA') if past else 'PROGRAMADA'
        tid = index%nt+1
        base = money(60+(tid%10)*10)
        occupied = 0
        for j in range(6):
            rid = d.counts.get('reservas',0)+1
            uid = accounts['CLIENTE'][(ordinal*6+j)%nc]
            n, adults, elder = rng.randrange(2), rng.randrange(1,3), rng.randrange(2)
            if sid%10 == 3:
                n, adults, elder = 1, 2, 1
            passengers = n+adults+elder
            reserve_state = 'CANCELADA' if state in ['CANCELADA','NO_REALIZADA'] or j == 5 else 'CONFIRMADA' if past or j < 3 else 'PENDIENTE'
            created = start.astimezone(timezone.utc)-timedelta(days=7) if past else now-timedelta(minutes=2, seconds=j)
            expired = reserve_state == 'CANCELADA' and j%2 == 1
            if not past and reserve_state == 'CANCELADA':
                created = now-timedelta(hours=1)
            confirmed = reserve_state == 'CONFIRMADA' or reserve_state == 'CANCELADA' and not expired
            extra_id = rid%3+1
            extra_name, extra_kind, extra_price = extras[extra_id-1]
            quantity = passengers if extra_kind == 'POR_PERSONA' else 1
            extra_total = money(extra_price*quantity)
            subtotal = money(base*Decimal('.70'))*n + base*adults + money(base*Decimal('.80'))*elder
            total = subtotal+extra_total
            cancelled_at = created+timedelta(minutes=16 if expired else 10) if reserve_state == 'CANCELADA' else None
            d.row('reservas', id=rid, cliente_id=uid, salida_id=sid, pasajeros=passengers, ninos=n, adultos=adults, adultos_mayores=elder,
                  precio_unitario=base, precio_total=total, subtotal_adicionales=extra_total, estado=reserve_state, creada_en=created,
                  confirmada_en=created+timedelta(minutes=1) if confirmed else None, cancelada_en=cancelled_at,
                  vence_en=created+timedelta(minutes=15), vencida=expired, plan_operacion_id=None, plan_seleccion_original=None, revision=0)
            d.row('reserva_adicionales', id=rid, reserva_id=rid, adicional_id=extra_id, nombre=extra_name,
                  descripcion='Adicional de fixture sin proveedor externo', tipo_cobro=extra_kind, cantidad=quantity,
                  precio_unitario=money(extra_price), subtotal=extra_total)
            if reserve_state != 'CANCELADA':
                occupied += passengers
            payid = d.counts.get('pagos',0)+1
            d.row('pagos', id=payid, reserva_id=rid, reserva_aprobada_id=rid if confirmed else None, monto=total,
                  creado_en=created+timedelta(minutes=1), estado='APROBADO' if confirmed else 'RECHAZADO',
                  metodo='YAPE' if rid%2 else 'TARJETA', marca=None, ultimos4=None,
                  motivo_rechazo=None if confirmed else 'SIMULACION_SIN_COBRO_REAL')
            notification(uid,f'RESERVA_CREADA:{rid}','RESERVA_CREADA',created, f'Reserva sintetica #{rid}. Sin cobro real.', rid%2 == 0)
            if reserve_state != 'PENDIENTE':
                notification(uid,f'RESERVA_{reserve_state}:{rid}',f'RESERVA_{reserve_state}', cancelled_at if reserve_state == 'CANCELADA' else created+timedelta(minutes=1),
                             f'Estado sintetico de reserva #{rid}: {reserve_state}.', rid%3 == 0)
            if state == 'COMPLETADA' and reserve_state == 'CONFIRMADA':
                if j%2 == 0:
                    experience(rid, uid, end, tid)
                d.row('resenas', id=d.counts.get('resenas',0)+1, reserva_id=rid, tour_id=tid, puntuacion=rid%5+1,
                      comentario=f'Resena sintetica {rid}. Experiencia ficticia de laboratorio.', creada_en=end+timedelta(hours=1))
        capacity = 20 if boat%2 == 1 else 40
        assert 0 <= occupied <= capacity
        d.row('salidas_programadas', id=sid, tour_id=tid, embarcacion_id=boat, operador_id=accounts['OPERADOR'][boat-1],
              fecha=date, hora_salida=start.strftime('%H:%M:%S'), cupos_disponibles=capacity-occupied, estado=state,
              es_demo=False, cambio_operativo_consumido=False, inicio_real=start.replace(tzinfo=None) if state == 'COMPLETADA' else None,
              fin_real=end.replace(tzinfo=None) if state == 'COMPLETADA' else None,
              motivo_cancelacion='CONDICIONES_MARITIMAS' if state == 'CANCELADA' else None,
              fecha_cancelacion=(start-timedelta(days=1)).replace(tzinfo=None) if state == 'CANCELADA' else None)
    d.row('experiencias_ia_cuota', id=1, minuto=now, dia=now.astimezone(LIMA).date(), solicitudes_minuto=0, solicitudes_dia=0, bloqueada_hasta=None)
    d.close()
    manifest = dict(opciones=options, tablas=d.counts, columnas=d.columns, archivos=d.files,
                    cuentas_muestra={role: f'{role.lower()}000001@seatour-perf.example.invalid' for role in accounts},
                    password_fixture=PASSWORD, tarifas={'NINO':30,'ADULTO':0,'ADULTO_MAYOR':20})
    marker = dict(version=VERSION, proyecto='seatour-perf', volumen='seatour_perf_uploads_data', dataset=sha(canonical(options)))
    (d.dest/'uploads'/'.seatour-perf-sintetico.json').write_bytes(canonical(marker))
    manifest['marker'] = marker
    manifest['copias_sha256'] = {t: sha((d.dest/(t+'.copy')).read_bytes()) for t in d.counts}
    (d.dest/'manifest.json').write_bytes(canonical(manifest))
    return manifest


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('destino', type=Path)
    p.add_argument('--perfil', choices=PROFILES, default='pequeno')
    p.add_argument('--semilla', type=int, default=20261026)
    p.add_argument('--instante-base')
    p.add_argument('--escala', type=int, default=1)
    p.add_argument('--salidas', type=int)
    p.add_argument('--comentarios', type=int, default=6)
    p.add_argument('--fotos', type=int, default=2)
    p.add_argument('--pixeles', type=int, default=128)
    a = p.parse_args()
    m = generate(a.destino, a.perfil, a.semilla, a.instante_base, a.escala, a.salidas, a.comentarios, a.fotos, a.pixeles)
    print(json.dumps({'opciones':m['opciones'], 'registros':sum(m['tablas'].values()), 'archivos':len(m['archivos'])}))
