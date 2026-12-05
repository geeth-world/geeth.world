import { describe, expect, it, vi } from 'vitest';
import { solvePow } from './pow';

// The checks against the auth server's own verifier live in interop/pow.test.ts (npm run test:interop).

/** Leading zero bits of SHA-256(challenge + ":" + nonce), recomputed here with WebCrypto. */
async function zeroBits(challenge: string, nonce: string): Promise<number> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${challenge}:${nonce}`)));
  let bits = 0;
  for (const byte of hash) {
    for (let i = 7; i >= 0; i--) {
      if ((byte >> i) & 1) return bits;
      bits++;
    }
  }
  return bits;
}

/** The nonces the solver tries, in order: 0, 1, 2… written in base 36. */
const nonceAt = (n: number) => n.toString(36);

describe('solvePow', () => {
  it('finds a nonce whose hash starts with enough zero bits', async () => {
    const nonce = await solvePow('tx-challenge', 10);
    expect(await zeroBits('tx-challenge', nonce)).toBeGreaterThanOrEqual(10);
  });

  it('returns the first nonce that works, so it matches the server reference solver', async () => {
    const nonce = await solvePow('batch-1', 8);
    const index = parseInt(nonce, 36);
    for (let n = 0; n < index; n++) expect(await zeroBits('batch-1', nonceAt(n)), `nonce ${nonceAt(n)}`).toBeLessThan(8);
    expect(await zeroBits('batch-1', nonce)).toBeGreaterThanOrEqual(8);
  });

  it('keeps searching past the first batch of 2048 nonces', async () => {
    const nonce = await solvePow('geeth.world', 12);
    expect(parseInt(nonce, 36)).toBeGreaterThanOrEqual(2048);
    expect(await zeroBits('geeth.world', nonce)).toBeGreaterThanOrEqual(12);
    // Nothing in the first batch qualified, otherwise it would have stopped there.
    for (let n = 0; n < 2048; n++) expect(await zeroBits('geeth.world', nonceAt(n))).toBeLessThan(12);
  });

  it('lets the page paint between batches', async () => {
    const timeout = vi.spyOn(globalThis, 'setTimeout');
    await solvePow('geeth.world', 12);
    expect(timeout).toHaveBeenCalledWith(expect.any(Function), 0);
  });

  it('sends nonces as lowercase base 36, the only shape the server accepts', async () => {
    for (const [challenge, difficulty] of [['a', 4], ['b', 9], ['geeth.world', 12]] as const) {
      expect(await solvePow(challenge, difficulty)).toMatch(/^[0-9a-z]{1,16}$/);
    }
  });

  it('hashes the challenge as UTF-8, like the server', async () => {
    const challenge = 'défi-✓-🔐';
    const nonce = await solvePow(challenge, 8);
    expect(await zeroBits(challenge, nonce)).toBeGreaterThanOrEqual(8);
  });

  it('accepts the very first nonce when no work is asked for', async () => {
    expect(await solvePow('anything', 0)).toBe('0');
    expect(await solvePow('anything', -3)).toBe('0');
    expect(await solvePow('', 0)).toBe('0');
  });

  it('can be cancelled before it starts', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(solvePow('x', 30, controller.signal)).rejects.toThrow(/aborted/);
    await expect(solvePow('x', 30, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('stops working on an impossible challenge once cancelled', async () => {
    const controller = new AbortController();
    const solving = solvePow('x', 257, controller.signal); // more zero bits than a SHA-256 hash has
    setTimeout(() => controller.abort(), 20);
    await expect(solving).rejects.toMatchObject({ name: 'AbortError' });
  });
});
