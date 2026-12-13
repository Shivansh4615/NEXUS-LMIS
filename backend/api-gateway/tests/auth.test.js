import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { DEFAULT_PUBLIC_ROLE, ROLES } from '../src/constants/rbac.js';
import { InMemoryRefreshTokenRepository } from '../src/repositories/refreshTokenRepository.js';
import { InMemoryUserRepository } from '../src/repositories/userRepository.js';
import { GoogleAuthService } from '../src/services/googleAuthService.js';
import { TokenService } from '../src/services/tokenService.js';

const TEST_JWT_CONFIG = {
  secret: 'unit_test_jwt_signing_secret_at_least_32_chars',
  accessExpiresIn: '15m',
  refreshExpiresInDays: 7,
  issuer: 'nexus-lmis-api',
  audience: 'nexus-lmis-clients'
};

const TEST_GOOGLE_CLIENT_ID = 'test-client-123.apps.googleusercontent.com';

function buildTestGateway({
  initialUsers = [],
  googleVerifier = null,
  googleClientId = TEST_GOOGLE_CLIENT_ID,
  rateLimitOptions = { windowMs: 60000, max: 500 },
  enableRbacProbeRoutes = true,
  jwtConfig = TEST_JWT_CONFIG
} = {}) {
  const userRepository = new InMemoryUserRepository(initialUsers);
  const refreshTokenRepository = new InMemoryRefreshTokenRepository();
  const tokenService = new TokenService(jwtConfig, 'test');

  const googleAuthService = new GoogleAuthService({
    clientId: googleClientId,
    clientProvider: () => ({
      verifyIdToken:
        googleVerifier ||
        (async () => {
          throw new Error('Unexpected verifyIdToken invocation');
        })
    })
  });

  const app = createApp({
    auth: {
      userRepository,
      refreshTokenRepository,
      tokenService,
      googleAuthService,
      saltRounds: 4, // fast test cost while keeping bcrypt hashing active
      rateLimitOptions,
      cookieConfig: {
        name: 'nexus_refresh_token',
        sameSite: 'strict',
        secure: false,
        httpOnly: true,
        path: '/api/auth'
      },
      enableRbacProbeRoutes
    }
  });

  return { app, userRepository, refreshTokenRepository, tokenService };
}

