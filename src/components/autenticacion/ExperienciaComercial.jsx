import MarcaHostFlow from '../MarcaHostFlow';
import { useEffect, useRef, useState } from 'react';
import { useFondoLogin } from '../../hooks/useFondoLogin';
import api from '../../services/api';
import { consultarSuscripcionEmpresa, listarEmpresasSuscripcion } from '../../services/consultaSuscripcion';
import { emailValido, tokenValido, validarPasswordNueva, MENSAJE_NEUTRAL } from '../../services/autenticacionComercial';
import './autenticacion-comercial.css';
import './recuperacion-cuenta.css';
import CampoPassword from './CampoPassword';

function useOperacion() {
  const [estado, setEstado] = useState('lista');
  const [error, setError] = useState('');
  const bloqueo = useRef(false), controlador = useRef(null), activo = useRef(true);
  useEffect(() => { activo.current = true; return () => { activo.current = false; controlador.current?.abort(); }; }, []);
  async function ejecutar(tarea, despues) {
    if (bloqueo.current) return;
    bloqueo.current = true; setEstado('cargando'); setError('');
    let incierta = false;
    controlador.current = new AbortController();
    try { const r = await tarea(controlador.current.signal); if (activo.current) { setEstado('lista'); despues?.(r); } }
    catch (e) { incierta = ['INCIERTO','RESPUESTA_INVALIDA'].includes(e.codigo); if (activo.current) { setError(e.message || 'No pudimos completar la operación.'); setEstado(incierta ? 'incierto' : e.codigo === 'ENLACE_INVALIDO' ? 'invalido' : 'error'); } }
    // Un botón disabled no impide un submit programático/Enter. Tras un resultado
    // incierto conservar también el bloqueo síncrono hasta abandonar este flujo.
    finally { if (activo.current && !incierta) bloqueo.current = false; }
  }
  return { estado, error, ejecutar, ocupado: estado === 'cargando' || estado === 'incierto' };
}
export function MarcoCuenta({ children, volver, recuperacion = false }) {
  const fondo = useFondoLogin();
  return <main className={`ac-experiencia${recuperacion ? ' ac-recuperacion' : ''}`} data-fondo={fondo.estado}>
    <div className="ac-foto" aria-hidden="true" style={fondo.url ? { backgroundImage: `url("${fondo.url}")` } : undefined} />
    {recuperacion ? <section className="ac-marca" aria-label="HostFlow"><MarcaHostFlow className="ac-identidad"/><span className="ac-sello">TU CUENTA, SIEMPRE PERSONAL</span><h1>Volvé a tu espacio.</h1><p>Recuperá tu acceso de forma segura y seguí con lo que importa: tu gestión.</p><div className="ac-confianza"><span aria-hidden="true">◇</span> Un enlace temporal. Tu acceso, en tus manos.</div></section> : <section className="ac-marca" aria-label="HostFlow"><span className="ac-sello">TU OPERACIÓN, EN BUENAS MANOS</span><h1><MarcaHostFlow/><span>Sentite en casa.</span></h1><p>Un acceso seguro a todo lo que necesitás para gestionar tus alojamientos.</p><div className="ac-confianza"><span aria-hidden="true">◇</span> Privacidad y control, en cada paso.</div></section>}
    <section className="ac-panel" aria-label="Acceso a tu cuenta"><button className="ac-volver" onClick={volver}>← Volver al inicio de sesión</button>{children}<footer>Tu contraseña es personal. HostFlow nunca te la pedirá por correo.</footer></section>
  </main>;
}
function Aviso({ children }) { return children ? <p className="ac-aviso" role="alert">{children}</p> : null; }
export function SolicitarVerificacionContacto({cliente}){
  const [password,setPassword]=useState(''),[enviado,setEnviado]=useState(false),op=useOperacion();
  return <section className="ac-gestion ac-contacto"><h2>Verificá tu correo de recuperación</h2><p>Confirmá tu contraseña actual y luego abrí el enlace que recibirás con tu sesión iniciada. Tu correo y contraseña no cambian.</p>
    {enviado?<p role="status">Revisá tu correo. La verificación se completa únicamente al confirmar el enlace.</p>:<form onSubmit={e=>{e.preventDefault();op.ejecutar(s=>cliente.solicitarContacto(password,s),()=>{setPassword('');setEnviado(true);});}}>
      <CampoPassword id="ac-contacto-password" label="Contraseña actual para verificar el correo" autoComplete="current-password" required maxLength={72} value={password} disabled={op.ocupado} onChange={e=>setPassword(e.target.value)}/>
      <button className="ac-primario" disabled={op.ocupado}>{op.estado==='cargando'?'Solicitando…':'Solicitar verificación de correo'}</button><Aviso>{op.error}</Aviso>
    </form>}
  </section>;
}
export function ConfirmarContacto({cliente,tokenInicial,volver}){
  const [valido,setValido]=useState(false),[cargando,setCargando]=useState(true),[error,setError]=useState(''),[hecho,setHecho]=useState(false),op=useOperacion();
  useEffect(()=>{let vivo=true;const abort=new AbortController();
    if(!tokenValido(tokenInicial)){setCargando(false);setError('Este enlace no es válido.');return()=>abort.abort();}
    cliente.validar('contacto',tokenInicial,abort.signal).then(()=>{if(vivo)setValido(true);}).catch(e=>{if(vivo)setError(e.message);}).finally(()=>{if(vivo)setCargando(false);});
    return()=>{vivo=false;abort.abort();};
  },[cliente,tokenInicial]);
  return <MarcoCuenta volver={volver}>{hecho?<Resultado titulo="Tu correo fue verificado" volver={volver}>Ahora podés solicitar recuperación de acceso para esta cuenta Operador.</Resultado>:<><h2>Confirmá tu correo</h2><p>Mantené iniciada la sesión de la cuenta que solicitó este enlace. No cambia tu contraseña.</p>
    {cargando?<p role="status">Comprobando el enlace y tu sesión…</p>:valido?<button className="ac-primario" disabled={op.ocupado} onClick={()=>op.ejecutar(s=>cliente.confirmarContacto(tokenInicial,s),()=>setHecho(true))}>{op.estado==='cargando'?'Confirmando…':'Confirmar mi correo'}</button>:null}<Aviso>{error||op.error}</Aviso></>}</MarcoCuenta>;
}
function Resultado({ titulo, children, volver }) { const ref = useRef(null); useEffect(() => { ref.current?.focus(); }, []); return <div className="ac-resultado"><span className="ac-icono" aria-hidden="true">✓</span><h2 ref={ref} tabIndex={-1}>{titulo}</h2><p>{children}</p><button className="ac-primario" onClick={volver}>Volver al inicio de sesión</button></div>; }

