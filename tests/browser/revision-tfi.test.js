import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { abrirNavegador } from '../helpers/navegadorComercial.js';
import { puertoAislado } from '../helpers/puertoAislado.js';
import { cacheViteAislada } from '../helpers/cacheVite.js';

test('Regresiones de Calendario, Propiedades y Reportes', { timeout: 60000 }, async t => {
  const cache = cacheViteAislada();
  const port = await puertoAislado();
  const origen = `http://127.0.0.1:${port}`;
  let vite, browser;
  try {
    vite = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)),
      configFile: false, envDir: false, cacheDir: cache.ruta, plugins: [react()],
      server: { host: '127.0.0.1', port, strictPort: true, ws: false } });
    await vite.listen();
    browser = await abrirNavegador(process.env.HOSTFLOW_TEST_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe');
    const { command, evaluate, esperar } = browser;
    browser.on('Fetch.requestPaused', ({ requestId, request }) => {
      const local = request.url.startsWith(origen + '/') && request.method === 'GET';
      return command(local ? 'Fetch.continueRequest' : 'Fetch.failRequest', local ? { requestId } : { requestId, errorReason: 'BlockedByClient' });
    });
    await command('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    const visitar = async escenario => {
      await command('Page.navigate', { url: `${origen}/tests/manual/revision-tfi.html?escenario=${escenario}` });
      await esperar(`location.search === '?escenario=${escenario}' && !!window.fixture`);
    };
    const texto = valor => esperar(`document.body.innerText.includes(${JSON.stringify(valor)})`);
    const boton = valor => evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(valor)}).click()`);
    const responsive = async () => {
      for (const width of [320, 820, 1440]) {
        await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width === 320 });
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), `Desborde a ${width} px`);
      }
    };
    const captura = async nombre => {
      const salida = process.env.HOSTFLOW_REVISION_TFI_CAPTURAS;
      if (!salida) return;
      fs.mkdirSync(salida, { recursive: true });
      const { data } = await command('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(salida, nombre + '.png'), Buffer.from(data, 'base64'));
    };
    await t.test('respuesta anterior no borra el calendario ya visible', async () => {
      await visitar('carrera');
      await esperar('!!document.querySelector(".calendar-page") && window.fixture.calendario >= 2');
      await evaluate('window.fixture.resolverAnterior()');
      await evaluate('new Promise(resolve => setTimeout(resolve, 100))');
      await captura('calendario-respuesta-atrasada');
      assert.equal(await evaluate("!document.body.innerText.includes('No se pudo cargar el calendario.')"), true);
      assert.equal(await evaluate('window.fixture.abortada'), true);
    });
    if (process.env.HOSTFLOW_SOLO_CARRERA === '1') return;
    await t.test('fallo de limpiezas conserva calendario y permite cambiar mes', async () => {
      await visitar('limpiezas');
      await texto('No se pudieron cargar las limpiezas.');
      assert.ok(await evaluate('!!document.querySelector(".calendar-page")'));
      await evaluate("document.querySelector('button[aria-label=\"Mes siguiente\"]').click()");
      await esperar('!!document.querySelector(".hf-skeleton--calendario")');
      await esperar('window.fixture.calendario === 2 && !!document.querySelector(".calendar-page")');
      await evaluate(`(() => {
        const filtro = document.querySelector('#calendar-property-filter');
        filtro.value = '1';
        filtro.dispatchEvent(new Event('change', {bubbles: true}));
      })()`);
      await esperar('window.fixture.calendario === 4 && !!document.querySelector(".calendar-page")');
      assert.equal(await evaluate("document.querySelector('#calendar-property-filter').value"), '1');
      await responsive();
      await captura('calendario-limpiezas');
      await evaluate("document.querySelector('button.calendar-month-day').click()");
      await esperar('!!document.querySelector(".calendar-day-modal[role=dialog]")');
      await evaluate("document.querySelector('button[aria-label=\"Cerrar detalle\"]').click()");
      await esperar('!document.querySelector(".calendar-day-modal")');
    });
    await t.test('listado distingue fallo, vacío y portada ausente o fallida', async () => {
      await visitar('propiedades');
      await texto('No se pudieron cargar las propiedades.');
      assert.equal(await evaluate("document.body.innerText.includes('Todavía no hay propiedades registradas.')"), false);
      await boton('Reintentar carga');
      await texto('Todavía no hay propiedades registradas.');
      await boton('Recargar propiedades');
      await texto('Portada no disponible');
      await texto('Sin portada');
      await boton('Nueva propiedad');
      await esperar("document.querySelector('label[for=propiedad-nombre]')?.control?.name === 'nombre'");
      await responsive();
      await captura('propiedades-portadas-y-formulario');
    });
    await t.test('reintentar filtros conserva el reporte y su formulario', async () => {
      await visitar('reportes');
      await texto('No se pudieron cargar las opciones de filtros.');
      await esperar('!!document.querySelector(".reportes-property-table")');
      await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith('Filtros')).click()");
      await evaluate(`(() => {
        const periodo = document.querySelector('.reportes-filter-panel select[name=periodo]');
        periodo.value = 'personalizado';
        periodo.dispatchEvent(new Event('change', {bubbles: true}));
      })()`);
      const antes = await evaluate('window.fixture.reportes');
      await captura('reportes-filtros');
      await boton('Reintentar opciones de filtros');
      await esperar('window.fixture.opciones === 2 && !document.querySelector(".reportes-error")');
      assert.equal(await evaluate('window.fixture.reportes'), antes);
      assert.equal(await evaluate("document.querySelector('.reportes-filter-panel select[name=periodo]').value"), 'personalizado');
      await responsive();
    });
  } finally {
    try { await browser?.cerrar(); }
    finally { await vite?.close(); cache.limpiar(); }
  }
});
