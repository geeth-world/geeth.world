import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import { derivePowKey, issuePowChallenge, verifyPowSolution } from '../../../api.geeth.world/packages/crypto/src/index.ts';
import { solvePow } from './pow.ts';

// Run with: npm run test:node. The page solves with WebCrypto; the server verifies with node:crypto.

describe('login page "not a robot" solver', () => {
  it('finds nonces the auth server accepts', async () => {
    const key = derivePowKey(randomBytes(32));
    const c = issuePowChallenge(key, { difficulty: 12, scope: 'tx', ttlSeconds: 60 });
    const nonce = await solvePow(c.challenge, c.difficulty);
    assert.equal(verifyPowSolution(key, c.challenge, nonce, { scope: 'tx', minDifficulty: 12 }).difficulty, 12);
  });

  it('can be cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(solvePow('x', 30, controller.signal), /aborted/);
  });
});
