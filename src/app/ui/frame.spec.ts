import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Frame } from './frame';

@Component({
  imports: [Frame],
  template: `<app-frame [layout]="layout()"><span frame-aside class="aside">Help</span><h1>Sign in</h1></app-frame>`,
})
class Host {
  readonly layout = signal<'card' | 'page'>('card');
}

async function render(layout: 'card' | 'page' = 'card') {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.layout.set(layout);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('Frame', () => {
  it('shows the geeth.world mark above the content, with the mark hidden from screen readers', async () => {
    const el = await render();
    expect(el.querySelector('.brand-name')?.textContent).toBe('geeth.world');
    expect(el.querySelector('.brand-mark')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('puts the content in a single card by default', async () => {
    const el = await render();
    const main = el.querySelector('main')!;
    expect(main.className).toBe('card');
    expect(main.querySelector('h1')?.textContent).toBe('Sign in');
    expect(el.querySelector('app-frame')!.classList).not.toContain('frame-page');
  });

  it('uses a wider page for screens whose sections bring their own cards', async () => {
    const el = await render('page');
    expect(el.querySelector('main')!.className).toBe('page');
    expect(el.querySelector('app-frame')!.classList).toContain('frame-page');
  });

  it('puts marked content in the header, beside the mark', async () => {
    const el = await render();
    expect(el.querySelector('.frame-head .aside')?.textContent).toBe('Help');
    expect(el.querySelector('main .aside')).toBeNull();
  });

  it('names Geeth LLC and this year in the footer', async () => {
    const el = await render();
    const footer = el.querySelector('.frame-foot')!.textContent!.replace(/\s+/g, ' ');
    expect(footer).toContain(`© ${new Date().getFullYear()} Geeth LLC`);
    expect(footer).toContain('Secure sign-in for every geeth.world app');
  });
});
