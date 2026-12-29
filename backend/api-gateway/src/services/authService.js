import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { DEFAULT_PUBLIC_ROLE, getPermissionsForRole } from '../constants/rbac.js';
import { sanitizeUser } from '../repositories/userRepository.js';
import { AppError } from '../utils/AppError.js';

// Precomputed valid bcrypt hash used strictly for constant-time timing mitigation on unknown/Google-only logins
const DUMMY_BCRYPT_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

export class AuthService {
  constructor({
    userRepository,
    refreshTokenRepository,
    tokenService,
    googleAuthService,
    saltRounds = env.bcryptSaltRounds
  }) {
    this.userRepository = userRepository;
    this.refreshTokenRepository = refreshTokenRepository;
    this.tokenService = tokenService;
    this.googleAuthService = googleAuthService;
    this.saltRounds = saltRounds;
  }

  async _issueTokenPair(user, metadata = {}) {
    const now = new Date();
    const rawRefreshToken = this.tokenService.generateRefreshToken();
    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const tokenId = crypto.randomUUID();
    const tokenFamilyId = crypto.randomUUID();
    const expiresAt = this.tokenService.getRefreshExpiryDate(now);

    await this.refreshTokenRepository.saveToken({
      tokenId,
      tokenFamilyId,
      userId: user.userId,
      tokenHash,
      expiresAt,
      createdAt: now,
      revokedAt: null,
      revokedReason: null,
      replacedByTokenId: null,
      userAgent: metadata.userAgent || null,
      ipAddress: metadata.ipAddress || null
    });

    const accessToken = this.tokenService.signAccessToken(user);
    return {
      accessToken,
      refreshToken: rawRefreshToken,
      tokenType: 'Bearer',
      expiresIn: this.tokenService.jwtConfig.accessExpiresIn,
      refreshExpiresAt: expiresAt.toISOString(),
      permissions: getPermissionsForRole(user.role),
      user: sanitizeUser(user)
    };
  }

  async register({ name, email, password, role, metadata = {} }) {
    if (role !== undefined) {
      throw new AppError(
        'Public registration cannot assign or override user roles',
        403,
        'FORBIDDEN_ROLE_ASSIGNMENT'
      );
    }

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const existing = await this.userRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new AppError('An account with this email already exists', 409, 'EMAIL_ALREADY_EXISTS');
    }

    const now = new Date();
    const passwordHash = await bcrypt.hash(password, this.saltRounds);

    const created = await this.userRepository.createUser({
      userId: crypto.randomUUID(),
      email: normalizedEmail,
      name: name.trim(),
      passwordHash,
      role: DEFAULT_PUBLIC_ROLE,
      authProviders: ['local'],
      googleSub: null,
      emailVerified: false,
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now
    });

