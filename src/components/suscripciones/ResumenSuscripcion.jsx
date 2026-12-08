import { useEffect, useId, useState } from 'react';
import { consultarSuscripcionEmpresa, listarEmpresasSuscripcion } from '../../services/consultaSuscripcion.js';
import { Trazo } from '../CargaPagina';
import { SecurityIcon } from '../security/SecurityUI';
import ContratacionPlan, { Comparativa, fechaSuscripcion } from './ContratacionPlan';
import './consulta-suscripcion.css';

const mensajeError = error => {
  if ([401, 403].includes(error.response?.status)) return 'Tu sesión no tiene acceso a esta consulta.';
  if (error.codigo === 'CONSULTA_NO_DISPONIBLE' || error.response?.status === 404) {
    return 'La consulta de suscripción no está disponible.';
  }
  return 'No pudimos verificar el plan y el consumo.';
};

function CargaConsumo({ detalle }) {
  return <div className="hf-skeleton hf-suscripcion__carga" role="status" aria-busy="true">
    <span className="hf-skeleton-etiqueta">Consultando plan y consumo…</span>
    <div className="hf-skeleton-visual" aria-hidden="true">
      <Trazo ancho="min(60%, 16rem)" />
      <div className="hf-suscripcion__grilla">
        {[0, 1, 2].map(indice => <div className="hf-suscripcion__tarjeta" key={indice}>
          <Trazo ancho="68%" alto=".85rem" /><Trazo ancho="42%" alto="1.5rem" />
          <Trazo ancho={indice ? '100%' : '55%'} alto={indice ? '.45rem' : '.85rem'} />
        </div>)}
      </div>
      {detalle && <>
        <div className="hf-suscripcion__comparativa-cabecera">
          <Trazo ancho="11rem" alto="1.35rem" /><Trazo ancho="10rem" alto="2.5rem" />
        </div>
        <div className="hf-suscripcion__grilla">
          {[0, 1, 2].map(indice => <div className="hf-suscripcion__tarjeta" key={indice}>
            <Trazo ancho="66%" /><Trazo ancho="54%" alto="1.5rem" /><Trazo ancho="80%" /><Trazo ancho="58%" />
          </div>)}
        </div>
      </>}
    </div>
  </div>;
}

function BarraConsumo({ titulo, usados, limite }) {
  return <progress className="hf-suscripcion__barra" max={limite} value={Math.min(usados, limite)}
    data-exceso={usados > limite || undefined} aria-label={titulo} aria-valuetext={`${usados} de ${limite}`} />;
}

