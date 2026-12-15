import { useEffect } from 'react';
import CabeceraPublica from '../components/CabeceraPublica';
import ClienteLayout from '../components/ClienteLayout';
import '../styles/entrada-publica.css';

export default function AccesoPublico() {
  useEffect(() => { document.title = 'Iniciar sesión | HostFlow'; }, []);

  return (
    <ClienteLayout cabecera={<CabeceraPublica pantalla="acceso" />} titulo="titulo-acceso-publico">
      <h1 id="titulo-acceso-publico">Iniciar sesión</h1>
      <p>Elegí el acceso que corresponde a tu cuenta.</p>
      <div className="hf-cliente__opciones">
        <a href="/login">
          <strong>Entrar a mi panel de gestión</strong>
          <span>Si tu empresa ya está activa o acabás de verificar tu prueba, ingresá para gestionar tus alojamientos y reservas.</span>
          <span className="hf-entrada-publica__flecha" aria-hidden="true">→</span>
        </a>
        <a href="/clientes/login">
          <strong>Consultar una activación pendiente.</strong>
          <span>Si ya verificaste tu correo y tu empresa todavía no está activa, consultá el estado de activación de tu espacio.</span>
          <span className="hf-entrada-publica__flecha" aria-hidden="true">→</span>
        </a>
      </div>
    </ClienteLayout>
  );
}
