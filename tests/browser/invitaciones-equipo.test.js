import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from '../helpers/navegadorComercial.js';

const ejecutable = process.env.HOSTFLOW_TEST_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const web = 'https://hostflow.com.ar';
const api = 'https://api.hostflow.com.ar';
const equipo = '/api/cuentas-comerciales/equipo/invitaciones';
const token = 'a'.repeat(43);
const revision = '0000000000000001';
const id = '12345678-1234-1234-1234-123456789abc';
const clave = 'Contraseña ficticia para pruebas';
const mime = {html:'text/html', js:'text/javascript', css:'text/css', svg:'image/svg+xml', webp:'image/webp'};
const cors = {'Access-Control-Allow-Origin':web, 'Access-Control-Allow-Headers':'authorization,content-type,x-hostflow-empresa', 'Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,OPTIONS'};

test('Usuarios e invitaciones con el build de Pages y API de prueba interceptada', {skip:!fs.existsSync(ejecutable), timeout:45000}, async () => {
  const navegador = await abrirNavegador(ejecutable);
  const {command,evaluate} = navegador;
  const invitada = {id,nombre:'Invitada ficticia',email:'alta@example.invalid',estado:'Pendiente',expiraEn:'2099-01-01T00:00:00.000Z'};
  const empleado = {idUsuario:12,nombre:'Operador ficticio',email:'operador@example.invalid',rol:'Operador',estado:'Activo',versionRegistro:revision};
  const permisos = ['usuarios.asignarRol','dashboard.ver','usuarios.ver','usuarios.crear','usuarios.modificar','usuarios.estado','usuarios.restablecer'];
  const llamadas = [];
  let solicitudes = 0, habilitado = true, estado = 'Pendiente', ocupados = 2, rol = 'Administrador', errorInvitar = null;
  const esperar = async expresion => {
    for(let i=0;i<120;i++){
      try { if(await evaluate(expresion)) return; } catch {}
      await new Promise(resolve=>setTimeout(resolve,55));
    }
    throw Error(expresion);
  };
  const visitar = async (ruta, expresion) => {
    await command('Page.navigate',{url:web+ruta});
    await esperar(expresion);
  };
  const texto = value => 'document.body?.innerText.includes('+JSON.stringify(value)+')';
  const boton = (value, selector='button') => evaluate('[...document.querySelectorAll('+JSON.stringify(selector)+')].find(e=>e.textContent.trim()==='+JSON.stringify(value)+').click()');
  const escribir = (selector,value) => evaluate('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,'+JSON.stringify(value)+');e.dispatchEvent(new Event("input",{bubbles:true}));})()');

  function responderApi(ruta, metodo, body, query) {
    if(ruta==='/api/auth/me') return [200,{usuario:{idUsuario:1,idEmpresa:2,nombre:'Persona ficticia',email:'admin@example.invalid',rol,
      permisos:rol==='Administrador'?permisos:['dashboard.ver'],gestionCuentasDisponible:true,debeCambiarPassword:false,origenAutenticacion:'sql',versionRegistro:revision},expiraEn:Math.floor(Date.now()/1000)+3600}];
    if(ruta==='/api/cuentas-comerciales/capacidades') return [200,{version:1,recuperacion:true,invitaciones:false,invitacionesEquipo:habilitado}];
    if(ruta==='/api/suscripcion/capacidades') return [200,{version:1,disponible:true,cobrosAutomaticos:false}];
    if(ruta==='/api/suscripcion/empresas') return [200,[{idEmpresa:2,nombre:'Empresa ficticia'}]];
    if(ruta==='/api/suscripcion/contexto') return [200,{contexto:'a'.repeat(42)+'A',expiraEn:'2099-01-01T00:00:00.000Z'}];
    if(ruta==='/api/suscripcion/actual') return [200,{empresaId:2,plan:{codigo:'profesional',nombre:'Profesional',usuarios:3,propiedades:10},ciclo:'mensual',
      consumo:{propiedades:0,usuarios:1,invitacionesPendientes:ocupados-1,usuariosOcupados:ocupados}}];
    if(ruta==='/api/usuarios') return [200,{usuarios:[{...empleado,rolEmpresaAsignable:empleado.rol==='Operador'}],total:1}];
    if(ruta==='/api/roles/asignables') return [200,{roles:[{id:7,nombre:'Recepcion',activo:true,versionRegistro:revision},{id:8,nombre:'Archivado',activo:false,versionRegistro:revision}]}];
    if(ruta==='/api/roles') return [200,{roles:[{nombre:'Administrador'},{nombre:'Operador'}]}];
    if(ruta==='/api/dashboard/resumen') return [200,{resumen:{propiedadesActivas:0,reservasActivas:0,huespedesRegistrados:0,ocupacionMensual:0},alertas:[],proximasReservas:[]}];
    if(ruta==='/api/dashboard/historico') return [200,{historico:[]}];
    if(ruta==='/api/monedas/estado') return [200,{activado:false,escritura:false,reservas:false,persistencia:'pendiente',fuentes:[]}];
    if(ruta===equipo && metodo==='GET') return [200,{pagina:Number(query.get('pagina')),hayMas:query.get('pagina')==='1',invitaciones:query.get('pagina')==='1'?[{...invitada,estado}]:[]}];
    if(ruta===equipo && metodo==='POST') {
      solicitudes++;
      if(errorInvitar) return [errorInvitar.status,{codigo:errorInvitar.codigo}];
      ocupados=3;
      return [202,{mensaje:'Respuesta neutral ficticia'}];
    }
    if(ruta===equipo+'/'+id+'/reenviar') return [202,{mensaje:'Respuesta neutral ficticia'}];
    if(ruta===equipo+'/'+id+'/revocar') { estado='Revocada'; ocupados=1; return [204]; }
    if(ruta===equipo+'/validar') return body.token===token?[204]:[400,{codigo:'ENLACE_INVALIDO'}];
    if(ruta===equipo+'/confirmar') return [204];
    if(ruta==='/api/usuarios/12' && metodo==='PUT') { empleado.rol=body.rol; empleado.nombre=body.nombre; empleado.versionRegistro='0000000000000002'; return [200,{usuario:empleado,sesionRevocada:false}]; }
    if(ruta==='/api/usuarios/12/rol' && metodo==='PUT') {
      if(body.versionRegistro!==empleado.versionRegistro) return [409,{codigo:'REVISION_VENCIDA'}];
      if(body.idRolEmpresa===7) empleado.rolAcceso={id:7,nombre:'Recepcion',activo:true};
      else delete empleado.rolAcceso;
      empleado.versionRegistro='0000000000000003';
      return [200,empleado];
    }
    if(ruta==='/api/usuarios/12/estado' && metodo==='PATCH') { empleado.estado=body.estado; return [200,{usuario:empleado,sesionRevocada:false}]; }
    return [404,{codigo:'RUTA_NO_DISPONIBLE'}];
  }

  try {
    await command('Page.enable');
    await command('Network.enable');
    await command('Network.setCacheDisabled',{cacheDisabled:true});
    navegador.on('Fetch.requestPaused', ({requestId,request}) => {
      const url=new URL(request.url);
      const responder=(responseCode,body,tipo,headers={})=>command('Fetch.fulfillRequest',{requestId,responseCode,
        responseHeaders:Object.entries({'Content-Type':tipo,...headers}).map(([name,value])=>({name,value})),
        body:Buffer.from(body).toString('base64')});
      if(url.origin===api) {
        if(request.method==='OPTIONS') return responder(204,'','application/json',cors);
        const body=request.postData && JSON.parse(request.postData);
        const auth=Object.entries(request.headers).find(([k])=>k.toLowerCase()==='authorization')?.[1];
        llamadas.push({ruta:url.pathname,metodo:request.method,body,auth,query:url.search});
        const [status,data]=responderApi(url.pathname,request.method,body,url.searchParams);
        return responder(status,data===undefined?'':JSON.stringify(data),'application/json',cors);
      }
      if(url.origin!==web || request.method!=='GET') return command('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});
      const archivo=path.resolve(dist,path.extname(url.pathname)?'.'+url.pathname:'index.html');
      if(!archivo.startsWith(dist)||!fs.existsSync(archivo)) return responder(404,'','text/plain');
      return responder(200,fs.readFileSync(archivo),mime[archivo.split('.').at(-1)]||'application/octet-stream');
    });
    await command('Fetch.enable',{patterns:[{urlPattern:'*'}]});
    await visitar('/login','!!document.querySelector("#login-email")');
    await evaluate('localStorage.setItem("token","sesion-ficticia")');
    await visitar('/usuarios',texto('1 cupo disponible'));
    assert.equal(await evaluate(texto('Nuevo usuario')),false);
    await esperar(texto(invitada.nombre));

    for(const width of [1440,390,320]) {
      await command('Emulation.setDeviceMetricsOverride',{width,height:920,deviceScaleFactor:1,mobile:width<700});
      for(const tema of ['claro','oscuro','crema','grafito']) {
        await evaluate('HostFlowAppearance.setPreference('+JSON.stringify(tema)+')');
        assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector(".main").scrollWidth<=document.querySelector(".main").clientWidth+1'));
      }
    }
    await command('Emulation.setDeviceMetricsOverride',{width:1440,height:920,deviceScaleFactor:1,mobile:false});
    await boton('Siguiente','.ac-paginacion button');
    await esperar(texto('Página 2'));
    assert.equal(await evaluate(texto(invitada.nombre)),false);
    await boton('Anterior','.ac-paginacion button');
    await esperar(texto(invitada.nombre));

    await escribir('#ac-nombre','Persona ficticia');
    await escribir('#ac-inv-email','nueva@example.invalid');
    errorInvitar={status:409,codigo:'CUPO_USUARIOS_AGOTADO'};
    await boton('Enviar invitación','.ac-gestion form button');
    await esperar(texto('Alcanzaste el cupo'));
    errorInvitar=null;
    await esperar('!document.querySelector(".ac-gestion form button").disabled');
    await boton('Enviar invitación','.ac-gestion form button');
    await esperar(texto('0 cupos disponibles'));
    assert.equal(await evaluate('document.querySelector(".ac-gestion form button").disabled'),true);
    assert.equal(solicitudes,2);

    await boton('Reenviar invitación');
    await boton('Confirmar reenvío');
    await esperar('!document.querySelector(".ac-modal") && '+texto('Recibimos la solicitud'));
    await esperar(texto(invitada.nombre));
    await boton('Revocar invitación');
    await boton('Confirmar revocación');
    await esperar(texto('Revocada'));
    await esperar(texto('2 cupos disponibles'));

    const cambiarRol = valor => evaluate('(()=>{const e=document.querySelector("#usuario-rol");e.value='+JSON.stringify(valor)+';e.dispatchEvent(new Event("change",{bubbles:true}));})()');
    assert.equal(await evaluate(texto('Asignar rol')),false);
    await boton('Editar','.security-row-actions button');
    await esperar('!!document.querySelector("#usuario-rol option[value=\'empresa:7\']")');
    assert.equal(await evaluate('document.querySelectorAll("dialog select").length'),1);
    assert.equal(await evaluate(texto('Archivado')),false);
    await escribir('#usuario-nombre','Nuevo nombre ficticio');
    await cambiarRol('empresa:7');
    await boton('Guardar cambios','dialog button');
    await esperar(texto('Recepcion')+' && !document.querySelector("dialog")');
    assert.equal(empleado.nombre,'Nuevo nombre ficticio');
    assert.deepEqual(llamadas.find(l=>l.ruta==='/api/usuarios/12/rol').body,
      {idRolEmpresa:7,versionRegistro:'0000000000000002',versionRol:revision});

    await boton('Editar','.security-row-actions button');
    await esperar('!!document.querySelector("#usuario-rol option[value=\'Operador\']")');
    assert.equal(await evaluate('document.querySelector("#usuario-rol").value'),'empresa:7');
    assert.equal(await evaluate('!!document.querySelector("#usuario-rol option[value=\'Administrador\']")'),false);
    await cambiarRol('Operador');
    await boton('Guardar cambios','dialog button');
    await esperar('!document.querySelector("dialog") && !'+texto('Recepcion'));
    assert.deepEqual(llamadas.filter(l=>l.ruta==='/api/usuarios/12/rol').at(-1).body,
      {idRolEmpresa:null,versionRegistro:'0000000000000003'});

    await boton('Editar','.security-row-actions button');
    await evaluate('(()=>{const e=document.querySelector("#usuario-rol");e.value="Administrador";e.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await boton('Guardar cambios','dialog button');
    await esperar(texto('Cuenta actualizada.'));
    await boton('Desactivar','.security-row-actions button');
    await boton('Desactivar cuenta','dialog button');
    await esperar(texto('Estado actualizado.'));
    assert.deepEqual(llamadas.find(l=>l.metodo==='PATCH').body,{estado:'Inactivo',versionRegistro:'0000000000000002'});
    assert.equal(llamadas.find(l=>l.metodo==='PUT').body.versionRegistro,revision);
    assert.equal(empleado.rol,'Administrador');

    errorInvitar={status:503,codigo:'OPERACION_RESULTADO_INCIERTO'};
    await esperar('!document.querySelector(".ac-gestion form button").disabled');
    await escribir('#ac-nombre','Operación incierta');
    await escribir('#ac-inv-email','otra@example.invalid');
    await boton('Enviar invitación','.ac-gestion form button');
    await esperar(texto('No pudimos confirmar el resultado'));
    await evaluate('document.querySelector(".ac-gestion form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))');
    assert.equal(solicitudes,3);
    assert.ok(llamadas.filter(l=>l.ruta.startsWith(equipo)).every(l=>l.auth==='Bearer sesion-ficticia'));

    rol='Operador';
    await command('Page.reload');
    await esperar('location.pathname==="/inicio" && !!document.querySelector(".dashboard")');
    assert.equal(await evaluate('!!document.querySelector("#ac-inv-email")'),false);
    await evaluate('localStorage.removeItem("token")');
    habilitado=false;
    await visitar('/cuenta/invitacion#token='+token,texto('Invitación no disponible'));
    assert.equal(await evaluate('location.hash'),'');
    assert.equal(llamadas.filter(l=>l.ruta===equipo+'/validar').length,0);
    habilitado=true;
    await visitar('/cuenta/invitacion#token='+token,'!!document.querySelector("#ac-password")');
    assert.equal(await evaluate('location.href'),web+'/cuenta/invitacion');
    await escribir('#ac-password',clave);
    await escribir('#ac-confirmacion',clave);
    await boton('Aceptar invitación');
    await esperar('location.pathname==="/login" && !!document.querySelector("#login-email")');
    assert.deepEqual(llamadas.filter(l=>[equipo+'/validar',equipo+'/confirmar'].includes(l.ruta)).map(l=>[l.ruta,l.body,l.auth,l.query]),[
      [equipo+'/validar',{token},undefined,''],[equipo+'/confirmar',{token,passwordNueva:clave},undefined,''],
    ]);
  } finally {
    await navegador.cerrar();
  }
});
