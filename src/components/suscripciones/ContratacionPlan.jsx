import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { descuentoAnual, herramientas, planes, precioPlan } from '../../services/catalogoComercial.js';
import { SecurityDialog, SecurityIcon } from '../security/SecurityUI';
import './tarjetas-plan-interaccion.css';

const recurso = '/suscripcion/contratacion';
const homologacion = import.meta.env.VITE_PLANES_PAGO_PRUEBAS === '1'
  && import.meta.env.VITE_PLANES_PAGO_OPERATIVOS !== '1';
const ciclos = { mensual: 'Mensual', anual: 'Anual' };
const estados = {
  creando: ['Verificando la solicitud', 'aviso'],
  pendiente: ['Contratación pendiente', 'aviso'],
  activa: ['Suscripción activa', 'bien'],
  vencida: ['Suscripción vencida', 'neutro'],
  pausada: ['Suscripción pausada', 'aviso'],
  cancelada: ['Suscripción cancelada', 'neutro'],
  pago_rechazado: ['Pago rechazado', 'error'],
  revision: ['Contratación en revisión', 'aviso'],
};
const pagos = {
  pendiente: ['Pago pendiente', 'aviso'],
  confirmado: ['Pago acreditado', 'bien'],
  rechazado: ['Pago rechazado', 'error'],
  revision: ['Pago en revisión', 'aviso'],
};
const errores = {
  COTIZACION_COMERCIAL_CAMBIO: 'La cotización cambió o venció. Actualizá el estado y revisá el nuevo importe.',
  CUPO_INCOMPATIBLE: 'El uso actual supera el cupo del plan elegido.',
  CANCELAR_RENOVACION_ANTERIOR: 'Primero desactivá la renovación o cancelá la solicitud anterior.',
  OFERTA_CAMBIO: 'La oferta cambió. Actualizá el estado y revisá el importe vigente.',
  SUSCRIPCION_BLOQUEADA: 'La empresa tiene una suscripción bloqueada.',
  CREACION_POR_CONCILIAR: 'Estamos verificando si Mercado Pago recibió la solicitud. Actualizá el estado antes de volver a contratar.',
  CANCELACION_PENDIENTE: 'Mercado Pago todavía debe confirmar la cancelación. Actualizá el estado antes de volver a operar.',
};
const plazo = { timeout: 20000 };
const monedaValida = dato => ['ARS', 'USD'].includes(dato?.moneda)
  && Number.isSafeInteger(dato.centavos) && dato.centavos > 0;
const planValido = dato => planes.some(plan => plan.id === dato?.plan) && Object.hasOwn(ciclos, dato.ciclo);
const idValido = id => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const nombrePlan = codigo => planes.find(plan => plan.id === codigo)?.nombre;
const frecuencia = ciclo => ciclo === 'anual' ? 'Cada 12 meses' : 'Cada mes';
const fechaValida = valor => typeof valor === 'string' && Number.isFinite(Date.parse(valor));
const formatoFecha = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires',
});
export const fechaSuscripcion = valor => fechaValida(valor) ? formatoFecha.format(new Date(valor)) : null;
const importe = dato => new Intl.NumberFormat('es-AR', {
  style: 'currency', currency: dato.moneda, currencyDisplay: 'code',
}).format(dato.centavos / 100);

function enlaceCheckout(valor) {
  if (typeof valor !== 'string') return null;
  try {
    const url = new URL(valor);
    const referencias = url.searchParams.getAll('preapproval_id');
    return url.protocol === 'https:' && !url.port && !url.username && !url.password
      && ['www.mercadopago.com.ar', 'mercadopago.com.ar'].includes(url.hostname)
      && url.pathname === '/subscriptions/checkout' && referencias.length === 1 && referencias[0] ? url.href : null;
  } catch { return null; }
}

function resumenValido(data) {
  return Array.isArray(data?.ofertas) && typeof data.puedeContratar === 'boolean'
    && Object.hasOwn(data, 'vigente') && Object.hasOwn(data, 'contratacion')
    && (data.contratacion === null || (planValido(data.contratacion) && monedaValida(data.contratacion)
      && idValido(data.contratacion.id) && typeof data.contratacion.abierta === 'boolean'));
}

function Chip({ estado }) {
  if (!estado) return null;
  return <span className="hf-plan-chip" data-tono={estado[1]}>{estado[0]}</span>;
}

