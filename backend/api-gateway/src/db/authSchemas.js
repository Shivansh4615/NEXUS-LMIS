import { ALL_ROLES } from '../constants/rbac.js';

export const AUTH_COLLECTIONS = {
  USERS: 'users',
  REFRESH_TOKENS: 'refresh_tokens'
};

const NON_EMPTY_STRING = { bsonType: 'string', minLength: 1 };
const NULLABLE_NON_EMPTY_STRING = {
  oneOf: [{ bsonType: 'null' }, { bsonType: 'string', minLength: 1 }]
};
const NULLABLE_DATE = {
  oneOf: [{ bsonType: 'null' }, { bsonType: 'date' }]
};

/**
 * MongoDB $jsonSchema validators for Day 6 authentication & token persistence.
 */
export const AUTH_VALIDATORS = {
  [AUTH_COLLECTIONS.USERS]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'userId',
        'email',
        'name',
        'passwordHash',
        'role',
        'authProviders',
        'googleSub',
        'emailVerified',
        'isActive',
        'lastLoginAt',
        'createdAt',
        'updatedAt'
      ],
      properties: {
        userId: NON_EMPTY_STRING,
        email: { bsonType: 'string', minLength: 3, maxLength: 254 },
        name: { bsonType: 'string', minLength: 1, maxLength: 120 },
        passwordHash: {
          oneOf: [{ bsonType: 'null' }, { bsonType: 'string', minLength: 20 }]
        },
        role: { enum: ALL_ROLES },
        authProviders: {
          bsonType: 'array',
          minItems: 1,
          items: { enum: ['local', 'google'] }
        },
        googleSub: NULLABLE_NON_EMPTY_STRING,
        emailVerified: { bsonType: 'bool' },
        isActive: { bsonType: 'bool' },
        lastLoginAt: NULLABLE_DATE,
        createdAt: { bsonType: 'date' },
        updatedAt: { bsonType: 'date' }
      }
    }
  },

  [AUTH_COLLECTIONS.REFRESH_TOKENS]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'tokenId',
        'tokenFamilyId',
        'userId',
        'tokenHash',
        'expiresAt',
        'createdAt',
        'revokedAt',
        'revokedReason',
        'replacedByTokenId'
      ],
      properties: {
        tokenId: NON_EMPTY_STRING,
        tokenFamilyId: NON_EMPTY_STRING,
        userId: NON_EMPTY_STRING,
        tokenHash: { bsonType: 'string', pattern: '^[a-f0-9]{64}$' },
        expiresAt: { bsonType: 'date' },
        createdAt: { bsonType: 'date' },
        revokedAt: NULLABLE_DATE,
        revokedReason: {
          oneOf: [
            { bsonType: 'null' },
            { enum: ['rotated', 'logout', 'reuse_detected', 'expired', 'admin_revoked'] }
          ]
        },
        replacedByTokenId: NULLABLE_NON_EMPTY_STRING,
        userAgent: NULLABLE_NON_EMPTY_STRING,
        ipAddress: NULLABLE_NON_EMPTY_STRING
      }
    }
  }
};

/**
 * MongoDB indexes for Day 6 auth collections (9 custom indexes + 2 _id_ = 11 total).
 * Includes unique email, unique partial googleSub ($type: 'string'), unique tokenHash,
 * and automatic TTL expiration on expiresAt.
 */
export const AUTH_INDEXES = {
  [AUTH_COLLECTIONS.USERS]: [
    { key: { userId: 1 }, name: 'uniq_user_id', unique: true },
    { key: { email: 1 }, name: 'uniq_user_email', unique: true },
    {
      key: { googleSub: 1 },
      name: 'uniq_user_google_sub_partial',
      unique: true,
      partialFilterExpression: { googleSub: { $type: 'string' } }
    },
    { key: { role: 1, isActive: 1 }, name: 'idx_user_role_active' }
  ],
  [AUTH_COLLECTIONS.REFRESH_TOKENS]: [
    { key: { tokenId: 1 }, name: 'uniq_refresh_token_id', unique: true },
    { key: { tokenHash: 1 }, name: 'uniq_refresh_token_hash', unique: true },
    { key: { userId: 1, revokedAt: 1, expiresAt: -1 }, name: 'idx_refresh_user_active' },
    { key: { tokenFamilyId: 1, revokedAt: 1 }, name: 'idx_refresh_family_revoked' },
    { key: { expiresAt: 1 }, name: 'idx_refresh_expires_ttl', expireAfterSeconds: 0 }
  ]
};
