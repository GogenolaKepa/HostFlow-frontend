import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {emailValido,tokenValido,retirarTokenDelEnlace,crearClienteComercial,MENSAJE_NEUTRAL,validarPasswordNueva} from '../src/services/autenticacionComercial.js';
import {crearConexionComercial} from '../src/services/conexionComercialPreparada.js';
test('validaciones comparten política de contraseña y normalizan email sin almacenar token',()=>{
  assert.ok(emailValido(' usuario@example.invalid ')); assert.ok(!emailValido('sin-correo')); assert.ok(!tokenValido('corto'));
  const token='a'.repeat(43); let reemplazo;
  assert.equal(retirarTokenDelEnlace('https://cuentas.example.invalid/recuperacion#token='+token,r=>reemplazo=r),token);
  assert.equal(reemplazo,'/recuperacion');
  assert.equal(retirarTokenDelEnlace('https://cuentas.example.invalid/?token='+token,()=>{}),null);
  assert.equal(retirarTokenDelEnlace('https://cuentas.example.invalid/#token='+token+'&token='+token,()=>{}),null);
  assert.match(validarPasswordNueva('corta','corta'),/12/);
  assert.match(validarPasswordNueva('Una frase muy larga','Otra frase diferente'),/coinciden/);
});
test('cliente cerrado sin transporte, respuesta neutral y payloads sin rol/empresa',async()=>{
  assert.throws(()=>crearClienteComercial()); const llamadas=[];
  const c=crearClienteComercial(async r=>{llamadas.push(r);return{status:202,data:{mensaje:'no revelar'}};});
  assert.equal(await c.solicitar(' A@example.invalid '),MENSAJE_NEUTRAL);
  await c.invitar(' Persona ',' Alta@example.invalid ');
  assert.deepEqual(llamadas[1].body,{nombre:'Persona',email:'alta@example.invalid'});
  assert.equal(llamadas[0].body.email,'a@example.invalid');
});
test('cliente sanitiza errores crudos e incertidumbre sin reintentos',async()=>{
  let n=0; const c=crearClienteComercial(async()=>{n++;throw Error('secreto-no-exponer');});
  await assert.rejects(c.confirmar('recuperacion','a'.repeat(43),'solo-ficticio'),e=>e.codigo==='INCIERTO'&&!e.message.includes('secreto'));
  assert.equal(n,1);
  const invalido=crearClienteComercial(async()=>({status:400,data:{codigo:'ENLACE_INVALIDO',mensaje:'sensible'}}));
  await assert.rejects(invalido.validar('invitaciones','a'.repeat(43)),e=>e.codigo==='ENLACE_INVALIDO'&&!e.message.includes('sensible'));
});
test('producto incorpora las entradas preparadas sin importar laboratorios ni banderas Vite de activación',()=>{
  for(const p of ['../src/App.jsx','../src/pages/Login.jsx','../src/pages/Usuarios.jsx','../src/main.jsx']) assert.doesNotMatch(fs.readFileSync(new URL(p,import.meta.url),'utf8'),/manual\/autenticacion|VITE_AUTH_COMERCIAL/);
  assert.match(fs.readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8'),/prepararEntradaComercial/);
  assert.match(fs.readFileSync(new URL('../src/pages/Usuarios.jsx',import.meta.url),'utf8'),/InvitacionesDelProducto/);
});
test('listado exige página declarada y no confunde un contrato incompleto con un resultado vacío',async()=>{
  const c=crearClienteComercial(async r=>{assert.equal(r.ruta,'/api/cuentas-comerciales/invitaciones?pagina=2');return {status:200,data:{invitaciones:[],pagina:2,hayMas:false}};});
  assert.deepEqual(await c.listar(undefined,2),{invitaciones:[],pagina:2,hayMas:false});
  const incompleto=crearClienteComercial(async()=>({status:200,data:{invitaciones:[]}}));
  await assert.rejects(incompleto.listar(),e=>e.codigo==='RESPUESTA_INVALIDA');
});

test('el cliente de equipo conserva rutas, cuerpos y separación de autenticación del contrato', async () => {
  const llamadas=[];
  const ejemplo='https://hostflow.example.invalid';
  const base='/api/cuentas-comerciales/equipo/invitaciones';
  const id='12345678-1234-1234-1234-123456789abc';
  const token='a'.repeat(43);
  const conexion=crearConexionComercial({origen:ejemplo,obtenerToken:()=> 'sesion-ficticia',
    transportar:async (url, opciones)=>{
      const ruta=new URL(url).pathname + new URL(url).search;
      llamadas.push({ruta,metodo:opciones.method,body:opciones.body&&JSON.parse(opciones.body),auth:opciones.headers.Authorization});
      if(ruta.endsWith('/capacidades'))return Response.json({version:1,recuperacion:true,invitaciones:false,invitacionesEquipo:true});
      if(opciones.method==='GET')return Response.json({pagina:2,hayMas:false,invitaciones:[]});
      if(ruta===base||ruta.endsWith('/reenviar'))return Response.json({mensaje:'Respuesta neutral'},{status:202});
      return new Response(null,{status:204});
    },
  });
  assert.deepEqual(await conexion.capacidades(),{recuperacion:true,invitaciones:false,invitacionesEquipo:true});
  await conexion.clienteEquipo.listar(undefined,2);
  await conexion.clienteEquipo.invitar(' Persona ',' ALTA@example.invalid ');
  await conexion.clienteEquipo.reenviar(id.toUpperCase());
  await conexion.clienteEquipo.revocar(id);
  await conexion.clienteEquipo.validar('invitaciones',token);
  await conexion.clienteEquipo.confirmar('invitaciones',token,'contraseña de prueba');
  await conexion.cliente.validar('recuperacion',token);
  assert.deepEqual(llamadas.slice(1),[
    {ruta:base+'?pagina=2',metodo:'GET',auth:'Bearer sesion-ficticia',body:undefined},
    {ruta:base,metodo:'POST',auth:'Bearer sesion-ficticia',body:{nombre:'Persona',email:'alta@example.invalid'}},
    {ruta:base+'/'+id+'/reenviar',metodo:'POST',auth:'Bearer sesion-ficticia',body:{}},
    {ruta:base+'/'+id+'/revocar',metodo:'POST',auth:'Bearer sesion-ficticia',body:{}},
    {ruta:base+'/validar',metodo:'POST',auth:undefined,body:{token}},
    {ruta:base+'/confirmar',metodo:'POST',auth:undefined,body:{token,passwordNueva:'contraseña de prueba'}},
    {ruta:'/api/cuentas-comerciales/recuperacion/validar',metodo:'POST',auth:undefined,body:{token}},
  ]);
});

test('equipo distingue cupo de suscripción e incertidumbre sin reenviar automáticamente', async () => {
  for (const [status,codigo,esperado] of [[409,'CUPO_USUARIOS_AGOTADO','CUPO_USUARIOS_AGOTADO'],
    [409,'SUSCRIPCION_NO_VIGENTE','SUSCRIPCION_NO_VIGENTE'],[429,'LIMITE_SOLICITUDES','LIMITE'],[503,'','INCIERTO']]) {
    let llamadas=0;
    const c=crearClienteComercial(async()=>{llamadas++;return {status,data:{codigo}};},{equipo:true});
    await assert.rejects(c.invitar('Persona','alta@example.invalid'),error=>error.codigo===esperado);
    assert.equal(llamadas,1);
  }
});
