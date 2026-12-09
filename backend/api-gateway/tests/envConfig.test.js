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

  it('enforces non-placeholder secrets when STRICT_PRODUCTION_SECRETS=true', () => {
    assert.equal(isPlaceholderSecret('change_me_to_a_long_random_secret_in_local_env'), true);
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: 'production',
          STRICT_PRODUCTION_SECRETS: 'true',
          JWT_SECRET: 'change_me_to_a_long_random_secret_in_local_env',
          MONGODB_URI: 'mongodb://nexus_admin:real_strong_pwd@mongodb:27017/nexus_lmis',
          REDIS_URL: 'redis://:real_strong_pwd@redis:6379'
        }),
      (err) => err instanceof EnvValidationError && Boolean(err.fieldErrors.STRICT_PRODUCTION_SECRETS)
    );
  });
});