    return this._issueTokenPair(created, metadata);
  }

  async login({ email, password, metadata = {} }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user || !user.passwordHash) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches || !user.isActive) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const updated = await this.userRepository.recordLoginTimestamp(user.userId, new Date());
    return this._issueTokenPair(updated || user, metadata);
  }

  async authenticateWithGoogle({ idToken, metadata = {} }) {
    const verifiedGoogle = await this.googleAuthService.verifyIdToken(idToken);
    const now = new Date();

    let user = await this.userRepository.findByGoogleSub(verifiedGoogle.googleSub);

    if (user) {
      if (!user.isActive) {
        throw new AppError('Account is disabled', 403, 'ACCOUNT_DISABLED');
      }
      user = (await this.userRepository.recordLoginTimestamp(user.userId, now)) || user;
      return this._issueTokenPair(user, metadata);
    }

    const existingByEmail = await this.userRepository.findByEmail(verifiedGoogle.email);
    if (existingByEmail) {
      if (!existingByEmail.isActive) {
        throw new AppError('Account is disabled', 403, 'ACCOUNT_DISABLED');
      }

      // Prevent pre-account takeover: refuse silent linking onto unverified local password accounts
      if (existingByEmail.passwordHash && !existingByEmail.emailVerified) {
        throw new AppError(
          'Existing local account email must be verified before linking Google sign-in',
          409,
          'ACCOUNT_LINKING_REQUIRES_VERIFIED_EMAIL'
        );
      }

      // Link Google sub safely while preserving existing passwordHash, name, and role
      user = await this.userRepository.linkGoogleAccount({
        userId: existingByEmail.userId,
        googleSub: verifiedGoogle.googleSub,
        emailVerified: true,
        loginAt: now
      });

      return this._issueTokenPair(user, metadata);
    }

    try {
      const created = await this.userRepository.createUser({
        userId: crypto.randomUUID(),
        email: verifiedGoogle.email,
        name: verifiedGoogle.name,
        passwordHash: null,
        role: DEFAULT_PUBLIC_ROLE,
        authProviders: ['google'],
        googleSub: verifiedGoogle.googleSub,
        emailVerified: true,
        isActive: true,
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now
      });

      return this._issueTokenPair(created, metadata);
    } catch (error) {
      // Handle concurrent duplicate Google account creation cleanly if identical googleSub won the race
      if (error?.statusCode === 409) {
        const racedUser = await this.userRepository.findByGoogleSub(verifiedGoogle.googleSub);
        if (racedUser && racedUser.email === verifiedGoogle.email && racedUser.isActive) {
          return this._issueTokenPair(racedUser, metadata);
        }
      }
      throw error;
    }
  }

  async refresh({ rawRefreshToken, metadata = {} }) {
    if (!rawRefreshToken) {
      throw new AppError('Refresh token is required', 401, 'MISSING_REFRESH_TOKEN');
    }

    const oldTokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const stored = await this.refreshTokenRepository.findByTokenHash(oldTokenHash);

    if (!stored) {
      throw new AppError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    if (stored.revokedAt !== null) {
      // Reuse of a rotated/revoked refresh token compromises the entire session family
      await this.refreshTokenRepository.revokeFamily(stored.tokenFamilyId, 'reuse_detected');
      throw new AppError(
        'Refresh token reuse detected; session family revoked',
        401,
        'REFRESH_TOKEN_REUSED'
      );
    }

    if (new Date(stored.expiresAt) <= new Date()) {
      await this.refreshTokenRepository.revokeByTokenHash(oldTokenHash, 'expired');
      throw new AppError('Refresh token has expired', 401, 'REFRESH_TOKEN_EXPIRED');
    }

    const user = await this.userRepository.findByUserId(stored.userId);
    if (!user || !user.isActive) {
      await this.refreshTokenRepository.revokeFamily(stored.tokenFamilyId, 'invalid_user');
      throw new AppError('Account is invalid or inactive', 401, 'INVALID_REFRESH_TOKEN');
    }

    const now = new Date();
    const nextRawRefreshToken = this.tokenService.generateRefreshToken();
    const nextTokenHash = this.tokenService.hashRefreshToken(nextRawRefreshToken);
    const nextTokenId = crypto.randomUUID();
    const expiresAt = this.tokenService.getRefreshExpiryDate(now);

    const rotationResult = await this.refreshTokenRepository.rotateToken({
      oldTokenHash,
      rotatedAt: now,
      newTokenDoc: {
        tokenId: nextTokenId,
        tokenFamilyId: stored.tokenFamilyId,
        userId: user.userId,
        tokenHash: nextTokenHash,
        expiresAt,
        createdAt: now,
        revokedAt: null,
        revokedReason: null,
        replacedByTokenId: null,
        userAgent: metadata.userAgent || null,
        ipAddress: metadata.ipAddress || null
      }
    });

    if (!rotationResult.rotated) {
      await this.refreshTokenRepository.revokeFamily(stored.tokenFamilyId, 'reuse_detected');
      throw new AppError(
        'Refresh token reuse detected; session family revoked',
        401,
        'REFRESH_TOKEN_REUSED'
      );
    }

    const accessToken = this.tokenService.signAccessToken(user);
    return {
      accessToken,
      refreshToken: nextRawRefreshToken,
      tokenType: 'Bearer',
      expiresIn: this.tokenService.jwtConfig.accessExpiresIn,
      refreshExpiresAt: expiresAt.toISOString(),
      permissions: getPermissionsForRole(user.role),
      user: sanitizeUser(user)
    };
  }

  async logout({ rawRefreshToken }) {
    if (!rawRefreshToken) {
      return { revoked: false };
    }
    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const stored = await this.refreshTokenRepository.findByTokenHash(tokenHash);
    if (!stored) {
      return { revoked: false };
    }
    // Revoke the entire token family so delayed concurrent refresh responses
    // carrying rotated child cookies cannot resurrect the logged-out session.
    const outcome = await this.refreshTokenRepository.revokeFamily(stored.tokenFamilyId, 'logout');
    return { revoked: outcome.modifiedCount > 0 };
  }

  async getProfile(userId) {
    const user = await this.userRepository.findByUserId(userId);
    if (!user || !user.isActive) {
      throw new AppError('User session is no longer valid', 401, 'AUTHENTICATION_REQUIRED');
    }
    return {
      user: sanitizeUser(user),
      permissions: getPermissionsForRole(user.role)
    };
  }
}
