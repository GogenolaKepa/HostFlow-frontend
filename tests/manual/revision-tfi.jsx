import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Calendario from '../../src/pages/Calendario';
import Propiedades from '../../src/pages/Propiedades';
import Reportes from '../../src/pages/Reportes';
import api from '../../src/services/api';
import { PermisosContext } from '../../src/context/PermisosContext';
import { BorradoresContext } from '../../src/context/BorradoresContext';
import { MonedasContext } from '../../src/context/MonedasContext';
import { calendarioVisual, propiedadVisual, reportesVisuales } from '../fixtures/visual-modulos';
import '../../src/App.css';

const escenario = new URLSearchParams(location.search).get('escenario');
const fixture = window.fixture = { calendario: 0, propiedades: 0, opciones: 0, reportes: 0 };
api.get = async (ruta, config) => {
  if (ruta.startsWith('/dashboard/reportes?')) {
    fixture.reportes++;
    return { data: { reportes: reportesVisuales } };
  }
  switch (ruta) {
    case '/calendario': {
      fixture.calendario++;
      fixture.filtro = config.params.idPropiedad ?? '';
      if (escenario === 'carrera' && fixture.calendario === 1) {
        return new Promise((_resolve, reject) => {
          fixture.resolverAnterior = () => reject(Error('Respuesta anterior'));
          config.signal?.addEventListener('abort', () => { fixture.abortada = true; }, { once: true });
        });
      }
      if (escenario === 'limpiezas') await new Promise(resolve => setTimeout(resolve, 120));
      return { data: calendarioVisual };
    }
    case '/limpiezas':
      if (escenario === 'limpiezas') throw Error('Limpiezas no disponibles');
      return { data: { limpiezas: [] } };
    case '/propiedades':
      if (++fixture.propiedades === 1) throw Error('Listado no disponible');
      return { data: { propiedades: fixture.propiedades === 2 ? [] : [
        { ...propiedadVisual, imagenPrincipal: '/uploads/propiedades/1/ficticia.png' },
        { ...propiedadVisual, idPropiedad: 2, nombre: 'Sin fotografía', imagenPrincipal: null }
      ] } };
    case '/dashboard/reportes/opciones':
      if (++fixture.opciones === 1) throw Error('Opciones no disponibles');
      return { data: { opciones: { propiedades: [propiedadVisual], canales: [], estados: [] } } };
    default: throw Error('Ruta inesperada en el entorno de prueba');
  }
};
const contenido = escenario === 'propiedades' ? <Propiedades />
  : escenario === 'reportes' ? <Reportes /> : <Calendario />;
const protector = { registrar: () => ({ actualizar() {}, liberar() {} }), solicitar: accion => accion() };
const vista =
  <PermisosContext.Provider value={['propiedades.gestionar']}>
    <BorradoresContext.Provider value={{ protector }}>
      <MonedasContext.Provider value={{ estado: {activado: false}, tarifas: [] }}>
        {contenido}
      </MonedasContext.Provider>
    </BorradoresContext.Provider>
  </PermisosContext.Provider>;
createRoot(document.getElementById('root')).render(escenario === 'carrera' ? <StrictMode>{vista}</StrictMode> : vista);
