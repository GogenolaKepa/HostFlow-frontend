export function validarPasswordNueva(password, confirmacion) {
  if (typeof password !== "string" || [...password].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) || [...password].length < 12 || new TextEncoder().encode(password).length > 72) {
    return "La contraseña debe tener al menos 12 caracteres y como máximo 72 bytes UTF-8, sin caracteres de control.";
  }
  return password === confirmacion ? "" : "Las contraseñas no coinciden.";
}

export function mensajeCuenta(error) {
  const codigo = error.response?.data?.codigo;
  if (codigo === 'CUPO_USUARIOS_AGOTADO') return 'Alcanzaste el cupo de usuarios de tu plan. Revisá el consumo en Configuración → Mi plan.';
  if (codigo === 'SUSCRIPCION_NO_VIGENTE') return 'Tu empresa necesita una suscripción vigente para activar más usuarios.';
  if (codigo === 'ALTA_REQUIERE_INVITACION') return 'Para incorporar a alguien, usá Enviar invitación en Usuarios.';
  if (codigo === 'USUARIO_PROTEGIDO') return error.response.data.mensaje || 'Esta cuenta está protegida. No se pudo aplicar el cambio.';
  return error.response?.data?.mensaje || "No se pudo completar la operación. Comprobá la conexión y reintentá.";
}

export function puedeGestionarUsuarios(usuario) {
  return usuario?.gestionCuentasDisponible === true && usuario?.debeCambiarPassword === false &&
    usuario?.permisos?.includes("usuarios.ver");
}
