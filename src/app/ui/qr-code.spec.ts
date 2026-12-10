import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { encodeQr } from '../qr';
import { QrCode } from './qr-code';

async function render(text: string, label = 'QR code for your authenticator app') {
  const fixture = TestBed.createComponent(QrCode);
  fixture.componentRef.setInput('text', text);
  fixture.componentRef.setInput('label', label);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('QrCode', () => {
  it('draws the code black on white with a 4-module quiet zone, labelled for screen readers', async () => {
    const text = 'otpauth://totp/geeth.world:ada%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=geeth.world';
    const el = await render(text);
    const svg = el.querySelector('svg.qr')!;
    const size = encodeQr(text).size + 8;
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${size} ${size}`);
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('QR code for your authenticator app');
    expect(svg.querySelector('rect')!.getAttribute('fill')).toBe('#fff');
    expect(svg.querySelector('path')!.getAttribute('fill')).toBe('#000');
    expect(svg.querySelector('path')!.getAttribute('d')).toMatch(/^M4 4h1v1h-1z/);
  });

  it('draws nothing when the text is too long for a code', async () => {
    const el = await render('x'.repeat(500));
    expect(el.querySelector('svg')).toBeNull();
  });
});
