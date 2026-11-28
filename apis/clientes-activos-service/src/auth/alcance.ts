import { Problemas } from '../common/problema';
import type { UsuarioActual } from './usuario-actual';

/**
 * Regla de acceso del servicio:
 * - super-admi (administrador de la plataforma) ve y gestiona todo → devuelve null (sin filtro).
 * - el resto solo ve los recursos del RUC de su empresa (viaja en el JWT).
 */
export function rucPermitido(u: UsuarioActual): string | null {
  if (u.role === 'super-admi') return null;
  return u.empresaRuc ?? '00000000000'; // sin RUC → no ve nada
}

/** Lanza 404 si el recurso pertenece a otro cliente (no se revela su existencia). */
export function verificarRuc(u: UsuarioActual, clienteRuc: string, recurso: string) {
  const ruc = rucPermitido(u);
  if (ruc !== null && ruc !== clienteRuc) throw Problemas.noEncontrado(`${recurso} no existe.`);
}
