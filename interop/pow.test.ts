// Cross-checks against the auth server's own code, run by `npm run test:interop` with plain
// node:test (Node strips the types). This folder sits outside src on purpose: the Angular build
// and the Vitest unit tests never see it, since it imports the server package with .ts extensions
// and uses node:crypto. The page solves with WebCrypto; the server verifies with node:crypto.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  derivePowKey, issuePowChallenge, solvePow as serverSolvePow, verifyPowSolution,
} from '../../api.geeth.world/packages/crypto/src/index.ts';
import { solvePow } from '../src/app/pow.ts';

describe('login page "not a robot" solver against the auth server', () => {
  it('finds nonces the auth server accepts', async () => {
    const key = derivePowKey(randomBytes(32));
    const c = issuePowChallenge(key, { difficulty: 12, scope: 'tx', ttlSeconds: 60 });
    const nonce = await solvePow(c.challenge, c.difficulty);
    assert.equal(verifyPowSolution(key, c.challenge, nonce, { scope: 'tx', minDifficulty: 12 }).difficulty, 12);
  });

  it('finds the same nonce as the server reference solver', async () => {
    const key = derivePowKey(randomBytes(32));
    for (const difficulty of [1, 8, 12]) {
      const c = issuePowChallenge(key, { difficulty, scope: 'tx', ttlSeconds: 60 });
      assert.equal(await solvePow(c.challenge, c.difficulty), serverSolvePow(c.challenge, c.difficulty), `difficulty ${difficulty}`);
    }
  });

  it('sends nonces in the shape the server allows', async () => {
    const key = derivePowKey(randomBytes(32));
    const c = issuePowChallenge(key, { difficulty: 4, scope: 'tx', ttlSeconds: 60 });
    const nonce = await solvePow(c.challenge, c.difficulty);
    assert.match(nonce, /^[0-9a-z]{1,16}$/);
  });

  it('is refused by the server for another sign-in', async () => {
    const key = derivePowKey(randomBytes(32));
    const c = issuePowChallenge(key, { difficulty: 8, scope: 'tx-a', ttlSeconds: 60 });
    const nonce = await solvePow(c.challenge, c.difficulty);
    assert.throws(() => verifyPowSolution(key, c.challenge, nonce, { scope: 'tx-b', minDifficulty: 8 }), /wrong scope/);
  });
});
