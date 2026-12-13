export const ROLES = {
  ADMIN: 'admin',
  PLANNER: 'planner',
  ANALYST: 'analyst',
  TRAINING_PROVIDER: 'training_provider'
};

export const ALL_ROLES = Object.freeze(Object.values(ROLES));

// Least-privilege read-only default for public self-registration and new Google sign-ins
export const DEFAULT_PUBLIC_ROLE = ROLES.ANALYST;

export const PERMISSIONS = {
  USERS_READ: 'users:read',
  USERS_MANAGE: 'users:manage',
  PLANNING_READ: 'planning:read',
  PLANNING_WRITE: 'planning:write',
  RECOMMENDATIONS_MANAGE: 'recommendations:manage',
  ANALYTICS_READ: 'analytics:read',
  FORECASTING_RUN: 'forecasting:run',
  TRAINING_CAPACITY_READ: 'training_capacity:read',
  TRAINING_CAPACITY_WRITE: 'training_capacity:write',
  CANDIDATE_SUPPLY_READ: 'candidate_supply:read',
  CANDIDATE_SUPPLY_WRITE: 'candidate_supply:write'
};

export const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.ADMIN]: Object.freeze(Object.values(PERMISSIONS)),
  [ROLES.PLANNER]: Object.freeze([
    PERMISSIONS.PLANNING_READ,
    PERMISSIONS.PLANNING_WRITE,
    PERMISSIONS.RECOMMENDATIONS_MANAGE,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.TRAINING_CAPACITY_READ,
    PERMISSIONS.CANDIDATE_SUPPLY_READ
  ]),
  [ROLES.ANALYST]: Object.freeze([
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.FORECASTING_RUN,
    PERMISSIONS.PLANNING_READ,
    PERMISSIONS.TRAINING_CAPACITY_READ,
    PERMISSIONS.CANDIDATE_SUPPLY_READ
  ]),
  [ROLES.TRAINING_PROVIDER]: Object.freeze([
    PERMISSIONS.TRAINING_CAPACITY_READ,
    PERMISSIONS.TRAINING_CAPACITY_WRITE,
    PERMISSIONS.CANDIDATE_SUPPLY_READ,
    PERMISSIONS.CANDIDATE_SUPPLY_WRITE
  ])
});

export function getPermissionsForRole(role) {
  return [...(ROLE_PERMISSIONS[role] || [])];
}