function ConsumoEmpresa({ api, empresa, detalle, vigenteComercial, renderPlanes, revisionPagos }) {
  const [resultado, setResultado] = useState(null);

  useEffect(() => {
    const solicitud = new AbortController();
    consultarSuscripcionEmpresa(api, empresa.idEmpresa, solicitud.signal).then(
      datos => { if (!solicitud.signal.aborted) setResultado({ api, datos }); },
      error => {
        if (solicitud.signal.aborted) return;
        if (error.response?.status === 404 && error.response.data?.codigo === 'SUSCRIPCION_NO_DISPONIBLE') {
          setResultado({ api, sinSuscripcion: true });
        } else setResultado({ api, error: mensajeError(error) });
      },
    );
    return () => solicitud.abort();
  }, [api, empresa.idEmpresa, revisionPagos]);

  if (resultado?.api !== api) return <CargaConsumo detalle={detalle} />;
  if (resultado.error || resultado.sinSuscripcion) return <>
    <p className="hf-suscripcion__mensaje" role={resultado.error ? 'alert' : 'status'}>
      {resultado.error || `${empresa.nombre} no tiene una suscripción vigente.`}
    </p>
    {detalle && (renderPlanes ? renderPlanes(undefined, 'mensual') : !resultado.error && <Comparativa />)}
  </>;

  const datos = resultado.datos;
  const vigenteCoincide = vigenteComercial?.plan === datos.codigoPlan && vigenteComercial.ciclo === datos.ciclo.toLowerCase();
  if (vigenteComercial?.estado === 'activa' && !vigenteCoincide) return <>
    <p className="hf-suscripcion__mensaje" role="status">El plan y los cupos se están actualizando. Volvé a consultar el estado.</p>
    {renderPlanes(undefined, 'mensual')}
  </>;
  const vencePrueba = vigenteCoincide
    ? vigenteComercial.pruebaInicial && fechaSuscripcion(vigenteComercial.venceEn)
    : fechaSuscripcion(datos.vencePrueba);
  const fechaVigencia = vigenteCoincide && fechaSuscripcion(vigenteComercial.venceEn);
  const inicioVigencia = vigenteCoincide && vigenteComercial.estado === 'activa' && fechaSuscripcion(vigenteComercial.iniciaEn);
  const etiquetaVigencia = vigenteCoincide && vigenteComercial.estado !== 'activa'
    ? { vencida: 'Plan vencido', bloqueada: 'Plan bloqueado' }[vigenteComercial.estado]
    : vencePrueba ? 'Prueba Inicial activa' : renderPlanes ? 'Plan activo' : 'Activa';
  return (
    <><div className="hf-suscripcion__consumo">
      <p className="hf-suscripcion__empresa">{empresa.nombre}</p>
      <dl className="hf-suscripcion__grilla">
        <div className="hf-suscripcion__tarjeta hf-plan-vigente">
          <dt>Plan actual</dt>
          <dd>{vencePrueba ? `Prueba ${datos.nombrePlan}` : datos.nombrePlan}</dd>
          <dd className="hf-suscripcion__detalle">
            Ciclo {datos.ciclo.toLowerCase()}
            {detalle && etiquetaVigencia && <span className="hf-plan-chip"
              data-tono={etiquetaVigencia === 'Plan bloqueado' || etiquetaVigencia === 'Plan vencido' ? 'aviso' : 'bien'}>{etiquetaVigencia}</span>}
          </dd>
          {vencePrueba && <dd className="hf-suscripcion__detalle">
            Hasta el {vencePrueba}, hora argentina. Sin cargo automático por la prueba.
          </dd>}
          {!vencePrueba && inicioVigencia && <dd className="hf-suscripcion__detalle">Inicio · {inicioVigencia}</dd>}
          {!vencePrueba && fechaVigencia && <dd className="hf-suscripcion__detalle">Vencimiento · {fechaVigencia}</dd>}
        </div>
        <div className="hf-suscripcion__tarjeta">
          <dt><SecurityIcon name="building" /> Propiedades activas</dt>
          <dd>{datos.propiedadesActivas} de {datos.limitePropiedades}</dd>
          <dd><BarraConsumo titulo="Propiedades activas" usados={datos.propiedadesActivas} limite={datos.limitePropiedades} /></dd>
          <dd className="hf-suscripcion__detalle">{detalleCupo(datos.propiedadesActivas, datos.limitePropiedades)}</dd>
        </div>
        <div className="hf-suscripcion__tarjeta">
          <dt><SecurityIcon name="users" /> Cupos de usuarios ocupados</dt>
          <dd>{datos.cuposUsuariosOcupados} de {datos.limiteUsuarios}</dd>
          <dd><BarraConsumo titulo="Cupos de usuarios ocupados" usados={datos.cuposUsuariosOcupados} limite={datos.limiteUsuarios} /></dd>
          <dd className="hf-suscripcion__detalle">
            {datos.usuariosActivos} {datos.usuariosActivos === 1 ? 'usuario activo' : 'usuarios activos'} ·{' '}
            {datos.invitacionesPendientes} {datos.invitacionesPendientes === 1 ? 'invitación pendiente' : 'invitaciones pendientes'}
          </dd>
          <dd className="hf-suscripcion__detalle">{detalleCupo(datos.cuposUsuariosOcupados, datos.limiteUsuarios)}</dd>
        </div>
      </dl>
    </div>
    {detalle && (renderPlanes
      ? renderPlanes(datos.codigoPlan, datos.ciclo.toLowerCase(), datos)
      : <Comparativa codigoActual={datos.codigoPlan} cicloActual={datos.ciclo.toLowerCase()} />)}
    </>
  );
}

function detalleCupo(usados, limite) {
  if (usados === limite) return 'Cupo completo';
  if (usados > limite) return `${usados - limite} por encima del cupo`;
  const libres = limite - usados;
  return libres === 1 ? '1 cupo disponible' : `${libres} cupos disponibles`;
}

