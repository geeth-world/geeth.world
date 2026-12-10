import { describe, expect, it } from 'vitest';
import {
  dataCodewords, encodeQr, formatBits, groupedKey, qrPath, reedSolomonDivisor, reedSolomonRemainder, versionBits, type QrCode,
} from './qr';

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
  expect(mask, 'format bits are a valid level-M pattern').toBeGreaterThanOrEqual(0);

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
    expect(reedSolomonRemainder(block, divisor).every((v) => v === 0), 'block error correction checks out').toBe(true);
    data.push(...block.slice(0, block.length - eccLen));
  }
  expect(data.length).toBe(dataCodewords(qr.version));

  const stream = data.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >>> (7 - i)) & 1));
  const read = (n: number) => stream.splice(0, n).reduce((a, b) => (a << 1) | b, 0);
  expect(read(4), 'byte mode').toBe(0b0100);
  const count = read(qr.version <= 9 ? 8 : 16);
  return new TextDecoder().decode(Uint8Array.from({ length: count }, () => read(8)));
}

describe('QR code generator', () => {
  it('Reed-Solomon matches the standard "HELLO WORLD" 1-M example', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(reedSolomonRemainder(data, reedSolomonDivisor(10))).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it('format and version bits match the specification tables', () => {
    SPEC_FORMAT_M.forEach((expected, mask) => expect(formatBits(mask).toString(2).padStart(15, '0'), `mask ${mask}`).toBe(expected));
    expect(versionBits(7).toString(2).padStart(18, '0')).toBe('000111110010010100');
    expect(versionBits(10).toString(2).padStart(18, '0')).toBe('001010010011010011');
  });

  it('draws the fixed patterns where scanners look for them', () => {
    const qr = encodeQr('hello');
    expect(qr.size).toBe(21);
    const finderRow = qr.modules[0]!.slice(0, 7).map(Number).join('');
    expect(finderRow).toBe('1111111');
    expect(qr.modules[2]!.slice(0, 7).map(Number).join('')).toBe('1011101');
    expect(qr.modules[6]!.slice(8, 13).map(Number).join(''), 'timing pattern').toBe('10101');
    expect(qr.modules[qr.size - 8]![8], 'dark module').toBe(true);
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
      expect(decode(qr)).toBe(text);
    });
  }

  it('uses version 7+ (with version information) for longer text, and refuses what cannot fit', () => {
    const qr = encodeQr('z'.repeat(150));
    expect(qr.version).toBeGreaterThanOrEqual(7);
    expect(() => encodeQr('z'.repeat(214))).toThrow();
  });
});

describe('qrPath', () => {
  it('draws one square per dark module, shifted by the quiet zone', () => {
    const qr = encodeQr('hello');
    const d = qrPath(qr);
    const dark = qr.modules.flat().filter(Boolean).length;
    expect(d.match(/M/g)).toHaveLength(dark);
    // The top-left finder corner is dark, so the path starts there: (0, 0) plus a 4-module border.
    expect(d.startsWith('M4 4h1v1h-1z')).toBe(true);
    expect(qrPath(qr, 0).startsWith('M0 0h1v1h-1z')).toBe(true);
  });

  it('draws nothing for an all-light code', () => {
    const blank: QrCode = { version: 1, size: 2, mask: 0, modules: [[false, false], [false, false]], isFunction: [[false, false], [false, false]] };
    expect(qrPath(blank)).toBe('');
  });
});

describe('groupedKey', () => {
  it('splits a setup key into groups of four for typing', () => {
    expect(groupedKey('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP');
    expect(groupedKey('ABCDEF')).toBe('ABCD EF');
    expect(groupedKey('')).toBe('');
  });
});
