import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dataCodewords, encodeQr, formatBits, reedSolomonDivisor, reedSolomonRemainder, versionBits, type QrCode } from './qr.ts';

// Run with: npm run test:node (plain node:test; excluded from the Angular build as a .spec file)

/** Format strings for level M, masks 0-7, from the QR specification's table. */
const SPEC_FORMAT_M = [
  '101010000010010', '101000100100101', '101111001111100', '101101101001011',
  '100010111111001', '100000011001110', '100111110010111', '100101010100000',
];

const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

/**
 * A small decoder for our own output: reads the format bits, removes the mask, reads the
 * codewords in placement order, checks every block's error correction, and parses the bytes.
 */
function decode(qr: QrCode): string {
  const { size, modules, isFunction } = qr;
  const get = (x: number, y: number) => modules[y]![x]!;
  // Format bits, first copy, in the order they are written.
  const positions: [number, number][] = [];
  for (let i = 0; i <= 5; i++) positions.push([8, i]);
  positions.push([8, 7], [8, 8], [7, 8]);
  for (let i = 9; i < 15; i++) positions.push([14 - i, 8]);
  let format = 0;
  positions.forEach(([x, y], i) => { if (get(x, y)) format |= 1 << i; });
  const mask = SPEC_FORMAT_M.findIndex((s) => parseInt(s, 2) === format);
  assert.ok(mask >= 0, 'format bits are a valid level-M pattern');

  const masks = [
    (x: number, y: number) => (x + y) % 2 === 0, (_x: number, y: number) => y % 2 === 0, (x: number) => x % 3 === 0,
    (x: number, y: number) => (x + y) % 3 === 0, (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3) === 0, (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!isFunction[y]![x]) bits.push(Number(get(x, y) !== masks[mask]!(x, y)));
      }
    }
  }
  const total = Math.floor(bits.length / 8);
  const bytes: number[] = [];
  for (let i = 0; i < total * 8; i += 8) bytes.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

  // De-interleave and verify Reed-Solomon on every block.
  const numBlocks = BLOCKS[qr.version]!;
  const eccLen = ECC[qr.version]!;
  const numShort = numBlocks - (total % numBlocks);
  const shortLen = Math.floor(total / numBlocks);
  const blocks: number[][] = Array.from({ length: numBlocks }, () => []);
  let k = 0;
  for (let i = 0; i < shortLen + 1; i++) {
    for (let j = 0; j < numBlocks; j++) {
      if (i === shortLen - eccLen && j < numShort) continue; // short blocks have no byte in this slot
      blocks[j]!.push(bytes[k++]!);
    }
  }
  const divisor = reedSolomonDivisor(eccLen);
  const data: number[] = [];
  for (const block of blocks) {
    assert.ok(reedSolomonRemainder(block, divisor).every((v) => v === 0), 'block error correction checks out');
    data.push(...block.slice(0, block.length - eccLen));
  }
  assert.equal(data.length, dataCodewords(qr.version));

  const stream = data.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >>> (7 - i)) & 1));
  const read = (n: number) => stream.splice(0, n).reduce((a, b) => (a << 1) | b, 0);
  assert.equal(read(4), 0b0100, 'byte mode');
  const count = read(qr.version <= 9 ? 8 : 16);
  return new TextDecoder().decode(Uint8Array.from({ length: count }, () => read(8)));
}

describe('QR code generator', () => {
  it('Reed-Solomon matches the standard "HELLO WORLD" 1-M example', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    assert.deepEqual(reedSolomonRemainder(data, reedSolomonDivisor(10)), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it('format and version bits match the specification tables', () => {
    SPEC_FORMAT_M.forEach((expected, mask) => assert.equal(formatBits(mask).toString(2).padStart(15, '0'), expected, `mask ${mask}`));
    assert.equal(versionBits(7).toString(2).padStart(18, '0'), '000111110010010100');
    assert.equal(versionBits(10).toString(2).padStart(18, '0'), '001010010011010011');
  });

  it('draws the fixed patterns where scanners look for them', () => {
    const qr = encodeQr('hello');
    assert.equal(qr.size, 21);
    const finderRow = qr.modules[0]!.slice(0, 7).map(Number).join('');
    assert.equal(finderRow, '1111111');
    assert.equal(qr.modules[2]!.slice(0, 7).map(Number).join(''), '1011101');
    assert.equal(qr.modules[6]!.slice(8, 13).map(Number).join(''), '10101', 'timing pattern');
    assert.equal(qr.modules[qr.size - 8]![8], true, 'dark module');
  });

  for (const text of [
    'hello',
    'otpauth://totp/geeth.world%3Ademo%40geeth.world?secret=JBSWY3DPEHPK3PXP&issuer=geeth.world&algorithm=SHA1&digits=6&period=30',
    'Ünïcödé and emoji 🔐 survive as UTF-8',
    'x'.repeat(150),
    'y'.repeat(213),
  ]) {
    it(`round-trips ${text.length} characters`, () => {
      const qr = encodeQr(text);
      assert.equal(decode(qr), text);
    });
  }

  it('uses version 7+ (with version information) for longer text, and refuses what cannot fit', () => {
    const qr = encodeQr('z'.repeat(150));
    assert.ok(qr.version >= 7);
    assert.throws(() => encodeQr('z'.repeat(214)));
  });
});