export function SolicitarRecuperacion({ cliente, volver }) {
  const [email, setEmail] = useState(''), [enviada, setEnviada] = useState(false), [validacion, setValidacion] = useState('');
  const op = useOperacion();
  return <MarcoCuenta volver={volver} recuperacion>{enviada ? <Resultado titulo="Revisá tu correo" volver={volver}>{MENSAJE_NEUTRAL} Puede tardar unos minutos. Revisá también spam. El enlace es temporal y de un solo uso.</Resultado> : <>
    <span className="ac-paso">RECUPERÁ TU ACCESO · 1 DE 2</span><h2>¿Olvidaste tu contraseña?</h2><p className="ac-intro">Ingresá el correo de tu cuenta. Si está habilitada para recuperación, te enviaremos un enlace seguro.</p><p className="ac-alcance">Para cuentas de Administrador y Operador con correo verificado y acceso mediante contraseña.</p>
    <form noValidate aria-busy={op.estado === 'cargando'} onSubmit={e => { e.preventDefault(); if (!emailValido(email)) { setValidacion('Ingresá un correo electrónico válido.'); return; } setValidacion(''); op.ejecutar(s => cliente.solicitar(email,s), () => { setEmail(''); setEnviada(true); }); }}>
      <label htmlFor="ac-email">Correo electrónico</label><input id="ac-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} aria-invalid={!!validacion} aria-describedby="ac-ayuda-email" />
      <small id="ac-ayuda-email">Por privacidad, la respuesta es la misma para todas las cuentas.</small><Aviso>{validacion || op.error}</Aviso>
      <button className="ac-primario" disabled={op.ocupado}>{op.estado === 'cargando' ? 'Solicitando enlace…' : 'Solicitar enlace seguro'}</button>
    </form><details><summary>¿No recibiste el enlace?</summary><p>Esperá unos minutos, revisá spam y comprobá la dirección ingresada. Si necesitás ayuda para verificar tu correo, contactá al responsable de tu cuenta.</p></details>
  </>}</MarcoCuenta>;
}

