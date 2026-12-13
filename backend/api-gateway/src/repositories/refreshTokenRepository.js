import { AUTH_COLLECTIONS } from '../db/authSchemas.js';
import { AppError } from '../utils/AppError.js';

export class InMemoryRefreshTokenRepository {
  constructor() {
    this.byHash = new Map();
  }

  async saveToken(tokenDoc) {
    this.byHash.set(tokenDoc.tokenHash, { ...tokenDoc });
    return { ...tokenDoc };
  }

  async findByTokenHash(tokenHash) {
    const found = this.byHash.get(tokenHash);
    return found ? { ...found } : null;
  }

  async rotateToken({ oldTokenHash, newTokenDoc, rotatedAt = new Date() }) {
    const existing = this.byHash.get(oldTokenHash);
    if (!existing || existing.revokedAt !== null) {
      return { rotated: false };
    }

    this.byHash.set(oldTokenHash, {
      ...existing,
      revokedAt: rotatedAt,
      revokedReason: 'rotated',
      replacedByTokenId: newTokenDoc.tokenId
    });
    this.byHash.set(newTokenDoc.tokenHash, { ...newTokenDoc });
    return { rotated: true };
  }

  async revokeByTokenHash(tokenHash, reason = 'logout', revokedAt = new Date()) {
    const existing = this.byHash.get(tokenHash);
    if (!existing || existing.revokedAt !== null) {
      return { revoked: false };
    }
    this.byHash.set(tokenHash, {
      ...existing,
      revokedAt,
      revokedReason: reason
    });
    return { revoked: true };
  }

  async revokeFamily(tokenFamilyId, reason = 'reuse_detected', revokedAt = new Date()) {
    let count = 0;
    for (const [hash, doc] of this.byHash.entries()) {
      if (doc.tokenFamilyId === tokenFamilyId && doc.revokedAt === null) {
        this.byHash.set(hash, {
          ...doc,
          revokedAt,
          revokedReason: reason
        });
        count += 1;
      }
    }
    return { modifiedCount: count };
  }
}

export class MongoRefreshTokenRepository {
  constructor(dbProvider) {
    if (typeof dbProvider !== 'function') {
      throw new TypeError('MongoRefreshTokenRepository requires an async dbProvider function');
    }
    this.dbProvider = dbProvider;
  }

  async _col() {
    const db = await this.dbProvider();
    return db.collection(AUTH_COLLECTIONS.REFRESH_TOKENS);
  }

  async saveToken(tokenDoc) {
    const col = await this._col();
    try {
      await col.insertOne(tokenDoc);
      return { ...tokenDoc };
    } catch {
      throw new AppError('Failed to persist refresh token', 503, 'DATABASE_ERROR');
    }
  }

  async findByTokenHash(tokenHash) {
    const col = await this._col();
    return col.findOne({ tokenHash });
  }

  async rotateToken({ oldTokenHash, newTokenDoc, rotatedAt = new Date() }) {
    const col = await this._col();
    const updateRes = await col.updateOne(
      { tokenHash: oldTokenHash, revokedAt: null },
      {
        $set: {
          revokedAt: rotatedAt,
          revokedReason: 'rotated',
          replacedByTokenId: newTokenDoc.tokenId
        }
      }
    );

    if (updateRes.modifiedCount !== 1) {
      return { rotated: false };
    }

    await this.saveToken(newTokenDoc);
    return { rotated: true };
  }

  async revokeByTokenHash(tokenHash, reason = 'logout', revokedAt = new Date()) {
    const col = await this._col();
    const updateRes = await col.updateOne(
      { tokenHash, revokedAt: null },
      { $set: { revokedAt, revokedReason: reason } }
    );
    return { revoked: updateRes.modifiedCount === 1 };
  }

  async revokeFamily(tokenFamilyId, reason = 'reuse_detected', revokedAt = new Date()) {
    const col = await this._col();
    const updateRes = await col.updateMany(
      { tokenFamilyId, revokedAt: null },
      { $set: { revokedAt, revokedReason: reason } }
    );
    return { modifiedCount: updateRes.modifiedCount };
  }
}
