import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EnvValidationError, isPlaceholderSecret, parseEnv } from '../src/config/env.js';

describe('API Gateway Environment Configuration & Validation', () => {
  it('provides non-sensitive development defaults without hardcoding secrets', () => {
    const parsed = parseEnv({});
    assert.equal(parsed.nodeEnv, 'development');
    assert.equal(parsed.port, 5000);
    assert.equal(parsed.jwt.configured, false);
    assert.equal(parsed.jwt.secret, null);
    assert.equal(parsed.jwt.accessExpiresIn, '15m');
    assert.equal(parsed.jwt.refreshExpiresInDays, 7);
    assert.equal(parsed.jwt.issuer, 'nexus-lmis-api');
    assert.equal(parsed.jwt.audience, 'nexus-lmis-clients');
    assert.equal(parsed.authCookie.name, 'nexus_refresh_token');
    assert.equal(parsed.authCookie.sameSite, 'strict');
    assert.equal(parsed.authCookie.secure, false);
    assert.equal(parsed.google.configured, false);
    assert.equal(parsed.google.clientId, null);
    assert.equal(parsed.google.clientSecret, null);
    assert.equal(parsed.mongodbUri, null);
    assert.equal(parsed.redisUrl, null);
    assert.deepEqual(parsed.kafka.brokers, ['localhost:9092']);
  });

  it('fails clearly when required production variables are missing without leaking secrets', () => {
    assert.throws(
      () => parseEnv({ NODE_ENV: 'production' }),
      (err) =>
        err instanceof EnvValidationError &&
        err.code === 'ENV_VALIDATION_ERROR' &&
        Boolean(err.fieldErrors.JWT_SECRET) &&
        Boolean(err.fieldErrors.MONGODB_URI) &&
        Boolean(err.fieldErrors.REDIS_URL)
    );
  });

  it('rejects malformed URI schemes and never exposes secret values in errors', () => {
    const leakedToken = 'super_secret_never_log_me_12345';
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: 'development',
          MONGODB_URI: `http://user:${leakedToken}@bad-mongo:27017/db`,
          JWT_SECRET: leakedToken
        }),
      (err) => err instanceof EnvValidationError && !err.message.includes(leakedToken)
    );
  });

  it('unconditionally refuses placeholder credentials or short JWT secrets in production even if STRICT_PRODUCTION_SECRETS=false', () => {
    assert.equal(isPlaceholderSecret('change_me_to_a_long_random_secret_in_local_env'), true);
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: 'production',
          STRICT_PRODUCTION_SECRETS: 'false',
          JWT_SECRET: 'change_me_to_a_long_random_secret_in_local_env',
          MONGODB_URI: 'mongodb://nexus_admin:real_strong_pwd@mongodb:27017/nexus_lmis',
          REDIS_URL: 'redis://:real_strong_pwd@redis:6379'
        }),
      (err) => err instanceof EnvValidationError && Boolean(err.fieldErrors.JWT_SECRET)
    );
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: 'production',
          JWT_SECRET: 'short_but_min_16_chars',
          MONGODB_URI: 'mongodb://nexus_admin:real_strong_pwd@mongodb:27017/nexus_lmis',
          REDIS_URL: 'redis://:real_strong_pwd@redis:6379'
        }),
      (err) => err instanceof EnvValidationError && Boolean(err.fieldErrors.JWT_SECRET)
    );
  });

  it('supports configurable Google OAuth, cookie security, and auth rate limits', () => {
    const parsed = parseEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'prod_very_long_signing_secret_value_12345',
      MONGODB_URI: 'mongodb://nexus_admin:strong_pwd@mongodb:27017/nexus_lmis',
      REDIS_URL: 'redis://:strong_pwd@redis:6379',
      GOOGLE_CLIENT_ID: '123456-abc.apps.googleusercontent.com',
      JWT_ACCESS_EXPIRES_IN: '10m',
      JWT_REFRESH_EXPIRES_IN_DAYS: '14',
      AUTH_RATE_LIMIT_MAX_REQUESTS: '15'
    });

    assert.equal(parsed.authCookie.secure, true);
    assert.equal(parsed.jwt.accessExpiresIn, '10m');
    assert.equal(parsed.jwt.refreshExpiresInDays, 14);
    assert.equal(parsed.authRateLimit.maxRequests, 15);
    assert.equal(parsed.google.configured, true);
    assert.equal(parsed.google.clientId, '123456-abc.apps.googleusercontent.com');
  });
});
