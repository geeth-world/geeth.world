/**
 * Solves the auth server's "not a robot" challenge in the browser: finds a nonce such that
 * SHA-256(challenge + ":" + nonce) starts with `difficulty` zero bits. Uses WebCrypto (no
 * library). Hashes run in batches with a yield between them, so the page stays responsive.
 */

function leadingZeroBits(bytes: Uint8Array): number {
  let bits = 0;
  for (const byte of bytes) {
    if (byte === 0) {
      bits += 8;
      continue;
    }
    return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

const BATCH = 2048;

export async function solvePow(challenge: string, difficulty: number, signal?: AbortSignal): Promise<string> {
  const encoder = new TextEncoder();
  const prefix = `${challenge}:`;
  for (let start = 0; ; start += BATCH) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const nonces = Array.from({ length: BATCH }, (_, i) => (start + i).toString(36));
    const hashes = await Promise.all(nonces.map((n) => crypto.subtle.digest('SHA-256', encoder.encode(prefix + n))));
    const hit = hashes.findIndex((h) => leadingZeroBits(new Uint8Array(h)) >= difficulty);
    if (hit >= 0) return nonces[hit]!;
    // Let the browser paint between batches.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
