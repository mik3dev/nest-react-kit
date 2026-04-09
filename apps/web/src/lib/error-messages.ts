import { ApiError } from './api-error.js';

const MESSAGES: Record<string, string> = {
  validation_failed: 'Revisa los campos del formulario.',
  invalid_credentials: 'Email o contraseña incorrectos.',
  email_already_registered: 'Ese email ya está registrado.',
  email_not_verified: 'Debes verificar tu email antes de continuar.',
  account_locked:
    'Cuenta bloqueada temporalmente por demasiados intentos fallidos.',
  token_expired: 'Este enlace expiró. Solicita uno nuevo.',
  token_already_consumed: 'Este enlace ya fue utilizado.',
  token_not_found: 'Enlace inválido o inexistente.',
  insufficient_scope: 'No tienes permiso para esta acción.',
  not_a_member: 'No eres miembro de esta organización.',
  api_key_revoked: 'Esta API key fue revocada.',
  api_key_expired: 'Esta API key expiró.',
  ip_not_allowed: 'Tu IP no está permitida para esta API key.',
  csrf_token_mismatch: 'Sesión expirada. Recarga la página.',
  organization_slug_taken: 'Ya existe una organización con ese nombre.',
  cannot_remove_last_owner: 'No puedes quitar al último owner de la organización.',
  insufficient_permissions: 'No tienes permisos suficientes para esta acción.',
  cannot_modify_personal_organization: 'No puedes modificar una organización personal.',
  invalid_organization_name: 'El nombre de la organización no es válido.',
  invitation_not_found: 'Invitación no encontrada.',
  invitation_already_consumed: 'Esta invitación ya fue aceptada por el invitado.',
  throttled: 'Demasiados intentos. Intenta de nuevo en unos minutos.',
  same_email: 'El nuevo email es igual al actual.',
  email_already_in_use: 'Ese email ya está en uso por otra cuenta.',
  cannot_delete_account_last_owner:
    'No puedes eliminar tu cuenta mientras seas el único owner de una organización.',
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return MESSAGES.throttled!;
    const message = MESSAGES[error.code];
    if (message) return message;
  }
  return 'Ha ocurrido un error inesperado. Inténtalo de nuevo.';
}
