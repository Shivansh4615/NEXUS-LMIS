import { AUTH_COLLECTIONS } from '../db/authSchemas.js';
import { AppError } from '../utils/AppError.js';

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    userId: user.userId,
    email: user.email,
    name: user.name,
    role: user.role,
    authProviders: [...(user.authProviders || [])],
    emailVerified: Boolean(user.emailVerified),
    isActive: Boolean(user.isActive),
    lastLoginAt: user.lastLoginAt ? new Date(user.lastLoginAt).toISOString() : null,
    createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : null
  };
}

export class InMemoryUserRepository {
  constructor(initialUsers = []) {
    this.byId = new Map();
    for (const user of initialUsers) {
      this.byId.set(user.userId, { ...user });
    }
  }

  async findByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    for (const user of this.byId.values()) {
      if (user.email === normalized) return { ...user };
    }
    return null;
  }

  async findByUserId(userId) {
    const found = this.byId.get(userId);
    return found ? { ...found } : null;
  }

  async findByGoogleSub(googleSub) {
    if (!googleSub) return null;
    for (const user of this.byId.values()) {
      if (user.googleSub === googleSub) return { ...user };
    }
    return null;
  }

  async createUser(userDoc) {
    if (await this.findByEmail(userDoc.email)) {
      throw new AppError('An account with this email already exists', 409, 'EMAIL_ALREADY_EXISTS');
    }
    if (userDoc.googleSub && (await this.findByGoogleSub(userDoc.googleSub))) {
      throw new AppError('Google identity is already linked to another account', 409, 'GOOGLE_ACCOUNT_CONFLICT');
    }
    const stored = { ...userDoc, authProviders: [...userDoc.authProviders] };
    this.byId.set(stored.userId, stored);
    return { ...stored };
  }

  async linkGoogleAccount({ userId, googleSub, emailVerified = true, loginAt = new Date() }) {
    const existing = this.byId.get(userId);
    if (!existing) {
      throw new AppError('User account not found', 404, 'USER_NOT_FOUND');
    }
    const colliding = await this.findByGoogleSub(googleSub);
    if (colliding && colliding.userId !== userId) {
      throw new AppError('Google identity is already linked to another account', 409, 'GOOGLE_ACCOUNT_CONFLICT');
    }
    if (existing.googleSub && existing.googleSub !== googleSub) {
      throw new AppError('This email is already linked to a different Google account', 409, 'GOOGLE_ACCOUNT_CONFLICT');
    }

    const providers = Array.from(new Set([...(existing.authProviders || []), 'google']));
    const updated = {
      ...existing,
      googleSub,
      authProviders: providers,
      emailVerified: Boolean(existing.emailVerified || emailVerified),
      lastLoginAt: loginAt,
      updatedAt: loginAt
    };
    this.byId.set(userId, updated);
    return { ...updated };
  }

  async recordLoginTimestamp(userId, loginAt = new Date()) {
    const existing = this.byId.get(userId);
    if (!existing) return null;
    const updated = {
      ...existing,
      lastLoginAt: loginAt,
      updatedAt: loginAt
    };
    this.byId.set(userId, updated);
    return { ...updated };
  }
}

export class MongoUserRepository {
  constructor(dbProvider) {
    if (typeof dbProvider !== 'function') {
      throw new TypeError('MongoUserRepository requires an async dbProvider function');
    }
    this.dbProvider = dbProvider;
  }

  async _col() {
    const db = await this.dbProvider();
    return db.collection(AUTH_COLLECTIONS.USERS);
  }

  async findByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    const col = await this._col();
    return col.findOne({ email: normalized });
  }

  async findByUserId(userId) {
    const col = await this._col();
    return col.findOne({ userId });
  }

  async findByGoogleSub(googleSub) {
    if (!googleSub) return null;
    const col = await this._col();
    return col.findOne({ googleSub, googleSub: { $type: 'string' } });
  }

  async createUser(userDoc) {
    const col = await this._col();
    try {
      await col.insertOne(userDoc);
      return { ...userDoc };
    } catch (error) {
      if (error?.code === 11000) {
        const keyPattern = error.keyPattern || {};
        if (keyPattern.googleSub) {
          throw new AppError('Google identity is already linked to another account', 409, 'GOOGLE_ACCOUNT_CONFLICT');
        }
        throw new AppError('An account with this email already exists', 409, 'EMAIL_ALREADY_EXISTS');
      }
      throw new AppError('Failed to persist user account', 503, 'DATABASE_ERROR');
    }
  }

  async linkGoogleAccount({ userId, googleSub, emailVerified = true, loginAt = new Date() }) {
    const col = await this._col();
    const existing = await this.findByUserId(userId);
    if (!existing) {
      throw new AppError('User account not found', 404, 'USER_NOT_FOUND');
    }
    if (existing.googleSub && existing.googleSub !== googleSub) {
      throw new AppError('This email is already linked to a different Google account', 409, 'GOOGLE_ACCOUNT_CONFLICT');
    }

    try {
      const updated = await col.findOneAndUpdate(
        {
          userId,
          $or: [{ googleSub: null }, { googleSub }]
        },
        {
          $set: {
            googleSub,
            emailVerified: Boolean(existing.emailVerified || emailVerified),
            lastLoginAt: loginAt,
            updatedAt: loginAt
          },
          $addToSet: { authProviders: 'google' }
        },
        { returnDocument: 'after' }
      );

      if (!updated) {
        throw new AppError('This email is already linked to a different Google account', 409, 'GOOGLE_ACCOUNT_CONFLICT');
      }
      return updated;
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error?.code === 11000) {
        throw new AppError('Google identity is already linked to another account', 409, 'GOOGLE_ACCOUNT_CONFLICT');
      }
      throw new AppError('Failed to link Google identity', 503, 'DATABASE_ERROR');
    }
  }

  async recordLoginTimestamp(userId, loginAt = new Date()) {
    const col = await this._col();
    return col.findOneAndUpdate(
      { userId },
      { $set: { lastLoginAt: loginAt, updatedAt: loginAt } },
      { returnDocument: 'after' }
    );
  }
}
