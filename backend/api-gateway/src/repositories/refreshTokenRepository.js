import { AUTH_COLLECTIONS } from '../db/authSchemas.js';
import { AppError } from '../utils/AppError.js';

export class InMemoryRefreshTokenRepository {
  constructor() {
    this.byHash = new Map();
    this.compromisedFamilies = new Set();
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
    if (
      !existing ||
      existing.revokedAt !== null ||
      new Date(existing.expiresAt) <= rotatedAt ||
      this.compromisedFamilies.has(existing.tokenFamilyId)
    ) {
      if (existing?.tokenFamilyId) {
        await this.revokeFamily(existing.tokenFamilyId, 'reuse_detected', rotatedAt);
      }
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
    this.compromisedFamilies.add(tokenFamilyId);
    let count = 0;
    for (const [hash, doc] of this.byHash.entries()) {
      if (doc.tokenFamilyId === tokenFamilyId) {
        if (doc.revokedAt === null || reason === 'reuse_detected' || reason === 'logout') {
          this.byHash.set(hash, {
            ...doc,
            revokedAt: doc.revokedAt || revokedAt,
            revokedReason:
              reason === 'reuse_detected' || reason === 'logout'
                ? reason
                : doc.revokedReason || reason
          });
          count += 1;
        }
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

    // Pre-fence: reject immediately if the family was already marked compromised or logged out
    const priorCompromise = await col.countDocuments({
      tokenFamilyId: newTokenDoc.tokenFamilyId,
      revokedReason: { $in: ['reuse_detected', 'invalid_user', 'logout'] }
    });
    if (priorCompromise > 0) {
      await this.revokeFamily(newTokenDoc.tokenFamilyId, 'reuse_detected', rotatedAt);
      return { rotated: false };
    }

    const updateRes = await col.updateOne(
      {
        tokenHash: oldTokenHash,
        revokedAt: null,
        expiresAt: { $gt: rotatedAt }
      },
      {
        $set: {
          revokedAt: rotatedAt,
          revokedReason: 'rotated',
          replacedByTokenId: newTokenDoc.tokenId
        }
      }
    );

    if (updateRes.modifiedCount !== 1) {
      await this.revokeFamily(newTokenDoc.tokenFamilyId, 'reuse_detected', rotatedAt);
      return { rotated: false };
    }

    await this.saveToken(newTokenDoc);

    // Post-insert fence: closes race window if concurrent loser or logout ran revokeFamily before insert completed
    const postCompromise = await col.countDocuments({
      tokenFamilyId: newTokenDoc.tokenFamilyId,
      revokedReason: { $in: ['reuse_detected', 'invalid_user', 'logout'] }
    });
    if (postCompromise > 0) {
      await col.updateMany(
        { tokenFamilyId: newTokenDoc.tokenFamilyId, revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'reuse_detected' } }
      );
      return { rotated: false };
    }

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
    // Mark ALL docs in family when compromised or logged out so concurrent post-insert fences catch it
    const filter =
      reason === 'reuse_detected' || reason === 'logout'
        ? { tokenFamilyId }
        : { tokenFamilyId, revokedAt: null };
    const updateRes = await col.updateMany(filter, {
      $set: { revokedAt, revokedReason: reason }
    });
    return { modifiedCount: updateRes.modifiedCount };
  }
}
