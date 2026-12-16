import { useEffect, useState } from "react";
import api from "../../services/api";
import { mensajeCuenta } from "../../services/cuentas";
import { SecurityDialog, SecurityFeedback } from "./SecurityUI";

export default function AsignarRol({ usuario, cerrar, alGuardar }) {
  const [roles, setRoles] = useState(null);
  const [seleccion, setSeleccion] = useState(String(usuario.rolAcceso?.id ?? ""));
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/roles/asignables", {signal: controller.signal})
      .then(({data}) => { if (!controller.signal.aborted) setRoles(data.roles); })
      .catch(fallo => { if (!controller.signal.aborted) setError(mensajeCuenta(fallo)); });
    return () => controller.abort();
  }, []);

  const elegido = roles?.find(r => String(r.id) === seleccion);
  async function guardar(event) {
    event.preventDefault();
    setOcupado(true); setError("");
    try {
      await api.put("/usuarios/" + usuario.idUsuario + "/rol", {
        idRolEmpresa: elegido?.id ?? null,
        versionRegistro: usuario.versionRegistro,
        ...(elegido ? {versionRol: elegido.versionRegistro} : {}),
      });
      alGuardar();
    } catch (fallo) { setError(mensajeCuenta(fallo)); }
    finally { setOcupado(false); }
  }

  return <SecurityDialog className="rbac-dialog" compact title="Asignar rol" description={usuario.nombre}
    busy={ocupado} onClose={cerrar}>
    <form onSubmit={guardar}>
      {error && <SecurityFeedback error>{error}</SecurityFeedback>}
      <div className="security-field"><label htmlFor="rbac-asignar">Rol de acceso</label>
        <select id="rbac-asignar" value={seleccion} disabled={ocupado || !roles} onChange={e => setSeleccion(e.target.value)}>
          <option value="">Operador · rol de sistema</option>
          {seleccion && roles && !elegido && <option value={seleccion} disabled>Rol archivado</option>}
          {roles?.map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}
        </select>
      </div>
      <p>El cambio cerrará las sesiones del usuario.</p>
      <div className="security-dialog-actions">
        <button type="button" className="secondary-button" disabled={ocupado} onClick={cerrar}>Cancelar</button>
        <button className="primary-button" disabled={ocupado || !roles || Boolean(seleccion && !elegido)}>Guardar asignación</button>
      </div>
    </form>
  </SecurityDialog>;
}
