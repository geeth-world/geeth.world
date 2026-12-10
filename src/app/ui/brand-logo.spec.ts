import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { BrandLogo, type Brand } from './brand-logo';

@Component({
  imports: [BrandLogo],
  template: `<app-brand-logo [brand]="brand()" [size]="size()" [chip]="chip()" />`,
})
class Host {
  readonly brand = signal<Brand>('google');
  readonly size = signal(18);
  readonly chip = signal(false);
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const host = () => fixture.nativeElement.querySelector('app-brand-logo') as HTMLElement;
  return { fixture, host };
}

describe('BrandLogo', () => {
  it('draws the four-colour Google mark, hidden from screen readers', () => {
    const { host } = render();
    const fills = [...host().querySelectorAll('path')].map((p) => p.getAttribute('fill'));
    expect(fills).toEqual(['#EA4335', '#4285F4', '#FBBC05', '#34A853']);
    expect(host().getAttribute('aria-hidden')).toBe('true');
    expect(host().querySelector('svg')?.getAttribute('width')).toBe('18');
  });

  it('draws the Microsoft four squares', () => {
    const { fixture, host } = render();
    fixture.componentInstance.brand.set('microsoft');
    fixture.detectChanges();
    expect(host().querySelectorAll('rect')).toHaveLength(4);
    expect(host().querySelector('path')).toBeNull();
  });

  it('follows the size and puts the mark on a white tile when asked', () => {
    const { fixture, host } = render();
    expect(host().classList.contains('chip')).toBe(false);
    fixture.componentInstance.size.set(16);
    fixture.componentInstance.chip.set(true);
    fixture.detectChanges();
    expect(host().querySelector('svg')?.getAttribute('height')).toBe('16');
    expect(host().classList.contains('chip')).toBe(true);
  });
});
