import { validarBaseApi } from './configuracionApiPublica.js';

// Contrato de Registro V1: seguridadRegistro.datosRegistro del backend bef7746.
// La matriz es independiente del catálogo comercial y requiere revisión si cambia la API.
const PLANES_REGISTRO_V1 = ['inicial', 'profesional', 'gestion'];
const CICLOS_REGISTRO_V1 = ['mensual', 'anual'];

function errorRegistro(codigo, incierto = false) {
  return Object.assign(new Error(codigo), { codigo, incierto });
}

export function crearClienteRegistro({
  apiBase = '/api',
  desarrollo = false,
  transportar = globalThis.fetch,
  timeoutMs = 15000,
} = {}) {
  validarBaseApi(apiBase, { desarrollo });

  async function pedir(ruta, { body, csrf } = {}) {
    const method = body ? 'POST' : 'GET';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const respuesta = await transportar(`${apiBase}/clientes/${ruta}`, {
        method,
        credentials: 'include',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
        ...(body && {
          headers: { 'Content-Type': 'application/json', 'X-HostFlow-CSRF': csrf },
          body: JSON.stringify(body),
        }),
      });
      return { estado: respuesta.status, datos: await respuesta.json() };
    } catch {
      throw errorRegistro('CONEXION_NO_CONFIRMADA', method === 'POST');
    } finally {
      clearTimeout(timer);
    }
  }

  async function enviarProtegido(ruta, body) {
    const proteccion = await pedir('csrf');
    const csrf = proteccion.datos?.csrf;
    if (proteccion.estado !== 200 || typeof csrf !== 'string' || !/^[A-Za-z0-9_.-]{40,160}$/.test(csrf)) {
      throw errorRegistro('CSRF_NO_DISPONIBLE');
    }
    return pedir(ruta, { body, csrf });
  }

  function validarSesion(estado, datos) {
    if (estado !== 200 || datos?.estado !== 'pendiente-activacion') throw errorRegistro('SESION_NO_DISPONIBLE');
    return datos.estado;
  }

  async function capacidadesRegistro() {
    const { estado, datos } = await pedir('capacidades');
    const autonomo = datos?.modalidadRegistro === 'autonomo';
    if (estado !== 200 || datos?.version !== 1 || typeof datos.registro !== 'boolean' ||
        (autonomo ? !datos.registro || datos.operativa !== true || datos.prueba?.plan !== 'inicial' ||
          datos.prueba?.ciclo !== 'mensual' || datos.prueba?.dias !== 30 || datos.prueba?.cobroAutomatico !== false
          : datos.operativa !== false || (datos.registro && datos.modalidadRegistro !== 'controlado'))) {
      throw errorRegistro('CAPACIDADES_INVALIDAS');
    }
    return { habilitado: datos.registro, autonomo, prueba: autonomo ? datos.prueba : null };
  }

  return Object.freeze({
    async consultarSesion() {
      const { estado, datos } = await pedir('sesion');
      if (estado === 401 && datos?.codigo === 'SESION_CLIENTE_REQUERIDA') return null;
      return validarSesion(estado, datos);
    },

    async iniciarSesion(email, password) {
      const { estado, datos } = await enviarProtegido('login', { email, password });
      if (estado === 401 && datos?.codigo === 'CREDENCIALES_INVALIDAS') throw errorRegistro(datos.codigo);
      if (estado === 429) throw errorRegistro('LIMITE_SOLICITUDES');
      return validarSesion(estado, datos);
    },

    async cerrarSesion() {
      const { estado, datos } = await enviarProtegido('logout', {});
      if (estado !== 200 || datos?.cerrado !== true) throw errorRegistro('CIERRE_NO_CONFIRMADO');
    },
    capacidadesRegistro,
    async registroHabilitado() { return (await capacidadesRegistro()).habilitado; },

    async registrar({ email, nombre, empresa, password, plan, ciclo }) {
      if (empresa === undefined && (!PLANES_REGISTRO_V1.includes(plan) || !CICLOS_REGISTRO_V1.includes(ciclo))) {
        throw errorRegistro('SELECCION_REGISTRO_INVALIDA');
      }
      const body = empresa === undefined ? { email, nombre, password, plan, ciclo } : { email, nombre, empresa, password };
      const { estado, datos } = await enviarProtegido('registro', body);
      if (estado === 202 && typeof datos?.mensaje === 'string' && datos.mensaje.trim() && !datos.codigo) return;

      if (estado === 503 && datos?.codigo === 'REGISTRO_NO_HABILITADO') {
        throw errorRegistro('REGISTRO_NO_HABILITADO');
      }
      if (estado >= 400 && estado < 500 && typeof datos?.codigo === 'string') {
        throw errorRegistro(datos.codigo);
      }
      throw errorRegistro('RESPUESTA_NO_CONFIRMADA', true);
    },

    async estadoVerificacion(token) {
      const { estado, datos } = await enviarProtegido('enlaces/estado', { token });
      if (estado >= 400 && estado < 500 && datos?.codigo === 'ENLACE_NO_VALIDO') return false;
      if (estado !== 200 || typeof datos?.expiraEn !== 'string' || !Number.isFinite(Date.parse(datos.expiraEn))) {
        throw errorRegistro('RESPUESTA_NO_CONFIRMADA');
      }
      return datos.tipo === 'registro' && !datos.codigo;
    },

    async confirmarVerificacion({ token, password }) {
      const { estado, datos } = await enviarProtegido('verificar', { token, password });
      if (estado === 200 && datos?.completado === true && !datos.codigo) {
        if (datos.empresaActivada === undefined) return;
        const prueba = datos.prueba;
        if (datos.empresaActivada === true && prueba?.plan === 'inicial' && prueba?.ciclo === 'mensual' &&
            prueba?.cobroAutomatico === false && Date.parse(prueba.venceEn) - Date.parse(prueba.iniciaEn) === 30 * 86400000) {
          return prueba;
        }
        throw errorRegistro('RESPUESTA_NO_CONFIRMADA', true);
      }
      if (estado >= 400 && estado < 500 && typeof datos?.codigo === 'string') {
        throw errorRegistro(datos.codigo);
      }
      throw errorRegistro('RESPUESTA_NO_CONFIRMADA', true);
    },
  });
}

const MENSAJES = Object.freeze({
  SELECCION_REGISTRO_INVALIDA: 'Elegí un plan y un ciclo disponibles para el registro.',
  PASSWORD_INVALIDA: 'Usá al menos 12 caracteres y hasta 72 bytes, sin caracteres de control.',
  CSRF_INVALIDO: 'La protección de esta página venció. Recargá antes de volver a intentarlo.',
  CSRF_NO_DISPONIBLE: 'No pudimos preparar el envío seguro. Volvé a intentarlo.',
  LIMITE_SOLICITUDES: 'Llegaste al límite de solicitudes. Esperá antes de volver a intentarlo.',
});

export function mensajeErrorRegistro(error) {
  if (error.incierto) {
    return 'No pudimos confirmar el resultado. Revisá tu correo antes de volver a intentar la operación.';
  }
  return Object.hasOwn(MENSAJES, error.codigo)
    ? MENSAJES[error.codigo]
    : 'No pudimos enviar la solicitud. Revisá tus datos y volvé a intentarlo.';
}
