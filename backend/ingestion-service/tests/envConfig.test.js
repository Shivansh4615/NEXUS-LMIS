import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EnvValidationError, parseEnv } from '../src/config/env.js';

describe('Ingestion Service Environment Configuration & Validation', () => {
  it('uses safe localhost defaults in development/test without hardcoded passwords', () => {
    const parsed = parseEnv({});
    assert.equal(parsed.nodeEnv, 'development');
    assert.equal(parsed.mongoDbName, 'nexus_lmis');
    assert.ok(parsed.mongodbUri.startsWith('mongodb://localhost:27017/'));
    assert.ok(!parsed.mongodbUri.includes('@'));
  });

  it('requires explicit MONGODB_URI in production and redacts secret context on validation failures', () => {
    assert.throws(
      () => parseEnv({ NODE_ENV: 'production' }),
      (err) => err instanceof EnvValidationError && Boolean(err.fieldErrors.MONGODB_URI)
    );

    const leakedPwd = 'secret_pwd_never_expose';
    assert.throws(
      () => parseEnv({ MONGODB_URI: `http://admin:${leakedPwd}@localhost:27017/db` }),
      (err) =>
        err instanceof EnvValidationError &&
        Boolean(err.fieldErrors.MONGODB_URI) &&
        !err.message.includes(leakedPwd)
    );
  });
});