describe('Day 6 API Gateway Authentication, JWT, Refresh Rotation, RBAC & Google OAuth', () => {
  describe('Registration & Password-Based Login', () => {
    it('registers user with normalized email, bcrypt hash, default role, HttpOnly cookie, and no leaked hash', async () => {
      const { app, userRepository } = buildTestGateway();

      const res = await request(app).post('/api/auth/register').send({
        name: '  Priya Sharma  ',
        email: '  Priya.Sharma@Example.IN ',
        password: 'StrongPassword#2026'
      });

      assert.equal(res.status, 201);
      assert.ok(res.body.accessToken);
      assert.ok(res.body.refreshToken);
      assert.equal(res.body.tokenType, 'Bearer');
      assert.equal(res.body.user.email, 'priya.sharma@example.in');
      assert.equal(res.body.user.role, DEFAULT_PUBLIC_ROLE);
      assert.equal(res.body.user.passwordHash, undefined);
      assert.ok(res.headers['set-cookie']?.some((c) => c.includes('nexus_refresh_token=') && c.includes('HttpOnly')));

      const persisted = await userRepository.findByEmail('priya.sharma@example.in');
      assert.ok(persisted.passwordHash.startsWith('$2'));
      assert.notEqual(persisted.passwordHash, 'StrongPassword#2026');
    });

    it('rejects duplicate registration, weak/invalid input, and role self-assignment', async () => {
      const { app } = buildTestGateway();

      await request(app).post('/api/auth/register').send({
        name: 'Arjun Singh',
        email: 'arjun@example.in',
        password: 'StrongPassword#2026'
      });

      const dupRes = await request(app).post('/api/auth/register').send({
        name: 'Arjun Duplicate',
        email: 'ARJUN@example.in',
        password: 'StrongPassword#2026'
      });
      assert.equal(dupRes.status, 409);
      assert.equal(dupRes.body.error.code, 'EMAIL_ALREADY_EXISTS');

      const invalidRes = await request(app).post('/api/auth/register').send({
        name: 'A',
        email: 'not-an-email',
        password: 'weak'
      });
      assert.equal(invalidRes.status, 400);
      assert.equal(invalidRes.body.error.code, 'VALIDATION_ERROR');

      const adminAttempt = await request(app).post('/api/auth/register').send({
        name: 'Attacker',
        email: 'attacker@example.in',
        password: 'StrongPassword#2026',
        role: ROLES.ADMIN
      });
      assert.equal(adminAttempt.status, 403);
      assert.equal(adminAttempt.body.error.code, 'FORBIDDEN_ROLE_ASSIGNMENT');
    });

    it('logs in valid credentials and returns identical generic error for wrong password or unknown email', async () => {
      const { app } = buildTestGateway();

      await request(app).post('/api/auth/register').send({
        name: 'Neha Verma',
        email: 'neha@example.in',
        password: 'ValidPass#2026'
      });

      const okRes = await request(app).post('/api/auth/login').send({
        email: 'NEHA@EXAMPLE.IN',
        password: 'ValidPass#2026'
      });
      assert.equal(okRes.status, 200);
      assert.ok(okRes.body.accessToken);
      assert.equal(okRes.body.user.email, 'neha@example.in');

      const badPassRes = await request(app).post('/api/auth/login').send({
        email: 'neha@example.in',
        password: 'WrongPassword#999'
      });
      const unknownEmailRes = await request(app).post('/api/auth/login').send({
        email: 'nonexistent@example.in',
        password: 'WrongPassword#999'
      });

      assert.equal(badPassRes.status, 401);
      assert.equal(unknownEmailRes.status, 401);
      assert.equal(badPassRes.body.error.code, 'INVALID_CREDENTIALS');
      assert.equal(unknownEmailRes.body.error.code, 'INVALID_CREDENTIALS');
      assert.equal(badPassRes.body.error.message, unknownEmailRes.body.error.message);
    });
  });

  describe('JWT Access Token Verification', () => {
    it('issues PII-free HS256 JWTs and rejects missing, invalid, expired, and wrong issuer/audience tokens', async () => {
      const { app } = buildTestGateway();

      const regRes = await request(app).post('/api/auth/register').send({
        name: 'Rohan Mehta',
        email: 'rohan@example.in',
        password: 'StrongPassword#2026'
      });

      const decoded = jwt.decode(regRes.body.accessToken);
      assert.equal(decoded.sub, regRes.body.user.userId);
      assert.equal(decoded.email, undefined);
      assert.equal(decoded.name, undefined);

      const meOk = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${regRes.body.accessToken}`);
      assert.equal(meOk.status, 200);
      assert.equal(meOk.body.user.email, 'rohan@example.in');

      const noToken = await request(app).get('/api/auth/me');
      assert.equal(noToken.status, 401);

      const badSig = jwt.sign({ sub: decoded.sub, role: 'analyst', tokenType: 'access' }, 'wrong-signing-secret', {
        issuer: TEST_JWT_CONFIG.issuer,
        audience: TEST_JWT_CONFIG.audience
      });
      assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${badSig}`)).status, 401);

      const expired = jwt.sign(
        { sub: decoded.sub, role: 'analyst', tokenType: 'access', exp: Math.floor(Date.now() / 1000) - 60 },
        TEST_JWT_CONFIG.secret,
        { issuer: TEST_JWT_CONFIG.issuer, audience: TEST_JWT_CONFIG.audience }
      );
      const expRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
      assert.equal(expRes.status, 401);
      assert.equal(expRes.body.error.code, 'TOKEN_EXPIRED');

      const wrongAud = jwt.sign(
        { sub: decoded.sub, role: 'analyst', tokenType: 'access' },
        TEST_JWT_CONFIG.secret,
        { issuer: TEST_JWT_CONFIG.issuer, audience: 'other-audience', expiresIn: '5m' }
      );
      assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${wrongAud}`)).status, 401);

      const wrongIss = jwt.sign(
        { sub: decoded.sub, role: 'analyst', tokenType: 'access' },
        TEST_JWT_CONFIG.secret,
        { issuer: 'other-issuer', audience: TEST_JWT_CONFIG.audience, expiresIn: '5m' }
      );
      assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${wrongIss}`)).status, 401);
    });
  });

  describe('Refresh Token Hashing, Rotation, Reuse Detection & Logout Revocation', () => {
    it('stores only SHA-256 hashes, rotates refresh tokens, revokes family on reuse, and revokes on logout', async () => {
      const { app, refreshTokenRepository } = buildTestGateway();

      const loginRes = await request(app).post('/api/auth/register').send({
        name: 'Simran Kaur',
        email: 'simran@example.in',
        password: 'StrongPassword#2026'
      });

      const refresh1 = loginRes.body.refreshToken;
      const hash1 = crypto.createHash('sha256').update(refresh1).digest('hex');

      // Raw refresh token must NOT exist as key; hash must exist
      assert.equal(await refreshTokenRepository.findByTokenHash(refresh1), null);
      assert.ok(await refreshTokenRepository.findByTokenHash(hash1));

      // Rotate refresh1 -> refresh2
      const rotRes = await request(app).post('/api/auth/refresh').send({ refreshToken: refresh1 });
      assert.equal(rotRes.status, 200);
      const refresh2 = rotRes.body.refreshToken;
      assert.notEqual(refresh2, refresh1);

      // Replay old refresh1 -> MUST detect reuse and revoke entire token family (including refresh2)
      const reuseRes = await request(app).post('/api/auth/refresh').send({ refreshToken: refresh1 });
      assert.equal(reuseRes.status, 401);
      assert.equal(reuseRes.body.error.code, 'REFRESH_TOKEN_REUSED');

      const familyDeadRes = await request(app).post('/api/auth/refresh').send({ refreshToken: refresh2 });
      assert.equal(familyDeadRes.status, 401);

      // Fresh login -> logout -> token revoked
      const login2 = await request(app).post('/api/auth/login').send({
        email: 'simran@example.in',
        password: 'StrongPassword#2026'
      });
      const cookieHeader = login2.headers['set-cookie'][0];

      const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader);
      assert.equal(logoutRes.status, 200);
      assert.equal(logoutRes.body.revoked, true);

      const postLogoutRefresh = await request(app)
        .post('/api/auth/refresh')
        .send({ refreshToken: login2.body.refreshToken });
      assert.equal(postLogoutRefresh.status, 401);
    });

    it('rejects expired refresh tokens', async () => {
      const passwordHash = await bcrypt.hash('ValidPass#2026', 4);
      const userId = crypto.randomUUID();
      const { app, refreshTokenRepository, tokenService } = buildTestGateway({
        initialUsers: [
          {
            userId,
            email: 'expired-ref@example.in',
            name: 'Expired Ref',
            passwordHash,
            role: ROLES.ANALYST,
            authProviders: ['local'],
            googleSub: null,
            emailVerified: true,
            isActive: true,
            lastLoginAt: null,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ]
      });

      const expiredRaw = tokenService.generateRefreshToken();
      await refreshTokenRepository.saveToken({
        tokenId: crypto.randomUUID(),
        tokenFamilyId: crypto.randomUUID(),
        userId,
        tokenHash: tokenService.hashRefreshToken(expiredRaw),
        expiresAt: new Date(Date.now() - 1000),
        createdAt: new Date(Date.now() - 10000),
        revokedAt: null,
        revokedReason: null,
        replacedByTokenId: null
      });

      const res = await request(app).post('/api/auth/refresh').send({ refreshToken: expiredRaw });
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'REFRESH_TOKEN_EXPIRED');
    });
  });

  describe('Role-Based Access Control (RBAC)', () => {
    it('enforces permissions for admin, planner, analyst, training_provider and disables probes in production', async () => {
      const passwordHash = await bcrypt.hash('RbacTest#2026', 4);
      const now = new Date();
      const seededUsers = [ROLES.ADMIN, ROLES.PLANNER, ROLES.ANALYST, ROLES.TRAINING_PROVIDER].map(
        (role) => ({
          userId: `user-${role}`,
          email: `${role}@nexus.gov.in`,
          name: `Test ${role}`,
          passwordHash,
          role,
          authProviders: ['local'],
          googleSub: null,
          emailVerified: true,
          isActive: true,
          lastLoginAt: now,
          createdAt: now,
          updatedAt: now
        })
      );

      const { app } = buildTestGateway({ initialUsers: seededUsers });

      const tokens = {};
      for (const role of Object.values(ROLES)) {
        const res = await request(app).post('/api/auth/login').send({
          email: `${role}@nexus.gov.in`,
          password: 'RbacTest#2026'
        });
        tokens[role] = res.body.accessToken;
      }

      // Unauthenticated -> 401
      assert.equal((await request(app).get('/api/auth/rbac/admin')).status, 401);

      // Admin -> 200 on all RBAC routes
      for (const scope of ['admin', 'planner', 'analyst', 'training-provider']) {
        const res = await request(app)
          .get(`/api/auth/rbac/${scope}`)
          .set('Authorization', `Bearer ${tokens.admin}`);
        assert.equal(res.status, 200);
      }

      // Planner -> 200 planner/analyst, 403 admin & training-provider
      assert.equal(
        (await request(app).get('/api/auth/rbac/planner').set('Authorization', `Bearer ${tokens.planner}`)).status,
        200
      );
      assert.equal(
        (await request(app).get('/api/auth/rbac/analyst').set('Authorization', `Bearer ${tokens.planner}`)).status,
        200
      );
      assert.equal(
        (await request(app).get('/api/auth/rbac/admin').set('Authorization', `Bearer ${tokens.planner}`)).status,
        403
      );
      assert.equal(
        (await request(app).get('/api/auth/rbac/training-provider').set('Authorization', `Bearer ${tokens.planner}`)).status,
        403
      );

      // Analyst -> 200 analyst, 403 planner/admin/training-provider
      assert.equal(
        (await request(app).get('/api/auth/rbac/analyst').set('Authorization', `Bearer ${tokens.analyst}`)).status,
        200
      );
      assert.equal(
        (await request(app).get('/api/auth/rbac/planner').set('Authorization', `Bearer ${tokens.analyst}`)).status,
        403
      );

      // Training Provider -> 200 training-provider, 403 admin/planner/analyst
      assert.equal(
        (
          await request(app)
            .get('/api/auth/rbac/training-provider')
            .set('Authorization', `Bearer ${tokens.training_provider}`)
        ).status,
        200
      );
      assert.equal(
        (
          await request(app)
            .get('/api/auth/rbac/analyst')
            .set('Authorization', `Bearer ${tokens.training_provider}`)
        ).status,
        403
      );

      // Probe routes hidden when disabled (production behavior)
      const { app: prodApp } = buildTestGateway({
        initialUsers: seededUsers,
        enableRbacProbeRoutes: false
      });
      assert.equal(
        (await request(prodApp).get('/api/auth/rbac/admin').set('Authorization', `Bearer ${tokens.admin}`)).status,
        404
      );
    });
  });

  describe('Google OAuth 2.0 Backend Verification & Account Linking (Mocked OAuth2Client)', () => {
    it('creates new Google user with default role, links verified local email safely, and issues NEXUS JWTs', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const localPasswordHash = await bcrypt.hash('LocalPass#2026', 4);
      const existingPlanner = {
        userId: 'planner-local-1',
        email: 'planner.local@msde.gov.in',
        name: 'Existing Planner',
        passwordHash: localPasswordHash,
        role: ROLES.PLANNER,
        authProviders: ['local'],
        googleSub: null,
        emailVerified: false,
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const verifierMap = {
        'valid-new-google-token-12345': {
          sub: 'google-sub-001',
          email: 'NewUser@GoogleMail.com',
          email_verified: true,
          name: 'Kavita Rao',
          aud: TEST_GOOGLE_CLIENT_ID,
          iss: 'https://accounts.google.com',
          exp: nowSec + 3600
        },
        'valid-linking-token-12345': {
          sub: 'google-sub-002',
          email: 'planner.local@msde.gov.in',
          email_verified: true,
          name: 'Google Altered Name',
          aud: TEST_GOOGLE_CLIENT_ID,
          iss: 'accounts.google.com',
          exp: nowSec + 3600
        }
      };

      const { app, userRepository } = buildTestGateway({
        initialUsers: [existingPlanner],
        googleVerifier: async ({ idToken }) => {
          const claims = verifierMap[idToken];
          if (!claims) throw new Error('Invalid token signature');
          return { getPayload: () => claims };
        }
      });

      // 1. New Google user creation
      const newRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'valid-new-google-token-12345' });
      assert.equal(newRes.status, 200);
      assert.equal(newRes.body.user.email, 'newuser@googlemail.com');
      assert.equal(newRes.body.user.role, DEFAULT_PUBLIC_ROLE);
      assert.deepEqual(newRes.body.user.authProviders, ['google']);
      assert.ok(newRes.body.accessToken);
      assert.ok(newRes.body.refreshToken);

      // 2. Existing Google user re-login without duplicates
      const againRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'valid-new-google-token-12345' });
      assert.equal(againRes.status, 200);
      assert.equal(againRes.body.user.userId, newRes.body.user.userId);

      // 3. Safe account linking preserves existing passwordHash, name, and planner role
      const linkRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'valid-linking-token-12345' });
      assert.equal(linkRes.status, 200);
      assert.equal(linkRes.body.user.userId, 'planner-local-1');
      assert.equal(linkRes.body.user.role, ROLES.PLANNER);
      assert.equal(linkRes.body.user.name, 'Existing Planner');
      assert.deepEqual(linkRes.body.user.authProviders.sort(), ['google', 'local']);

      const linkedRecord = await userRepository.findByUserId('planner-local-1');
      assert.equal(linkedRecord.passwordHash, localPasswordHash);
      assert.equal(linkedRecord.googleSub, 'google-sub-002');
    });

    it('rejects invalid signature, expired, wrong audience, wrong issuer, unverified email, conflict, and missing client ID', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const tokenClaims = {
        'expired-token-1234567890': {
          sub: 'sub-exp',
          email: 'a@example.com',
          email_verified: true,
          aud: TEST_GOOGLE_CLIENT_ID,
          iss: 'https://accounts.google.com',
          exp: nowSec - 60
        },
        'wrong-aud-token-1234567890': {
          sub: 'sub-aud',
          email: 'a@example.com',
          email_verified: true,
          aud: 'wrong-client.apps.googleusercontent.com',
          iss: 'https://accounts.google.com',
          exp: nowSec + 3600
        },
        'wrong-iss-token-1234567890': {
          sub: 'sub-iss',
          email: 'a@example.com',
          email_verified: true,
          aud: TEST_GOOGLE_CLIENT_ID,
          iss: 'https://evil-issuer.example.com',
          exp: nowSec + 3600
        },
        'unverified-email-token-12345': {
          sub: 'sub-unverified',
          email: 'a@example.com',
          email_verified: false,
          aud: TEST_GOOGLE_CLIENT_ID,
          iss: 'https://accounts.google.com',
          exp: nowSec + 3600
        },
        'hijack-sub-token-123456789': {
          sub: 'different-google-sub-999',
          email: 'victim@example.com',
          email_verified: true,
          aud: TEST_GOOGLE_CLIENT_ID,
          iss: 'https://accounts.google.com',
          exp: nowSec + 3600
        }
      };

      const { app } = buildTestGateway({
        initialUsers: [
          {
            userId: 'victim-1',
            email: 'victim@example.com',
            name: 'Victim',
            passwordHash: null,
            role: ROLES.ANALYST,
            authProviders: ['google'],
            googleSub: 'victim-original-sub-111',
            emailVerified: true,
            isActive: true,
            lastLoginAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ],
        googleVerifier: async ({ idToken }) => {
          if (idToken === 'bad-signature-token-123456') {
            throw new Error('Wrong number of segments in token');
          }
          const claims = tokenClaims[idToken];
          return { getPayload: () => claims };
        }
      });

      assert.equal(
        (await request(app).post('/api/auth/google').send({ idToken: 'bad-signature-token-123456' })).status,
        401
      );

      const expRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'expired-token-1234567890' });
      assert.equal(expRes.status, 401);
      assert.equal(expRes.body.error.code, 'GOOGLE_TOKEN_EXPIRED');

      assert.equal(
        (await request(app).post('/api/auth/google').send({ idToken: 'wrong-aud-token-1234567890' })).status,
        401
      );
      assert.equal(
        (await request(app).post('/api/auth/google').send({ idToken: 'wrong-iss-token-1234567890' })).status,
        401
      );

      const unverifiedRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'unverified-email-token-12345' });
      assert.equal(unverifiedRes.status, 401);
      assert.equal(unverifiedRes.body.error.code, 'GOOGLE_EMAIL_NOT_VERIFIED');

      const conflictRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'hijack-sub-token-123456789' });
      assert.equal(conflictRes.status, 409);
      assert.equal(conflictRes.body.error.code, 'GOOGLE_ACCOUNT_CONFLICT');

      const { app: unconfiguredApp } = buildTestGateway({ googleClientId: null });
      const unconfiguredRes = await request(unconfiguredApp)
        .post('/api/auth/google')
        .send({ idToken: 'any-valid-looking-token-12345' });
      assert.equal(unconfiguredRes.status, 503);
      assert.equal(unconfiguredRes.body.error.code, 'GOOGLE_OAUTH_NOT_CONFIGURED');
    });
  });

  describe('Auth Rate Limiting', () => {
    it('returns HTTP 429 when excessive login attempts exceed configured limit', async () => {
      const { app } = buildTestGateway({
        rateLimitOptions: { windowMs: 60000, max: 2 }
      });

      const r1 = await request(app).post('/api/auth/login').send({
        email: 'a@example.com',
        password: 'wrong'
      });
      const r2 = await request(app).post('/api/auth/login').send({
        email: 'a@example.com',
        password: 'wrong'
      });
      const r3 = await request(app).post('/api/auth/login').send({
        email: 'a@example.com',
        password: 'wrong'
      });

      assert.equal(r1.status, 401);
      assert.equal(r2.status, 401);
      assert.equal(r3.status, 429);
      assert.equal(r3.body.error.code, 'RATE_LIMIT_EXCEEDED');
    });
  });
});