function ConsultaSuscripcion({ api, detalle, onVerPlan, administrador }) {
  const titulo = useId();
  const [listado, setListado] = useState(null);
  const [seleccion, setSeleccion] = useState('');

  useEffect(() => {
    const solicitud = new AbortController();
    listarEmpresasSuscripcion(api, solicitud.signal).then(
      empresas => {
        if (solicitud.signal.aborted) return;
        setSeleccion(empresas.length === 1 ? String(empresas[0].idEmpresa) : '');
        setListado({ api, empresas });
      },
      error => { if (!solicitud.signal.aborted) setListado({ api, error: mensajeError(error) }); },
    );
    return () => solicitud.abort();
  }, [api]);

  const vigente = listado?.api === api ? listado : null;
  const empresas = vigente?.empresas ?? [];
  const empresa = empresas.find(item => String(item.idEmpresa) === seleccion);
  const pagosOperativos = import.meta.env.VITE_PLANES_PAGO_OPERATIVOS === '1';
  const pagosPrueba = !pagosOperativos && import.meta.env.VITE_PLANES_PAGO_PRUEBAS === '1';
  const contratacionHabilitada = detalle && empresas.length === 1 && (pagosOperativos || pagosPrueba);

  return (
    <section className="hf-suscripcion" data-detalle={detalle || undefined} aria-labelledby={titulo}>
      <div className="hf-suscripcion__cabecera">
        <span className="hf-suscripcion__icono"><SecurityIcon name="building" /></span>
        <div><h2 id={titulo}>{detalle ? 'Mi plan' : 'Plan y consumo'}</h2>
          {detalle && <p className="hf-suscripcion__nota">Administrá tu suscripción y revisá los cupos de tu empresa.</p>}
        </div>
        {onVerPlan && <a className="hf-suscripcion__enlace" href="/configuracion/mi-plan" onClick={evento => {
          if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
          evento.preventDefault();
          onVerPlan();
        }}>Ver mi plan <SecurityIcon name="right" /></a>}
      </div>
      {!vigente && <CargaConsumo detalle={detalle} />}
      {vigente?.error && <p className="hf-suscripcion__mensaje" role="alert">{vigente.error}</p>}
      {vigente?.empresas?.length === 0 && <p className="hf-suscripcion__mensaje" role="status">Tu sesión no tiene empresas habilitadas.</p>}
      {empresas.length > 1 && (
        <label className="hf-suscripcion__selector">
          Empresa
          <select value={seleccion} onChange={evento => setSeleccion(evento.target.value)}>
            <option value="">Elegí una empresa</option>
            {empresas.map(item => <option key={item.idEmpresa} value={item.idEmpresa}>{item.nombre}</option>)}
          </select>
        </label>
      )}
      {empresa && (contratacionHabilitada
        ? <ContratacionPlan key={empresa.idEmpresa} api={api} administrador={administrador}>
          {({ vigente, renderPlanes, revision }) => <ConsumoEmpresa api={api} empresa={empresa} detalle={detalle}
            vigenteComercial={vigente} renderPlanes={renderPlanes} revisionPagos={revision} />}
        </ContratacionPlan>
        : <ConsumoEmpresa key={empresa.idEmpresa} api={api} empresa={empresa} detalle={detalle} />)}
    </section>
  );
}

// Recibe el usuario ya validado por el host. El backend autoriza cada consulta y membresía.
export default function ResumenSuscripcion({ usuario, apiAutenticada, detalle = false, onVerPlan }) {
  if (!apiAutenticada || !Number.isSafeInteger(usuario?.idUsuario) || usuario.idUsuario <= 0 ||
      usuario.debeCambiarPassword !== false || !['Administrador', 'Operador'].includes(usuario.rol)) {
    return null;
  }
  return (
    <ConsultaSuscripcion
      key={JSON.stringify([usuario.idUsuario, usuario.rol, usuario.versionRegistro])}
      api={apiAutenticada}
      detalle={detalle}
      administrador={usuario.rol === 'Administrador'}
      onVerPlan={onVerPlan}
    />
  );
}
