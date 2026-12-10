import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Icon, ICONS, type IconName } from './icon';

async function render(name: IconName, size?: number) {
  const fixture = TestBed.createComponent(Icon);
  fixture.componentRef.setInput('name', name);
  if (size !== undefined) fixture.componentRef.setInput('size', size);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('Icon', () => {
  it('draws the named shape in the current text colour', async () => {
    const el = await render('shield');
    const path = el.querySelector('path')!;
    expect(path.getAttribute('d')).toBe(ICONS.shield);
    expect(path.getAttribute('stroke')).toBe('currentColor');
  });

  it('is 20 pixels unless told otherwise', async () => {
    expect((await render('mail')).querySelector('svg')!.getAttribute('width')).toBe('20');
    const big = (await render('mail', 24)).querySelector('svg')!;
    expect([big.getAttribute('width'), big.getAttribute('height')]).toEqual(['24', '24']);
  });

  it('is decoration only: hidden from screen readers and never focusable', async () => {
    const el = await render('check');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('svg')!.getAttribute('focusable')).toBe('false');
  });

  it('has a drawable path for every name', () => {
    for (const [name, d] of Object.entries(ICONS)) expect(d, name).toMatch(/^M[\d.]/);
  });
});
