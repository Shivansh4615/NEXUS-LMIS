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

function extractRefreshCookie(res) {
  const cookies = res.headers['set-cookie'] || [];
  const target = cookies.find((c) => c.startsWith('nexus_refresh_token='));
  if (!target) return null;
  const pair = target.split(';')[0];
  const rawToken = pair.slice('nexus_refresh_token='.length);
  return { cookieHeader: pair, rawToken, fullHeader: target };
}

function buildTestGateway({
  initialUsers = [],
  userRepository: customUserRepo = null,
  refreshTokenRepository: customRefreshRepo = null,
  googleVerifier = null,
  googleClientId = TEST_GOOGLE_CLIENT_ID,
  rateLimitOptions = { windowMs: 60000, max: 500 },
  enableRbacProbeRoutes = true,
  jwtConfig = TEST_JWT_CONFIG
} = {}) {
  const userRepository = customUserRepo || new InMemoryUserRepository(initialUsers);
  const refreshTokenRepository = customRefreshRepo || new InMemoryRefreshTokenRepository();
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
      saltRounds: 4,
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
    it('registers user with normalized email, bcrypt hash, default role, HttpOnly cookie, and zero raw refreshToken JSON leakage', async () => {
      const { app, userRepository } = buildTestGateway();

      const res = await request(app).post('/api/auth/register').send({
        name: '  Priya Sharma  ',
        email: '  Priya.Sharma@Example.IN ',
        password: 'StrongPassword#2026'
      });

      assert.equal(res.status, 201);
      assert.ok(res.body.accessToken);
      assert.equal(res.body.refreshToken, undefined);
      assert.equal(res.body.tokenType, 'Bearer');
      assert.equal(res.body.user.email, 'priya.sharma@example.in');
      assert.equal(res.body.user.role, DEFAULT_PUBLIC_ROLE);
      assert.equal(res.body.user.passwordHash, undefined);

      const cookieInfo = extractRefreshCookie(res);
      assert.ok(cookieInfo);
      assert.ok(cookieInfo.fullHeader.includes('HttpOnly'));
      assert.ok(cookieInfo.fullHeader.includes('SameSite=Strict'));
      assert.ok(cookieInfo.fullHeader.includes('Path=/api/auth'));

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

    it('logs in valid credentials without returning raw refreshToken in JSON and returns generic errors on invalid login', async () => {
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
      assert.equal(okRes.body.refreshToken, undefined);
      assert.ok(extractRefreshCookie(okRes));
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

  describe('Refresh Token Hashing, Concurrency, Rotation, Reuse Detection, CSRF & Expiration', () => {
    it('stores only SHA-256 hashes, rotates via HttpOnly cookie, revokes family on reuse, and enforces CSRF Origin', async () => {
      const { app, refreshTokenRepository } = buildTestGateway();

      const regRes = await request(app).post('/api/auth/register').send({
        name: 'Simran Kaur',
        email: 'simran@example.in',
        password: 'StrongPassword#2026'
      });

      const cookie1 = extractRefreshCookie(regRes);
      const hash1 = crypto.createHash('sha256').update(cookie1.rawToken).digest('hex');

      assert.equal(await refreshTokenRepository.findByTokenHash(cookie1.rawToken), null);
      assert.ok(await refreshTokenRepository.findByTokenHash(hash1));

      // Cross-site forged Origin carrying cookie MUST fail with 403 CSRF_ORIGIN_MISMATCH
      const csrfRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', cookie1.cookieHeader)
        .set('Origin', 'https://attacker.example.com');
      assert.equal(csrfRes.status, 403);
      assert.equal(csrfRes.body.error.code, 'CSRF_ORIGIN_MISMATCH');

      // Rotate cookie1 -> cookie2 (with allowed origin)
      const rotRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', cookie1.cookieHeader)
        .set('Origin', 'http://localhost:3000');
      assert.equal(rotRes.status, 200);
      assert.equal(rotRes.body.refreshToken, undefined);

      const cookie2 = extractRefreshCookie(rotRes);
      assert.ok(cookie2);
      assert.notEqual(cookie2.rawToken, cookie1.rawToken);

      // Replay old cookie1 -> MUST detect reuse and revoke entire token family (including cookie2)
      const reuseRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', cookie1.cookieHeader);
      assert.equal(reuseRes.status, 401);
      assert.equal(reuseRes.body.error.code, 'REFRESH_TOKEN_REUSED');

      const familyDeadRes = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', cookie2.cookieHeader);
      assert.equal(familyDeadRes.status, 401);

      // Fresh login -> logout -> token revoked
      const login2 = await request(app).post('/api/auth/login').send({
        email: 'simran@example.in',
        password: 'StrongPassword#2026'
      });
      const loginCookie = extractRefreshCookie(login2);

      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', loginCookie.cookieHeader);
      assert.equal(logoutRes.status, 200);
      assert.equal(logoutRes.body.revoked, true);

      const postLogoutRefresh = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', loginCookie.cookieHeader);
      assert.equal(postLogoutRefresh.status, 401);
    });

    it('enforces single-winner atomic rotation under two simultaneous refresh requests and revokes family cleanly', async () => {
      // Introduce an explicit async microtask delay in findByTokenHash so both concurrent requests overlap
      const baseRepo = new InMemoryRefreshTokenRepository();
      const asyncOverlappingRepo = {
        saveToken: (doc) => baseRepo.saveToken(doc),
        findByTokenHash: async (hash) => {
          await new Promise((r) => setTimeout(r, 15));
          return baseRepo.findByTokenHash(hash);
        },
        rotateToken: (args) => baseRepo.rotateToken(args),
        revokeByTokenHash: (hash, reason, at) => baseRepo.revokeByTokenHash(hash, reason, at),
        revokeFamily: (familyId, reason, at) => baseRepo.revokeFamily(familyId, reason, at)
      };

      const { app } = buildTestGateway({ refreshTokenRepository: asyncOverlappingRepo });
      const regRes = await request(app).post('/api/auth/register').send({
        name: 'Concurrency User',
        email: 'concurrent@example.in',
        password: 'StrongPassword#2026'
      });
      const cookie = extractRefreshCookie(regRes);

      const [resA, resB] = await Promise.all([
        request(app).post('/api/auth/refresh').set('Cookie', cookie.cookieHeader),
        request(app).post('/api/auth/refresh').set('Cookie', cookie.cookieHeader)
      ]);

      const statuses = [resA.status, resB.status].sort();
      assert.deepEqual(statuses, [200, 401]);

      const loser = resA.status === 401 ? resA : resB;
      const winner = resA.status === 200 ? resA : resB;
      assert.equal(loser.body.error.code, 'REFRESH_TOKEN_REUSED');

      // Because concurrent reuse occurred, the entire family is compromised — even winner's new cookie is revoked
      const winnerCookie = extractRefreshCookie(winner);
      const followUp = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', winnerCookie.cookieHeader);
      assert.equal(followUp.status, 401);
      assert.equal(followUp.body.error.code, 'REFRESH_TOKEN_REUSED');
    });

    it('rejects expired refresh tokens even before background MongoDB TTL cleanup removes them', async () => {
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

      const res = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `nexus_refresh_token=${expiredRaw}`);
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

      assert.equal((await request(app).get('/api/auth/rbac/admin')).status, 401);

      for (const scope of ['admin', 'planner', 'analyst', 'training-provider']) {
        const res = await request(app)
          .get(`/api/auth/rbac/${scope}`)
          .set('Authorization', `Bearer ${tokens.admin}`);
        assert.equal(res.status, 200);
      }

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

      assert.equal(
        (await request(app).get('/api/auth/rbac/analyst').set('Authorization', `Bearer ${tokens.analyst}`)).status,
        200
      );
      assert.equal(
        (await request(app).get('/api/auth/rbac/planner').set('Authorization', `Bearer ${tokens.analyst}`)).status,
        403
      );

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

  describe('Google OAuth 2.0 Backend Verification & Safe Account Linking (Mocked OAuth2Client)', () => {
    it('creates new Google user safely, links verified existing email preserving password/role, and blocks pre-takeover on unverified email', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const localPasswordHash = await bcrypt.hash('LocalPass#2026', 4);
      const verifiedPlanner = {
        userId: 'planner-verified-1',
        email: 'planner.verified@msde.gov.in',
        name: 'Existing Verified Planner',
        passwordHash: localPasswordHash,
        role: ROLES.PLANNER,
        authProviders: ['local'],
        googleSub: null,
        emailVerified: true,
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      const unverifiedLocalUser = {
        userId: 'unverified-local-2',
        email: 'prehijack@msde.gov.in',
        name: 'Prehijacked Name',
        passwordHash: localPasswordHash,
        role: ROLES.ANALYST,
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
          email: 'planner.verified@msde.gov.in',
          email_verified: true,
          name: 'Google Altered Name',
          aud: TEST_GOOGLE_CLIENT_ID,
          iss: 'accounts.google.com',
          exp: nowSec + 3600
        },
        'prehijack-attempt-token-12345': {
          sub: 'google-sub-003',
          email: 'prehijack@msde.gov.in',
          email_verified: true,
          name: 'Real Victim',
          aud: TEST_GOOGLE_CLIENT_ID,
          iss: 'https://accounts.google.com',
          exp: nowSec + 3600
        }
      };

      const { app, userRepository } = buildTestGateway({
        initialUsers: [verifiedPlanner, unverifiedLocalUser],
        googleVerifier: async ({ idToken }) => {
          const claims = verifierMap[idToken];
          if (!claims) throw new Error('Invalid token signature');
          return { getPayload: () => claims };
        }
      });

      const newRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'valid-new-google-token-12345' });
      assert.equal(newRes.status, 200);
      assert.equal(newRes.body.refreshToken, undefined);
      assert.ok(extractRefreshCookie(newRes));
      assert.equal(newRes.body.user.email, 'newuser@googlemail.com');
      assert.equal(newRes.body.user.role, DEFAULT_PUBLIC_ROLE);
      assert.deepEqual(newRes.body.user.authProviders, ['google']);

      const againRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'valid-new-google-token-12345' });
      assert.equal(againRes.status, 200);
      assert.equal(againRes.body.user.userId, newRes.body.user.userId);

      // Verified local account safely links Google sub preserving passwordHash, name, and role
      const linkRes = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'valid-linking-token-12345' });
      assert.equal(linkRes.status, 200);
      assert.equal(linkRes.body.user.userId, 'planner-verified-1');
      assert.equal(linkRes.body.user.role, ROLES.PLANNER);
      assert.equal(linkRes.body.user.name, 'Existing Verified Planner');
      assert.deepEqual(linkRes.body.user.authProviders.sort(), ['google', 'local']);

      const linkedRecord = await userRepository.findByUserId('planner-verified-1');
      assert.equal(linkedRecord.passwordHash, localPasswordHash);
      assert.equal(linkedRecord.googleSub, 'google-sub-002');

      // Unverified local password account blocks silent linking to prevent pre-account takeover
      const preHijackBlocked = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'prehijack-attempt-token-12345' });
      assert.equal(preHijackBlocked.status, 409);
      assert.equal(preHijackBlocked.body.error.code, 'ACCOUNT_LINKING_REQUIRES_VERIFIED_EMAIL');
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

  describe('Auth Rate Limiting & Proxy Spoof Resistance', () => {
    it('enforces HTTP 429 and cannot be bypassed via forged X-Forwarded-For when trustProxy=false', async () => {
      const { app } = buildTestGateway({
        rateLimitOptions: { windowMs: 60000, max: 2 }
      });

      const r1 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.1')
        .send({ email: 'a@example.com', password: 'wrong' });
      const r2 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.2')
        .send({ email: 'a@example.com', password: 'wrong' });
      const r3 = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '203.0.113.3')
        .send({ email: 'a@example.com', password: 'wrong' });

      assert.equal(r1.status, 401);
      assert.equal(r2.status, 401);
      assert.equal(r3.status, 429);
      assert.equal(r3.body.error.code, 'RATE_LIMIT_EXCEEDED');
    });
  });
});
