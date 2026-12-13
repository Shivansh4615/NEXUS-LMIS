import { getPermissionsForRole } from '../constants/rbac.js';
import { AppError } from '../utils/AppError.js';

/**
 * Enforces RBAC role and/or permission checks on authenticated requests.
 * Checks canonical ROLE_PERMISSIONS on server side rather than trusting raw body/claim mutations.
 *
 * @param {{ roles?: string[], permissions?: string[] }} [policy]
 */
export function authorize({ roles = [], permissions = [] } = {}) {
  return (req, _res, next) => {
    if (!req.user || !req.user.role) {
      return next(new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED'));
    }

    if (roles.length > 0 && !roles.includes(req.user.role)) {
      return next(new AppError('Insufficient role privileges', 403, 'FORBIDDEN'));
    }

    if (permissions.length > 0) {
      const allowedPermissions = new Set(getPermissionsForRole(req.user.role));
      const hasAllPermissions = permissions.every((perm) => allowedPermissions.has(perm));
      if (!hasAllPermissions) {
        return next(new AppError('Insufficient permission scope', 403, 'FORBIDDEN'));
      }
    }

    return next();
  };
}
