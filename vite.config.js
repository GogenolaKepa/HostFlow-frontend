import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import {validarBuildPublico} from './src/services/configuracionApiPublica.js'

// https://vite.dev/config/
export default defineConfig(({command,mode})=>{
  if (command === 'build') {
    const env = loadEnv(mode, process.cwd(), 'VITE_')
    validarBuildPublico(env, mode)
    if (mode === 'cloudflare') {
      const commit = process.env.CF_PAGES_COMMIT_SHA
      const variante = env.VITE_PLANES_PAGO_OPERATIVOS === '1' ? 'comercial' : 'consulta'
      const assetsDir = /^[a-f0-9]{40}$/i.test(commit ?? '')
        ? ['assets', commit.slice(0, 12).toLowerCase(), variante].join('/')
        : 'assets'
      return {
        plugins: [react()],
        build: { assetsDir },
        define: {
          'import.meta.env.VITE_CONSULTA_SUSCRIPCION': JSON.stringify(env.VITE_CONSULTA_SUSCRIPCION ?? '1'),
        },
      }
    }
  }
  return {plugins:[react()]}
})
