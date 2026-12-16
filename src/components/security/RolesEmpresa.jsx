import { useEffect, useState } from "react";
import api from "../../services/api";
import { mensajeCuenta } from "../../services/cuentas";
import { RoleBadge, SecurityDialog, SecurityFeedback } from "./SecurityUI";

const modulo = {calendario:"Calendario", reservas:"Reservas", limpiezas:"Limpiezas",
  imagenes:"Imágenes", huespedes:"Huéspedes", notificaciones:"Notificaciones"};
const accion = {ver:"Consultar", preferencias:"Administrar preferencias personales"};
const etiquetas = {"reservas.modificar":"Reprogramar estadías manuales", "huespedes.modificar":"Editar nombre y apellido", "limpiezas.estado":"Cambiar estado de tareas"};
const etiqueta = clave => {
  const permiso = clave.split(".")[1];
  return etiquetas[clave] || accion[permiso] || permiso;
};

export default function RolesEmpresa({ cerrar }) {
  const [datos, setDatos] = useState(null);
  const [borrador, setBorrador] = useState(null);
  const [baja, setBaja] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const config = {signal: controller.signal};
    Promise.all([api.get("/roles/gestion", config), api.get("/roles/permisos", config)])
      .then(([roles, catalogo]) => {
        if (!controller.signal.aborted) setDatos({...roles.data, permisos: catalogo.data.permisos});
      }).catch(fallo => { if (!controller.signal.aborted) setError(mensajeCuenta(fallo)); });
    return () => controller.abort();
  }, [revision]);

  const grupos = Map.groupBy((datos?.permisos || []).filter(p => p.delegable), p => p.clave.split(".")[0]);
  async function guardar(event) {
    event.preventDefault();
    const {id, nombre, descripcion, permisos, versionRegistro} = borrador;
    const campos = {nombre, descripcion: descripcion?.trim() || null, permisos};
    await ejecutar(async () => {
      if (id) await api.put("/roles/" + id, {...campos, versionRegistro});
      else await api.post("/roles", campos);
      setBorrador(null);
    }, id ? "Rol actualizado." : "Rol creado.");
  }

  async function ejecutar(operacion, confirmacion) {
    setOcupado(true); setError(""); setMensaje("");
    try {
      await operacion();
      setMensaje(confirmacion); setRevision(n => n + 1);
    } catch (fallo) { setError(mensajeCuenta(fallo)); }
    finally { setOcupado(false); }
  }

  function alternar(clave) {
    setBorrador(rol => ({...rol, permisos: rol.permisos.includes(clave)
      ? rol.permisos.filter(p => p !== clave) : [...rol.permisos, clave]}));
  }

  return <section className="security-page security-users">
    <header className="section-header security-heading">
      <div><button type="button" className="secondary-button" onClick={cerrar}>Volver a Usuarios</button>
      <h1>Roles y permisos</h1><p>Definí qué puede consultar y hacer cada integrante de tu empresa. Para delegar una edición, incluí la consulta del mismo módulo.</p></div>
      {datos && <button type="button" className="primary-button" onClick={() => {
        setError(""); setBorrador({nombre:"", descripcion:"", permisos:[]});
      }}>Nuevo rol</button>}
    </header>
    {error && !borrador && !baja && <SecurityFeedback error>{error}</SecurityFeedback>}
    {mensaje && <p role="status">{mensaje}</p>}
    {!datos && !error && <p role="status">Cargando roles…</p>}
    {datos && <div className="security-table-wrap"><table className="security-table">
      <caption className="security-sr-only">Roles de la empresa</caption>
      <thead><tr><th>Rol</th><th>Estado</th><th>Permisos delegados</th><th>Acciones</th></tr></thead>
      <tbody>
        {datos.rolesSistema.map(r => <tr key={r.nombre}><td data-label="Rol"><RoleBadge rol={r.nombre}/></td>
          <td data-label="Estado">Protegido</td><td data-label="Permisos">Rol de sistema</td><td data-label="Acciones">—</td></tr>)}
        {datos.roles.map(r => <tr key={r.id}><td data-label="Rol"><RoleBadge rol={r.nombre}/>
          {r.descripcion && <small className="rbac-description">{r.descripcion}</small>}</td>
          <td data-label="Estado">{r.activo ? "Activo" : "Archivado"}</td>
          <td data-label="Permisos">{r.permisos.map(p => (modulo[p.split(".")[0]] || p) + " · " + etiqueta(p)).join(", ") || "Cuenta propia"}</td>
          <td data-label="Acciones"><div className="rbac-actions">
            <button type="button" className="security-row-action" onClick={() => {
              setError(""); setBorrador({...r, consulta: !r.activo});
            }}>{r.activo ? "Editar" : "Consultar"}</button>
            {r.activo && <button type="button" className="security-row-action security-row-action--danger"
              onClick={() => {setError(""); setBaja(r);}}>Dar de baja</button>}
          </div></td></tr>)}
      </tbody>
    </table></div>}
    {borrador && <SecurityDialog className={borrador.consulta ? "rbac-dialog" : "rbac-dialog rbac-dialog--editor"} title={borrador.consulta ? "Consultar rol" : borrador.id ? "Editar rol" : "Nuevo rol"}
      description="Los cambios de permisos cierran las sesiones de los usuarios de este rol."
      busy={ocupado} onClose={() => setBorrador(null)}>
      <form onSubmit={guardar}>
        {error && <SecurityFeedback error>{error}</SecurityFeedback>}
        <div className="security-form-grid">
          <div className="security-field"><label htmlFor="rbac-nombre">Nombre del rol</label>
            <input id="rbac-nombre" required maxLength={50} disabled={ocupado || borrador.consulta}
              value={borrador.nombre} onChange={e => setBorrador({...borrador,nombre:e.target.value})}/></div>
          <div className="security-field"><label htmlFor="rbac-descripcion">Descripción</label>
            <input id="rbac-descripcion" maxLength={200} disabled={ocupado || borrador.consulta}
              value={borrador.descripcion || ""} onChange={e => setBorrador({...borrador,descripcion:e.target.value})}/></div>
        </div>
        <div className="rbac-permissions">{[...grupos].map(([grupo, items]) => <fieldset key={grupo}
          disabled={ocupado || borrador.consulta}><legend>{modulo[grupo] || grupo}</legend>
          {items.map(({clave}) => <label key={clave}><input type="checkbox" checked={borrador.permisos.includes(clave)}
            onChange={() => alternar(clave)}/>{etiqueta(clave)}</label>)}</fieldset>)}</div>
        <div className="security-dialog-actions">
          <button type="button" className="secondary-button" disabled={ocupado} onClick={() => setBorrador(null)}>{borrador.consulta ? "Cerrar" : "Cancelar"}</button>
          {!borrador.consulta && <button className="primary-button" disabled={ocupado}>Guardar rol</button>}
        </div>
      </form>
    </SecurityDialog>}
    {baja && <SecurityDialog className="rbac-dialog" compact title="Dar de baja el rol" description={baja.nombre} busy={ocupado}
      onClose={() => setBaja(null)}>
      {error && <SecurityFeedback error>{error}</SecurityFeedback>}
      <div className="security-dialog-actions">
        <button type="button" className="secondary-button" disabled={ocupado} onClick={() => setBaja(null)}>Cancelar</button>
        <button type="button" className="security-danger-button" disabled={ocupado} onClick={() => ejecutar(async () => {
          await api.patch("/roles/" + baja.id + "/estado", {confirmar:true, versionRegistro:baja.versionRegistro});
          setBaja(null);
        }, "Rol archivado.")}>Confirmar baja</button>
      </div>
    </SecurityDialog>}
  </section>;
}
