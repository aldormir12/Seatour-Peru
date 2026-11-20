import http from 'k6/http';
import encoding from 'k6/encoding';
import {check, sleep} from 'k6';
import exec from 'k6/execution';
import {Counter, Rate, Trend} from 'k6/metrics';
import {SharedArray} from 'k6/data';

const BASE = __ENV.BASE_URL || 'http://127.0.0.1:18080';
if (BASE !== 'http://127.0.0.1:18080') throw Error('Destino rechazado: solo seatour-perf en 127.0.0.1:18080');
const levels = (__ENV.NIVELES || '5,20,50,100,200').split(',').map(Number);
if (!levels.length || levels.some((v,i)=>![5,20,50,100,200].includes(v)||(i>0&&v<=levels[i-1]))) throw Error('NIVELES invalidos');
function duration(name, fallback) {
  const v=__ENV[name]||fallback;
  if (!/^[1-9][0-9]*(s|m)$/.test(v)) throw Error(name+' debe ser entero positivo en s o m');
  return v;
}
const ramp=duration('RAMPA','30s'), hold=duration('DURACION','2m');
const pause=Number(__ENV.PAUSA||2);
if (!Number.isFinite(pause)||pause<0.1||pause>120) throw Error('PAUSA fuera de 0.1..120 segundos');
const max=Math.max(...levels);
const picture=open('./ficticia.png','b');
const fixture=new SharedArray('catalogo aislado',()=>[JSON.parse(open('../.local/k6/catalogo.json'))])[0];
if (fixture.proyecto!=='seatour-perf'||fixture.base!==BASE||!fixture.dataset) throw Error('Catalogo ajeno');
const counts={ADMIN:Math.ceil(max/100),OPERADOR:Math.ceil(max*.04),CLIENTE:Math.floor(max*.55)};
counts.VISITANTE=max-counts.ADMIN-counts.OPERADOR-counts.CLIENTE;
const slots=[];
// Intercalado: desde 5 VUs hay visitante, cliente, operador y administrador.
while(slots.length<max) for(const role of ['ADMIN','OPERADOR','CLIENTE','VISITANTE','CLIENTE']) {
  const index=slots.filter(s=>s.role===role).length;
  if(index<counts[role]) slots.push({role,index});
}
for(const role of ['ADMIN','OPERADOR','CLIENTE']) {
  if(fixture.cuentas[role].length<counts[role]) throw Error('Faltan cuentas exclusivas '+role);
  const emails=fixture.cuentas[role].map(a=>a.correo);
  if(new Set(emails).size!==emails.length||emails.some(e=>! /^(admin|operador|cliente)[0-9]{6}@seatour-perf\.example\.invalid$/.test(e))) throw Error('Cuentas invalidas');
}
for(let i=0;i<counts.CLIENTE;i++) {
  const a=fixture.cuentas.CLIENTE[i];
  if(i%3===0&&!a.salida) throw Error('Falta salida exclusiva cliente '+i+'; preparar mas salidas sinteticas');

}
const journeys=['visitante','cliente','reservas','experiencias','comentarios','resenas','notificaciones','operador','administrador','moderacion','live','autenticacion'];
const latency=new Trend('recorrido_ms',true), errors=new Rate('recorrido_error');
const requests=new Counter('solicitudes_recorrido'), skips=new Counter('operaciones_no_cubiertas');
const cleanup=new Counter('limpieza_fallida');
const thresholds={http_req_failed:['rate<0.01'],checks:['rate>0.99'],limpieza_fallida:['count==0']};
for(const j of journeys) {
  thresholds[`recorrido_ms{recorrido:${j}}`]=['p(95)<5000','p(99)<10000'];
  thresholds[`recorrido_error{recorrido:${j}}`]=['rate<0.01'];
  thresholds[`http_req_duration{recorrido:${j}}`]=['p(95)<1500','p(99)<3000'];
  thresholds[`solicitudes_recorrido{recorrido:${j}}`]=['count>=0'];
}
export const options={
  scenarios:{integral:{executor:'ramping-vus',startVUs:0,exec:'integral',
    stages:levels.flatMap(n=>[{duration:ramp,target:n},{duration:hold,target:n}]).concat([{duration:ramp,target:0}]),
    gracefulRampDown:'60s',gracefulStop:'60s'}},
  thresholds,summaryTrendStats:['avg','med','p(90)','p(95)','p(99)','max'],
  maxRedirects:0,throw:false,discardResponseBodies:false,
  tags:{entorno:'seatour-perf'},systemTags:['check','status','method','name','scenario','error_code','expected_response'],
};
let token=null, expires=0, current='autenticacion';
function route(path) {
  // Rutas construidas en codigo; no se siguen URLs devueltas por API ni redirects.
  if(!/^\/api\/[a-zA-Z0-9_/?=&.%-]+$/.test(path)||path.includes('..')||path.includes('://')) throw Error('Ruta rechazada');
  return BASE+path;
}
function request(method,path,body=null,status=200,multipart=false) {
  const headers=token?{Authorization:'Bearer '+token}:{};
  if(!multipart) headers['Content-Type']='application/json';
  const r=http.request(method,route(path),body===null?null:multipart?body:JSON.stringify(body),{
    headers,redirects:0,timeout:'30s',tags:{recorrido:current,name:method+' '+path.split('?')[0].replace(/\/\d+(?=\/|$)/g,'/:id')},
    responseCallback:http.expectedStatuses(status),
  });
  requests.add(1,{recorrido:current});
  if(!check(r,{['estado '+status]:x=>x.status===status},{recorrido:current})) throw Error(method+' '+path+' devolvio '+r.status);
  if(status===204)return null;
  const content=r.headers['Content-Type']||'';
  return content.includes('json')?r.json():r;
}
function journey(name,fn) {
  const before=current; current=name; const start=Date.now(); let failed=false;
  try {return fn();} catch(e){failed=true;throw e;}
  finally {latency.add(Date.now()-start,{recorrido:name});errors.add(failed,{recorrido:name});current=before;}
}
function authenticate(a,role) {
  if(token&&Date.now()<expires)return;
  journey('autenticacion',()=>{
    token=null;
    const r=request('POST','/api/auth/login',{correo:a.correo,password:fixture.password});
    if(!check(r,{'token y rol correctos':r=>!!r.token&&r.rol===role&&Number(r.id)===a.id})) throw Error('Identidad distinta');
    token=r.token;
    const claims=JSON.parse(encoding.b64decode(token.split('.')[1],'rawurl','s'));
    expires=Number(claims.exp)*1000-60000;
    if(!Number.isFinite(expires)||expires<=Date.now())throw Error('JWT sin vigencia suficiente');
  });
}
function finallyDo(fn) {try{fn();}catch(e){cleanup.add(1);throw e;}}
export function setup() {
  // El wrapper crea una autorizacion fresca tras inspeccion Docker y SELECT, nunca HTTP.
  if(__ENV.PERF_CONFIRMACION!=='EJECUTAR_SOLO_SEATOUR_PERF') throw Error('Usar ejecutar-k6.ps1 con confirmacion explicita');
  const age=Date.now()-Date.parse(fixture.generado);
  if(age<0||age>15*60*1000||__ENV.PERF_DATASET!==fixture.dataset) throw Error('Catalogo caducado o dataset distinto; preparar de nuevo');
  if(exec.test.options.scenarios.integral.executor!=='ramping-vus')throw Error('Executor alterado');
}
function visitor() {
  journey('visitante',()=>{
    request('GET','/api/tours');request('GET','/api/categorias');request('GET','/api/salidas');
    const id=fixture.tours[exec.vu.idInTest%fixture.tours.length];
    request('GET',`/api/tours/${id}/resenas`);request('GET',`/api/tours/${id}/adicionales`);
    request('GET','/api/experiencias?pagina=0&tamanio=20');
    request('GET',`/api/experiencias/${fixture.publicacion}`);
    if(fixture.imagenes.length)request('GET',fixture.imagenes[exec.vu.idInTest%fixture.imagenes.length]);
    const f=fixture.fotos[0];if(f)request('GET',`/api/experiencias/${f.publicacion}/fotos/${f.id}`);
  });
}
function booking(a) {
  journey('reservas',()=>{
    const before=request('GET',`/api/salidas/${a.salida}`);
    const r=request('POST','/api/reservas',{salidaId:a.salida,ninos:0,adultos:1,adultosMayores:0,adicionalesIds:[]},201);
    try {
      if(!check(r,{'reserva pendiente propia':r=>r.estado==='PENDIENTE'&&r.id>0}))throw Error('Estado de reserva inesperado');
      request('GET',`/api/reservas/${r.id}`);
    } finally {finallyDo(()=>request('POST',`/api/reservas/${r.id}/cancelar`));}
    const after=request('GET',`/api/salidas/${a.salida}`);
    // Puede cambiar por vencimientos del scheduler; no se exige igualdad con snapshot antiguo.
    if(!check(after,{'cupos reintegrados':x=>x.cuposDisponibles>=before.cuposDisponibles}))throw Error('Cupos no reintegrados');
  });
}
function review(a) {
  journey('resenas',()=>{
    const path=`/api/reservas/${a.resena.reserva}/resena`;
    try {request('PUT',path,{puntuacion:5,comentario:'Resena ficticia k6 sin datos personales'});}
    finally {finallyDo(()=>request('PUT',path,{puntuacion:a.resena.puntuacion,comentario:a.resena.comentario}));}
  });
}
function community() {
  journey('comentarios',()=>{
    const path=`/api/experiencias/${fixture.publicacion}/comentarios`;
    request('GET',path);
    const c=request('POST',path,{texto:'Comentario sintetico k6'},201);let reply;
    try {
      reply=request('POST',path,{texto:'Respuesta sintetica k6',principalId:c.id,enRespuestaAId:c.id},201);
      request('PUT',path+'/'+c.id,{texto:'Comentario sintetico actualizado',version:c.version});
    } finally {
      try {if(reply)finallyDo(()=>request('DELETE',path+'/'+reply.id,null,204));}
      finally {finallyDo(()=>request('DELETE',path+'/'+c.id,null,204));}
    }
  });
  journey('experiencias',()=>{
    request('GET','/api/experiencias/mi-actividad?pagina=0&tamanio=20');
    const available=request('GET','/api/experiencias/reservas-disponibles');
    if(!available.length){skips.add(1,{operacion:'sin_reserva_elegible_para_publicar'});return;}
    let p=request('POST','/api/experiencias',{reservaId:available[0],descripcion:'Experiencia ficticia de navegacion k6'},201);
    const path='/api/experiencias/'+p.id;let photo=null;
    try {
      p=request('PUT',path,{descripcion:'Experiencia ficticia actualizada k6',version:p.version});
      p=request('POST',path+'/fotos',{archivo:http.file(picture,'ficticia.png','image/png')},201,true);
      const f=p.fotografias[0];photo=f;
      if(!f)throw Error('Fotografia no persistida');
      request('GET',path+'/fotos/'+f.id);
      request('PUT',path+'/me-gusta');request('DELETE',path+'/me-gusta');
    } finally {
      try {if(photo)finallyDo(()=>request('DELETE',path+'/fotos/'+photo.id));}
      finally {finallyDo(()=>request('DELETE',path,null,204));}
    }

  });
}
export function integral() {
  const slot=slots[exec.vu.idInTest-1];
  if(!slot)exec.test.abort('Identidad VU fuera del plan: prohibido distribuir entre procesos');
  try {
    if(slot.role==='VISITANTE'){token=null;visitor();return;}
    const a=fixture.cuentas[slot.role][slot.index];authenticate(a,slot.role);
    if(slot.role==='CLIENTE') {
      journey('cliente',()=>{request('GET','/api/auth/me');request('GET','/api/reservas/mis-reservas');request('GET','/api/usuarios/me/preferencias');});
      if(a.salida)booking(a);
      if(a.resena)review(a);
      community();
      journey('notificaciones',()=>{request('GET','/api/notificaciones?pagina=0&tamanio=20');request('GET','/api/notificaciones/no-leidas/contador');request('PATCH','/api/notificaciones/leidas',null,204);});
      journey('live',()=>{const r=request('GET','/api/live/salidas');if(!Array.isArray(r))throw Error('Contrato Live invalido');skips.add(1,{operacion:'livekit_media_y_token_sin_proveedor'});});
    } else if(slot.role==='OPERADOR') {
      journey('operador',()=>{const salidas=request('GET','/api/salidas/mis-salidas');request('GET','/api/reservas');request('GET','/api/salidas/embarcaciones/activas');
        if(salidas.length){request('GET',`/api/salidas/mis-salidas/${salidas[0].id}`);request('GET',`/api/salidas/mis-salidas/${salidas[0].id}/reservas`);}
        request('PATCH','/api/notificaciones/leidas',null,204);
      });
    } else {
      journey('administrador',()=>{request('GET','/api/admin/dashboard');request('GET','/api/usuarios');request('GET','/api/admin/tours');request('GET','/api/admin/embarcaciones');});
      journey('moderacion',()=>{request('GET','/api/admin/experiencias');const id=fixture.moderacion[slot.index];request('GET',`/api/admin/experiencias/${id}/evaluaciones`);const photos=request('GET',`/api/admin/experiencias/${id}/fotos`);if(photos.length)request('GET',`/api/admin/experiencias/${id}/fotos/${photos[0].id}`);request('GET','/api/admin/experiencias/incidentes');
        let p=request('GET',`/api/experiencias/${id}`);
        let changed=false;
        try {const r=request('PATCH',`/api/admin/experiencias/${id}/moderacion`,{oculto:true,version:p.version,motivo:'Prueba ficticia k6'});p=r.publicacion;changed=true;}
        finally {if(changed)finallyDo(()=>request('PATCH',`/api/admin/experiencias/${id}/moderacion`,{oculto:false,version:p.version,motivo:'Restauracion de prueba ficticia k6'}));}
      });
    }
  } catch(e) {console.error('VU '+exec.vu.idInTest+': '+e.message);}
  finally {sleep(pause*(.8+Math.random()*.4));}
}
export default integral;
export function handleSummary(data) {
  return {'stdout':JSON.stringify({entorno:'seatour-perf',niveles:levels,cuentas:counts,metricas:data.metrics},null,2)+'\n','resumen-seatour-perf.json':JSON.stringify(data,null,2)};
}