export function ConfirmarCuenta({ tipo, tokenInicial, cliente, volver, equipo = false }) {
  const [token, setToken] = useState(tokenInicial), [validando, setValidando] = useState(true), [valido,setValido] = useState(false);
  const [errorEnlace,setErrorEnlace] = useState(''), [revisionEnlace,setRevisionEnlace] = useState(0);
  const [password,setPassword] = useState(''), [confirmacion,setConfirmacion] = useState(''), [validacion,setValidacion] = useState(''), [hecho,setHecho] = useState(false);
  const op = useOperacion();
  useEffect(() => {
    let vivo = true; const abort = new AbortController(); setValidando(true); setErrorEnlace('');
    if (!tokenValido(tokenInicial)) { setValidando(false); return () => abort.abort(); }
    cliente.validar(tipo, tokenInicial, abort.signal).then(() => { if(vivo) setValido(true); }).catch(e => { if(vivo) { setValido(false); if(e.codigo!=='ENLACE_INVALIDO') setErrorEnlace(equipo ? e.message : 'No pudimos comprobar el enlace. Tu contraseña no se modificó.'); } }).finally(() => { if(vivo) setValidando(false); });
    return () => { vivo = false; abort.abort(); };
  }, [cliente,tipo,tokenInicial,revisionEnlace,equipo]);
  const invitacion = tipo === 'invitaciones';
  const titulo = invitacion ? 'Tu equipo te está esperando' : 'Elegí una nueva contraseña';
  return <MarcoCuenta volver={volver} recuperacion={!invitacion}>{hecho ? <Resultado titulo={invitacion ? 'Ya sos parte del equipo' : 'Tu contraseña fue actualizada'} volver={volver}>{invitacion ? 'Tu cuenta de Operador está lista. Iniciá sesión para continuar.' : 'Tus sesiones anteriores fueron invalidadas. Iniciá sesión con tu nueva contraseña.'}</Resultado> : validando ? <div className="ac-validando" role="status"><span className="ac-linea" /><h2>Comprobando tu enlace</h2><p>Un momento, estamos verificando que siga vigente.</p></div> : errorEnlace ? <div><h2>No pudimos verificar el enlace</h2><Aviso>{errorEnlace}</Aviso><button className="ac-primario" onClick={()=>setRevisionEnlace(r=>r+1)}>Reintentar verificación</button></div> : !valido || op.estado === 'invalido' ? <div className="ac-resultado"><span className="ac-icono ac-icono-aviso" aria-hidden="true">↗</span><h2>Este enlace ya no está disponible</h2><p>Puede haber vencido, haber sido revocado o haberse utilizado. {invitacion ? 'Pedile una nueva invitación al administrador.' : 'Solicitá un nuevo enlace para recuperar tu acceso.'}</p><button className="ac-primario" onClick={volver}>Volver al inicio</button></div> : <>
    <span className="ac-paso">{invitacion ? 'INVITACIÓN A TU EQUIPO' : 'RECUPERÁ TU ACCESO · 2 DE 2'}</span><h2>{titulo}</h2><p className="ac-intro">{invitacion ? 'Definí tu contraseña para aceptar la invitación. Accederás como Operador; los permisos los administra tu equipo.' : 'Creá una contraseña personal y segura. Este enlace solo se puede utilizar una vez.'}</p>
    <form noValidate aria-busy={op.estado === 'cargando'} onSubmit={e => { e.preventDefault(); const error = validarPasswordNueva(password,confirmacion); if(error) { setValidacion(error); return; } setValidacion(''); op.ejecutar(s => cliente.confirmar(tipo,token,password,s), () => { setPassword(''); setConfirmacion(''); setToken(null); if(equipo) volver(); else setHecho(true); }); }}>
      <CampoPassword id="ac-password" label="Nueva contraseña" autoComplete="new-password" required value={password} disabled={op.ocupado} onChange={e => setPassword(e.target.value)} aria-invalid={!!validacion} aria-describedby="ac-password-ayuda" />
      <small id="ac-password-ayuda">Al menos 12 caracteres y hasta 72 bytes. Usá una frase larga y única.</small>
      <CampoPassword id="ac-confirmacion" label="Confirmar contraseña" autoComplete="new-password" required value={confirmacion} disabled={op.ocupado} onChange={e => setConfirmacion(e.target.value)} aria-invalid={!!validacion} />
      <Aviso>{validacion || op.error}</Aviso><button className="ac-primario" disabled={op.ocupado}>{op.estado === 'cargando' ? 'Confirmando…' : invitacion ? 'Aceptar invitación' : 'Actualizar contraseña'}</button>
    </form>
  </>}</MarcoCuenta>;
}