export function Comparativa({ codigoActual, cicloActual = 'mensual', consumo, gestion }) {
  const [ciclo, setCiclo] = useState(cicloActual);
  const [seleccion, setSeleccion] = useState('');
  const grupo = useId();
  const opciones = planes.map(plan => {
    const oferta = gestion?.ofertas.find(item => item.plan === plan.id && item.ciclo === ciclo);
    const noCabe = consumo && (consumo.propiedadesActivas > plan.propiedades || consumo.cuposUsuariosOcupados > plan.usuarios);
    const impedimento = !oferta ? 'Sin oferta de cobro para este ciclo'
      : noCabe ? 'El uso actual supera este cupo'
      : !gestion.puedeContratar || gestion.ordenAbierta || gestion.bloqueada ? gestion.motivo : null;
    return { plan, oferta, impedimento };
  });
  const elegida = opciones.find(({ plan }) => plan.id === seleccion);
  const puedeContinuar = elegida?.oferta && !elegida.impedimento && !gestion?.ocupado;

  return <section className="hf-suscripcion__comparativa" aria-labelledby={grupo}>
    <div className="hf-suscripcion__comparativa-cabecera">
      <div><h3 id={grupo}>Compará los planes</h3>
        <p className="hf-suscripcion__nota">Precios de referencia en USD. El importe de cobro se informa por separado.</p>
      </div>
      <fieldset className="hf-suscripcion__ciclos">
        <legend className="hf-skeleton-etiqueta">Ciclo de facturación</legend>
        {Object.entries(ciclos).map(([id, nombre]) => <label key={id}>
          <input type="radio" name={grupo} value={id} checked={id === ciclo} onChange={() => setCiclo(id)} />
          <span>{nombre}</span>
        </label>)}
      </fieldset>
    </div>
    {ciclo === 'anual' && <p className="hf-plan-ahorro"><SecurityIcon name="calendar" /> Referencia anual · 12 meses por el precio de 11 ({descuentoAnual} de ahorro).</p>}
    <div className="hf-suscripcion__grilla tarjetas-plan" role={gestion ? 'radiogroup' : undefined}
      aria-label={gestion ? 'Elegí un plan' : undefined}>
      {opciones.map(({ plan, oferta, impedimento }) => {
        const actual = plan.id === codigoActual;
        const seleccionada = Boolean(gestion) && plan.id === seleccion;
        const id = `${grupo}-${plan.id}`;
        return <article className="tarjeta-plan-area" key={plan.id}>
          {gestion && <input className="tarjeta-plan-enlace hf-plan-radio" type="radio" name={`${grupo}-plan`}
            value={plan.id} checked={seleccionada} onChange={() => setSeleccion(plan.id)}
            aria-labelledby={id} aria-describedby={`${id}-detalle${actual ? ` ${id}-actual` : ''}`} />}
          <div className="hf-suscripcion__tarjeta hf-suscripcion__plan tarjeta-plan" data-plan={plan.id}
            data-actual={actual || undefined} data-seleccionada={seleccionada || undefined}>
            <header>
              <h4 id={id}>{plan.nombre}</h4>
              {gestion && <span className="hf-plan-marca-seleccion" aria-hidden="true">
                {seleccionada && <>Seleccionado <SecurityIcon name="check" /></>}
              </span>}
              {actual && <span className="hf-suscripcion__badge" id={`${id}-actual`}>Tu plan actual</span>}
            </header>
            <p className="hf-plan-descripcion">{plan.descripcion}</p>
            <p className="hf-suscripcion__precio">{precioPlan(plan, ciclo)} <small>/ {ciclo === 'anual' ? 'año' : 'mes'}</small></p>
            <ul className="hf-plan-cupos">
              <li><SecurityIcon name="building" /> {plan.propiedades} propiedades</li>
              <li><SecurityIcon name="users" /> {plan.usuarios} {plan.usuarios === 1 ? 'usuario' : 'usuarios'}</li>
            </ul>
            {gestion && <footer className="hf-plan-oferta" id={`${id}-detalle`}>
              {oferta && <p><span>{homologacion ? 'Cobro de prueba' : 'Importe en ARS'}</span><br /><strong>{importe(oferta)}</strong> <span>· {frecuencia(ciclo).toLowerCase()}</span></p>}
              {impedimento && <p className="hf-plan-disponibilidad">{impedimento}</p>}
            </footer>}
          </div>
        </article>;
      })}
    </div>
    {gestion && <div className="hf-plan-continuar">
      <p className="hf-suscripcion__nota" id={`${grupo}-seleccion`} role="status">
        {elegida ? `${elegida.plan.nombre} · ${ciclos[ciclo]}${elegida.impedimento ? ` · ${elegida.impedimento}` : ''}`
          : 'Seleccioná una tarjeta para revisar la contratación.'}
      </p>
      <button type="button" className="hf-plan-boton hf-plan-boton--primario" disabled={!puedeContinuar}
        aria-describedby={`${grupo}-seleccion`} onClick={() => puedeContinuar && gestion.revisar(elegida.oferta)}>
        Continuar con la contratación <SecurityIcon name="right" />
      </button>
    </div>}
    <div className="hf-plan-beneficios">
      <h4>Incluido en todos los planes</h4>
      <ul>{herramientas.map(texto => <li key={texto}><SecurityIcon name="check" /> {texto}</li>)}</ul>
    </div>
  </section>;
}

