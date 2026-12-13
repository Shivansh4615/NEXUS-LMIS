import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EnvValidationError, parseEnv } from '../src/config/env.js';

describe('Intelligence Service Environment Configuration & Validation', () => {
  it('uses safe localhost defaults in development/test with zero embedded credentials', () => {
    const parsed = parseEnv({});
    assert.equal(parsed.nodeEnv, 'development');
    assert.equal(parsed.port, 8081);
    assert.ok(parsed.mongodbUri.startsWith('mongodb://localhost:27017/'));
    assert.ok(!parsed.mongodbUri.includes('@'));
  });

  it('requires explicit MONGODB_URI in production and rejects invalid schemes', () => {
    assert.throws(
      () => parseEnv({ NODE_ENV: 'production' }),
      (err) => err instanceof EnvValidationError && Boolean(err.fieldErrors.MONGODB_URI)
    );

    const leakedSecret = 'my_private_pwd_987654';
    assert.throws(
      () => parseEnv({ MONGODB_URI: `postgres://admin:${leakedSecret}@host:5432/db` }),
      (err) =>
        err instanceof EnvValidationError &&
        Boolean(err.fieldErrors.MONGODB_URI) &&
        !err.message.includes(leakedSecret)
    );
  });

  it('unconditionally refuses placeholder credentials in production even if STRICT_PRODUCTION_SECRETS=false', () => {
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: 'production',
          STRICT_PRODUCTION_SECRETS: 'false',
          MONGODB_URI: 'mongodb://nexus_admin:change_me_mongo_password@mongodb:27017/nexus_lmis'
        }),
      (err) => err instanceof EnvValidationError && Boolean(err.fieldErrors.MONGODB_URI)
    );
  });
});