export function GestionInvitaciones({ cliente, usuario, equipo = false, revisionUsuarios = 0, recargarUsuarios }) {
  const autorizado = usuario?.rol === 'Administrador' && usuario?.permisos?.includes('usuarios.crear');
  return autorizado
    ? <PanelInvitaciones cliente={cliente} equipo={equipo} revisionUsuarios={revisionUsuarios} recargarUsuarios={recargarUsuarios} />
    : <section className="ac-gestion"><h2>Acceso restringido</h2><p>Solo un Administrador puede gestionar invitaciones.</p></section>;
}

const fechaInvitacion = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires',
});
const recepcionSolicitud = 'Recibimos la solicitud. Si corresponde, se preparará un correo. Revisá el listado para conocer el estado de la invitación.';

function PanelInvitaciones({ cliente, equipo, revisionUsuarios, recargarUsuarios }) {
  const [listado, setListado] = useState(null);
  const [cupo, setCupo] = useState(null);
  const [revision, setRevision] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [validacion, setValidacion] = useState('');
  const [aviso, setAviso] = useState('');
  const [accion, setAccion] = useState(null);
  const op = useOperacion();
  const cancelarRef = useRef(null);
  const origenFoco = useRef(null);

  function actualizar() {
    if (equipo && recargarUsuarios) recargarUsuarios();
    else setRevision(r => r + 1);
  }

  useEffect(() => {
    const control = new AbortController();
    setListado(null);
    cliente.listar(control.signal, pagina).then(
      datos => { if (!control.signal.aborted) setListado(datos); },
      error => { if (!control.signal.aborted) setListado({ error: error.codigo === 'LIMITE' ? error.message : 'No pudimos cargar las invitaciones.' }); },
    );
    return () => control.abort();
  }, [cliente, pagina, revision, revisionUsuarios]);

  useEffect(() => {
    if (!equipo) return undefined;
    const control = new AbortController();
    const { signal } = control;
    setCupo(null);
    async function obtenerCupo() {
      const empresas = await listarEmpresasSuscripcion(api, signal);
      // El contrato vigente devuelve solo la empresa del actor. No elegir
      // una empresa arbitraria si no se puede acreditar ese contexto.
      if (empresas.length !== 1) throw Error('Empresa no acreditada');
      const plan = await consultarSuscripcionEmpresa(api, empresas[0].idEmpresa, signal);
      return {
        nombrePlan: plan.nombrePlan,
        limite: plan.limiteUsuarios,
        ocupados: plan.cuposUsuariosOcupados,
        disponibles: Math.max(0, plan.limiteUsuarios - plan.cuposUsuariosOcupados),
      };
    }
    obtenerCupo().then(
      datos => { if (!signal.aborted) setCupo(datos); },
      error => {
        if (!signal.aborted) setCupo({
          error: error.response?.status === 404 && error.response.data?.codigo === 'SUSCRIPCION_NO_DISPONIBLE'
            ? 'sin-plan' : 'no-disponible',
        });
      },
    );
    return () => control.abort();
  }, [equipo, revision, revisionUsuarios]);

  useEffect(() => {
    if (accion) cancelarRef.current?.focus();
    else origenFoco.current?.focus();
  }, [accion]);

  const sinCupo = equipo && (cupo?.disponibles === 0 || cupo?.error === 'sin-plan');
  const consultandoCupo = equipo && !cupo;
  const reenviar = accion?.tipo === 'reenviar';
  const items = listado?.invitaciones || [];

  async function ejecutar(tarea, despues) {
    setAviso('');
    setValidacion('');
    await op.ejecutar(async signal => {
      try { return await tarea(signal); }
      finally { if (equipo && !signal.aborted) actualizar(); }
    }, despues);
  }

  function enviar(evento) {
    evento.preventDefault();
    if (sinCupo || consultandoCupo || op.ocupado) return;
    if (!nombre.trim() || !emailValido(email)) {
      setValidacion('Completá un nombre y un correo válidos.');
      return;
    }
    ejecutar(signal => cliente.invitar(nombre, email, signal), () => {
      setNombre('');
      setEmail('');
      setAviso(recepcionSolicitud);
      setPagina(1);
      if (!equipo) actualizar();
    });
  }

  function abrirAccion(evento, tipo, invitacion) {
    origenFoco.current = evento.currentTarget;
    setAccion({ tipo, invitacion });
  }

  function confirmarAccion() {
    if (!accion) return;
    const { id } = accion.invitacion;
    ejecutar(signal => reenviar ? cliente.reenviar(id, signal) : cliente.revocar(id, signal), () => {
      setAccion(null);
      setAviso(reenviar ? recepcionSolicitud : 'Invitación revocada.');
      if (!equipo) actualizar();
    });
  }

  return <section className="ac-gestion" aria-labelledby="invitaciones-titulo">
    <header><div><h2 id="invitaciones-titulo">Invitaciones del equipo</h2><p>Invitá Operadores por correo. Cada persona define su propia contraseña.</p></div></header>
    <div className="ac-gestion-grid">
      <section className="ac-card">
        <h3>Invitar a un Operador</h3>
        {equipo && <div className="ac-cupo" role="status">
          {consultandoCupo ? 'Consultando los cupos de Mi plan…'
            : cupo.error === 'sin-plan' ? 'Tu empresa necesita una suscripción vigente para invitar.'
            : cupo.error ? 'No pudimos consultar los cupos. El servidor verificará la disponibilidad al enviar.'
            : <><strong>{cupo.disponibles} {cupo.disponibles === 1 ? 'cupo disponible' : 'cupos disponibles'}</strong><br />
                {cupo.nombrePlan} · {cupo.ocupados} de {cupo.limite} ocupados.
                {sinCupo && <p>Tu plan no tiene cupos para nuevas invitaciones. Los usuarios activos y las invitaciones pendientes ocupan cupos.</p>}
              </>}
        </div>}
        <form onSubmit={enviar} noValidate>
          <label htmlFor="ac-nombre">Nombre</label><input id="ac-nombre" autoComplete="name" maxLength={120} value={nombre} onChange={e=>setNombre(e.target.value)} required />
          <label htmlFor="ac-inv-email">Correo del nuevo Operador</label><input id="ac-inv-email" type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} required />
          <small>Rol asignado por el servidor: Operador.</small>
          <Aviso>{validacion}</Aviso>
          <button className="ac-primario" disabled={op.ocupado || sinCupo || consultandoCupo}>{op.estado==='cargando' ? 'Procesando…' : 'Enviar invitación'}</button>
        </form>
      </section>
      <section className="ac-card">
        <div className="ac-lista-header"><h3>Estado de las invitaciones</h3>
          <button type="button" className="ac-secundario" disabled={!listado || op.estado === 'cargando'} onClick={actualizar}>Actualizar</button></div>
        <p>Pendiente indica que la invitación aún no fue aceptada y no confirma la entrega del correo.</p>
        {!listado ? <p role="status">Cargando invitaciones…</p> : listado.error ? <Aviso>{listado.error}</Aviso>
          : !items.length ? <p>Aún no hay invitaciones en esta página.</p>
          : <ul className="ac-invitaciones">{items.map(i => <li key={i.id}>
            <div><strong>{i.nombre}</strong><span>{i.email}</span><small>Vencimiento: <time dateTime={i.expiraEn}>{fechaInvitacion.format(new Date(i.expiraEn))}</time> (hora argentina)</small></div>
            <div><span className={`ac-badge ac-estado-${i.estado.toLowerCase()}`}>{i.estado}</span>
              {i.estado === 'Pendiente' && <>
                {equipo && <button type="button" className="ac-secundario" disabled={op.ocupado} onClick={e=>abrirAccion(e,'reenviar',i)}>Reenviar invitación</button>}
                <button type="button" className="ac-revocar" disabled={op.ocupado} onClick={e=>abrirAccion(e,'revocar',i)}>Revocar invitación</button>
              </>}
            </div>
          </li>)}</ul>}
        {listado && !listado.error && <nav className="ac-paginacion" aria-label="Páginas de invitaciones">
          <button type="button" className="ac-secundario" disabled={pagina===1 || op.estado==='cargando'} onClick={()=>setPagina(p=>p-1)}>Anterior</button>
          <span>Página {pagina}</span>
          <button type="button" className="ac-secundario" disabled={!listado.hayMas || pagina===10000 || op.estado==='cargando'} onClick={()=>setPagina(p=>p+1)}>Siguiente</button>
        </nav>}
      </section>
    </div>
    {!accion && <Aviso>{op.error}</Aviso>}
    {aviso && <p role="status" className="ac-ok">{aviso}</p>}
    {accion && <div className="ac-modal-fondo">
      <section className="ac-modal" role="dialog" aria-modal="true" aria-labelledby="ac-accion-invitacion" onKeyDown={e=>{
        if(e.key==='Escape' && op.estado!=='cargando') setAccion(null);
        if(e.key==='Tab') {
          const botones=Array.from(e.currentTarget.querySelectorAll('button:not(:disabled)'));
          if(!botones.length) return;
          if(e.shiftKey && document.activeElement===botones[0]) { e.preventDefault(); botones.at(-1).focus(); }
          else if(!e.shiftKey && document.activeElement===botones.at(-1)) { e.preventDefault(); botones[0].focus(); }
        }
      }}>
        <h2 id="ac-accion-invitacion">{reenviar ? '¿Reenviar esta invitación?' : '¿Revocar esta invitación?'}</h2>
        <p>El enlace anterior de <strong>{accion.invitacion.email}</strong> dejará de funcionar{reenviar ? ' si se emite uno nuevo.' : '.'}</p>
        <button type="button" ref={cancelarRef} className="ac-secundario" disabled={op.estado==='cargando'} onClick={()=>setAccion(null)}>{reenviar ? 'Cancelar' : 'Conservar invitación'}</button>
        <button type="button" className="ac-primario" disabled={op.ocupado} onClick={confirmarAccion}>{reenviar ? 'Confirmar reenvío' : 'Confirmar revocación'}</button>
        <Aviso>{op.error}</Aviso>
      </section>
    </div>}
  </section>;
}