function DatosContrato({ orden }) {
  const proximo = !orden.cancelacionPendiente && orden.renovar === true ? fechaSuscripcion(orden.proximoCobro) : null;
  const cubierto = fechaSuscripcion(orden.cubiertoHasta);
  const inicio = fechaSuscripcion(orden.noAntes);
  return <>
    <div className="hf-plan-chips">
      <Chip estado={estados[orden.estado]} />
      {proximo && orden.estado === 'pendiente' && <Chip estado={['Suscripción autorizada', 'bien']} />}
      {orden.estado !== 'pago_rechazado' && <Chip estado={pagos[orden.estadoPago]} />}
      {orden.cancelacionPendiente && <Chip estado={['Cancelación en proceso', 'aviso']} />}
      {orden.estado === 'cancelada' && orden.renovar === false && <Chip estado={['Renovación desactivada', 'neutro']} />}
    </div>
    <dl className="hf-plan-datos">
      <div><dt>Importe por ciclo</dt><dd>{importe(orden)}</dd></div>
      <div><dt>Frecuencia</dt><dd>{frecuencia(orden.ciclo)}</dd></div>
      {inicio && !cubierto && <div><dt>Inicio previsto desde</dt><dd>{inicio}</dd></div>}
      {cubierto && <div><dt>Período pagado hasta</dt><dd>{cubierto}</dd></div>}
      <div><dt>{proximo && !cubierto && orden.estado === 'pendiente' ? 'Primer cobro programado' : 'Próximo cobro'}</dt>
        <dd>{proximo || (orden.estado === 'cancelada' ? 'Renovación desactivada' : 'Sin fecha informada')}</dd></div>
    </dl>
    {orden.cancelacionPendiente
      ? <p className="hf-suscripcion__nota">El período ya acreditado conserva su vigencia. La cancelación se refleja cuando Mercado Pago la confirma.</p>
      : orden.estado === 'pendiente' && <p className="hf-suscripcion__nota">El plan cambia cuando HostFlow acredita el primer cobro de Mercado Pago.</p>}
  </>;
}

