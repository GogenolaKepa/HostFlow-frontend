import { useEffect, useRef, useState } from 'react';
import ClienteLayout, { EstadoCliente } from '../components/ClienteLayout';
import CabeceraPublica from '../components/CabeceraPublica';
import '../styles/entrada-publica.css';
import '../styles/alta-publica.css';
import CampoPassword from '../components/autenticacion/CampoPassword';
import { validarPasswordNueva } from '../services/cuentas';
import { resolverBaseApi } from '../services/configuracionApiPublica';
import { crearClienteRegistro } from '../services/registroClientes';

const MENSAJES = {
  invalido: 'Este enlace no es válido. Volvé a abrir el enlace original desde tu correo.',
  vencido: 'Este enlace venció, ya fue utilizado o no es válido.',
  'no-disponible': 'No pudimos comprobar el enlace. Volvé a abrirlo desde tu correo más tarde.',
};

function conectarVerificacion() {
  try {
    const apiBase = resolverBaseApi({ env: import.meta.env, ubicacion: window.location });
    return crearClienteRegistro({ apiBase, desarrollo: import.meta.env.DEV });
  } catch {
    return null;
  }
}

function mensajeConfirmacion(error) {
  if (error.incierto) return 'No pudimos confirmar el resultado. El envío quedó bloqueado para evitar repetirlo.';
  switch (error.codigo) {
    case 'ENLACE_NO_VALIDO':
      return 'Este enlace venció, ya fue utilizado o no corresponde a esa contraseña.';
    case 'CSRF_INVALIDO':
      return 'La protección de esta página venció. Volvé a abrir el enlace desde tu correo.';
    case 'LIMITE_SOLICITUDES':
      return 'Llegaste al límite de solicitudes. Esperá antes de volver a intentarlo.';
    default:
      return 'No pudimos verificar tu correo. Volvé a intentarlo.';
  }
}

export default function VerificarCorreoClientes({ token }) {
  const [cliente] = useState(conectarVerificacion);
  const [estado, setEstado] = useState(() => !token ? 'invalido' : cliente ? 'cargando' : 'no-disponible');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [prueba, setPrueba] = useState(null);
  const consulta = useRef(null);
  const bloqueo = useRef(false);

  useEffect(() => {
    document.title = 'Verificá tu correo | HostFlow';
    if (!token || !cliente) return;

    let activo = true;
    // React puede ejecutar el efecto dos veces en desarrollo. El estado de un enlace consume cuota.
    consulta.current ??= cliente.estadoVerificacion(token);
    consulta.current.then(
      vigente => { if (activo) setEstado(vigente ? 'vigente' : 'vencido'); },
      () => { if (activo) setEstado('no-disponible'); },
    );
    return () => { activo = false; };
  }, [cliente, token]);

  async function confirmar(evento) {
    evento.preventDefault();
    if (estado !== 'vigente' || bloqueo.current || !evento.currentTarget.reportValidity()) return;

    const input = evento.currentTarget.elements.namedItem('verificacion-password');
    const password = input.value;
    const errorValidacion = validarPasswordNueva(password, password);
    if (errorValidacion) {
      setError(errorValidacion);
      return;
    }

    bloqueo.current = true;
    setEnviando(true);
    setError('');
    try {
      const resultado = await cliente.confirmarVerificacion({ token, password });
      setPrueba(resultado ?? null);
      setEstado('verificado');
    } catch (fallo) {
      setError(mensajeConfirmacion(fallo));
      if (fallo.incierto || fallo.codigo === 'CSRF_INVALIDO') setEstado('bloqueado');
      else bloqueo.current = false;
    } finally {
      input.value = '';
      setEnviando(false);
    }
  }

  return (
    <ClienteLayout className="hf-alta-publica hf-alta-publica--verificacion" cabecera={<CabeceraPublica pantalla="registro" />} titulo="titulo-verificacion" ocupado={estado === 'cargando' || enviando}>
          {estado === 'verificado' && <span className="hf-alta-publica__confirmado" aria-hidden="true">✓</span>}
          <h1 id="titulo-verificacion">{estado === 'verificado' ? 'Correo verificado' : 'Verificá tu correo'}</h1>
          {estado === 'cargando' && <EstadoCliente tipo="cargando">Comprobando tu enlace…</EstadoCliente>}
          {MENSAJES[estado] && <EstadoCliente tipo="error">{MENSAJES[estado]}</EstadoCliente>}
          {estado === 'verificado' && (prueba ? <>
            <div role="status">
              <p className="hf-alta-publica__intro"><strong>Tu empresa está activa.</strong> Ya podés empezar a usar HostFlow con la prueba Inicial.</p>
              <div className="hf-alta-publica__prueba">
                <strong>Tu acceso operativo vence el</strong>
                <time dateTime={prueba.venceEn}>{new Intl.DateTimeFormat('es-AR', {
                  dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires',
                }).format(new Date(prueba.venceEn))}</time>
                <p>Hora argentina. Sin cargos automáticos.</p>
              </div>
            </div>
            <a className="hf-cliente__boton" href="/login">Ingresá a tu empresa</a>
          </> : <>
            <EstadoCliente tipo="exito">Tu cuenta fue creada. Ya podés iniciar sesión para consultar el estado de tu espacio.</EstadoCliente>
            <a className="hf-cliente__boton" href="/clientes/login">Ingresá a tu cuenta de cliente</a>
          </>)}
          {error && <EstadoCliente tipo="error">{error}</EstadoCliente>}
          {(estado === 'vigente' || estado === 'bloqueado') && (
            <form method="post" onSubmit={confirmar}>
              <fieldset disabled={enviando || estado === 'bloqueado'}>
                <p>Ingresá la contraseña que elegiste al crear tu cuenta.</p>
                <CampoPassword id="verificacion-password" name={null} label="Contraseña elegida al registrarte"
                  autoComplete="current-password" icono required />
                <button type="submit">{enviando ? 'Confirmando…' : 'Confirmá tu correo'}</button>
              </fieldset>
            </form>
          )}
    </ClienteLayout>
  );
}