export default function ContratacionPlan({ api, administrador, children }) {
  const [datos, setDatos] = useState(null);
  const [revision, setRevision] = useState(0);
  const [dialogo, setDialogo] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [requiereLectura, setRequiereLectura] = useState(false);
  const [operacion, setOperacion] = useState('consultando');
  const claves = useRef(new Map());
  const enCurso = useRef(null);

  const leer = useCallback(async signal => {
    const { data } = await api.get(recurso, { ...plazo, signal });
    signal.throwIfAborted();
    if (!resumenValido(data)) {
      throw Object.assign(new Error('Resumen de contratación inválido'), { codigo: 'CONTRATACION_NO_ACREDITADA' });
    }
    setDatos(data);
    setRevision(valor => valor + 1);
    setRequiereLectura(false);
  }, [api]);

  const ejecutar = useCallback(async (accion, tarea) => {
    if (enCurso.current) return;
    const control = new AbortController();
    enCurso.current = control;
    setOperacion(accion);
    setMensaje('');
    try {
      await tarea(control.signal);
    } catch (error) {
      if (!control.signal.aborted) {
        setRequiereLectura(true);
        if (accion === 'consultando') {
          setMensaje(error.codigo === 'CONTRATACION_NO_ACREDITADA'
            ? 'HostFlow recibió una respuesta incompleta de la consulta de contratación. Volvé a actualizar.'
            : 'No pudimos consultar el estado de la contratación en HostFlow. Volvé a actualizar.');
        } else {
          setMensaje(errores[error.response?.data?.codigo]
            || 'No pudimos confirmar el resultado. Actualizá el estado antes de volver a operar.');
        }
        setDialogo(null);
      }
    } finally {
      if (enCurso.current === control) {
        enCurso.current = null;
        setOperacion(null);
      }
    }
  }, []);

  useEffect(() => {
    const actualizar = () => ejecutar('consultando', leer);
    const restaurar = event => { if (event.persisted) actualizar(); };
    actualizar();
    window.addEventListener('pageshow', restaurar);
    return () => {
      enCurso.current?.abort();
      enCurso.current = null;
      window.removeEventListener('pageshow', restaurar);
    };
  }, [ejecutar, leer]);

  const orden = datos?.contratacion;
  const vigente = datos?.vigente;
  const puedeContratar = administrador && datos?.puedeContratar === true;
  const pendiente = orden?.abierta === true;
  const checkout = puedeContratar && !requiereLectura && orden?.estado === 'pendiente'
    && pendiente && !orden.cancelacionPendiente && !fechaSuscripcion(orden.proximoCobro) && enlaceCheckout(datos.checkout);
  const puedeCancelar = administrador && (datos?.puedeCancelar ?? puedeContratar)
    && pendiente && orden.renovar === true && !requiereLectura;
  const bloqueada = requiereLectura || vigente?.estado === 'bloqueada';
  const ocupado = operacion !== null;
  const motivo = !puedeContratar ? 'Disponible para un Administrador habilitado'
    : pendiente ? 'Ya hay una contratación abierta'
    : requiereLectura ? 'Actualizá el estado para continuar' : 'La suscripción está bloqueada';
  const oferta = dialogo?.oferta;
  const cubiertoHasta = fechaSuscripcion(orden?.cubiertoHasta);
  const inicioPrevisto = vigente?.estado === 'activa' && fechaSuscripcion(vigente.venceEn);

  function confirmar() {
    if (oferta && puedeContratar && !pendiente && !bloqueada && !ocupado) {
      ejecutar('contratando', async signal => {
        const { plan, ciclo, moneda, centavos } = oferta;
        const idCotizacion = oferta.cotizacion?.id;
        const seleccion = JSON.stringify([plan, ciclo, moneda, centavos, idCotizacion]);
        if (!claves.current.has(seleccion)) claves.current.set(seleccion, crypto.randomUUID());
        const { data } = await api.post(recurso, { plan, ciclo, moneda, centavos, clave: claves.current.get(seleccion),
          ...(idCotizacion && { idCotizacion }) },
          { ...plazo, signal });
        signal.throwIfAborted();
        const contrato = data?.contratacion;
        const enlace = idValido(contrato?.id) && contrato.abierta === true && contrato.estado === 'pendiente'
          && !contrato.cancelacionPendiente && !fechaSuscripcion(contrato.proximoCobro)
          && contrato.plan === plan && contrato.ciclo === ciclo && contrato.moneda === moneda && contrato.centavos === centavos
          && enlaceCheckout(data.checkout);
        if (enlace) {
          setDatos(previo => ({ ...previo, contratacion: contrato, checkout: enlace }));
          setDialogo(null);
          window.location.assign(enlace);
          return;
        }
        await leer(signal);
        setDialogo(null);
      });
    } else if (dialogo?.cancelar && puedeCancelar && !ocupado) {
      ejecutar('cancelando', async signal => {
        await api.post(`${recurso}/${orden.id}/cancelar`, undefined, { ...plazo, signal });
        await leer(signal);
        setDialogo(null);
      });
    }
  }

  const renderPlanes = (codigoActual, cicloActual, consumo) => <>
    <section className="hf-plan-estado" aria-label="Contratación" aria-busy={ocupado}>
      <header>
        <div className="hf-plan-estado-titulo">
          <span className="hf-suscripcion__icono"><SecurityIcon name="calendar" /></span>
          <div><h3>{orden ? `${nombrePlan(orden.plan)} · ${ciclos[orden.ciclo]}` : 'Contratación con Mercado Pago'}</h3>
            <p>{orden ? 'Estado de la contratación' : homologacion ? 'Ventana de homologación · ofertas de prueba' : 'Gestioná tu suscripción'}</p></div>
        </div>
        <button type="button" className="hf-plan-boton" disabled={ocupado} onClick={() => ejecutar('consultando', leer)}>
          {operacion === 'consultando' ? 'Consultando…' : 'Actualizar estado'}
        </button>
      </header>
      {orden && <DatosContrato orden={orden} />}
      {!orden && datos && <p className="hf-plan-vacio">Sin contratación registrada. {datos.ofertas.length === 0 &&
        (datos.codigoOfertas === 'COTIZACION_COMERCIAL_NO_DISPONIBLE'
          ? 'La cotización oficial no está disponible. Las contrataciones quedan pausadas hasta que se pueda verificar.'
          : 'No hay ofertas de cobro configuradas.')}</p>}
      {mensaje && <p role="alert" className="hf-plan-alerta"><SecurityIcon name="alert" /> {mensaje}</p>}
      {(checkout || puedeCancelar) && <div className="hf-plan-acciones">
        {checkout && (ocupado ? <span role="status">Consultando el estado del checkout…</span>
          : <a className="hf-plan-boton hf-plan-boton--primario" href={checkout} rel="noreferrer">
            Continuar en Mercado Pago <SecurityIcon name="link" /></a>)}
        {puedeCancelar && <button type="button" className="hf-plan-boton" disabled={ocupado} onClick={() => setDialogo({ cancelar: true })}>
          {cubiertoHasta ? 'Desactivar renovación' : 'Cancelar contratación'}
        </button>}
      </div>}
    </section>
    <Comparativa codigoActual={codigoActual} cicloActual={cicloActual} consumo={consumo}
      gestion={datos && {
        ofertas: datos.ofertas.filter(item => planValido(item) && monedaValida(item)),
        puedeContratar, ordenAbierta: pendiente, bloqueada, ocupado, motivo,
        revisar: item => setDialogo({ oferta: item }),
      }} />
    {dialogo && <SecurityDialog className="hf-plan-dialogo" compact busy={ocupado} onClose={() => setDialogo(null)}
      title={oferta ? `Contratar ${nombrePlan(oferta.plan)}` : cubiertoHasta ? 'Desactivar renovación' : 'Cancelar contratación'}
      description={oferta ? 'Revisá el importe y la frecuencia antes de ir a Mercado Pago.' : 'Revisá cómo afecta a tu suscripción.'}>
      {oferta ? <>
        <dl className="hf-plan-datos hf-plan-datos--modal">
          <div><dt>{homologacion ? 'Importe efectivo de homologación' : 'Importe a cobrar'}</dt><dd>{importe(oferta)}</dd></div>
          {oferta.cotizacion && <>
            <div><dt>Referencia comercial</dt><dd>{importe({ moneda: 'USD', centavos: oferta.usdCentavos })}</dd></div>
            <div><dt>Cotización BCRA minorista vendedora</dt><dd>ARS {new Intl.NumberFormat('es-AR', { maximumFractionDigits: 8 }).format(Number(oferta.cotizacion.valor))} por USD · {oferta.cotizacion.fecha.split('-').reverse().join('/')}</dd></div>
          </>}
          <div><dt>Frecuencia</dt><dd>{frecuencia(oferta.ciclo)}</dd></div>
          <div><dt>Inicio previsto</dt><dd>{inicioPrevisto ? `A partir del ${inicioPrevisto}` : 'Al acreditarse el primer cobro'}</dd></div>
        </dl>
        <p>Mercado Pago confirma la autorización del cobro recurrente. HostFlow activa el nuevo plan al acreditar el primer pago.</p>
      </> : <p>{cubiertoHasta
        ? `Tu período acreditado sigue vigente hasta el ${cubiertoHasta}. Los próximos cobros se detienen cuando Mercado Pago confirme la cancelación.`
        : 'Se solicitará cerrar esta contratación en Mercado Pago. Cualquier período ya acreditado mantiene su vigencia.'}</p>}
      <div className="hf-plan-acciones">
        <button className="hf-plan-boton" type="button" disabled={ocupado} onClick={() => setDialogo(null)}>Volver</button>
        <button className={oferta ? 'hf-plan-boton hf-plan-boton--primario' : 'hf-plan-boton hf-plan-boton--riesgo'}
          type="button" disabled={ocupado} onClick={confirmar}>
          {ocupado ? 'Procesando…' : oferta ? 'Confirmar e ir a Mercado Pago' : cubiertoHasta ? 'Confirmar desactivación' : 'Confirmar cancelación'}
        </button>
      </div>
    </SecurityDialog>}
  </>;

  return children({ vigente, renderPlanes, revision });
}
