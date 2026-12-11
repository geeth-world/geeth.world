import { Component, signal, viewChild, type ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PasswordMeter, ruleLines, strengthOf, type MeterRules, type PasswordChecker } from './password-meter';

const RULES: MeterRules = {
  minLength: 12, maxLength: 128, requireUppercase: false, requireLowercase: false, requireNumber: true, requireSymbol: false,
  blockPersonalInfo: true, blockProjectName: true, projectName: 'Acme Payroll', breachCheck: true, historyCount: 0, expiryDays: null,
};

@Component({
  imports: [PasswordMeter],
  template: `
    <input #pw id="pw" type="password" />
    @if (field(); as f) { <app-password-meter [field]="f" [rules]="rules()" [email]="'ada.lovelace@example.com'" [check]="check()" /> }
  `,
})
class Host {
  readonly input = viewChild.required<ElementRef<HTMLInputElement>>('pw');
  readonly field = signal<HTMLInputElement | null>(null);
  readonly rules = signal<MeterRules>(RULES);
  readonly check = signal<PasswordChecker | null>(null);
}

async function render(check: PasswordChecker | null = null, rules = RULES) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.check.set(check);
  fixture.componentInstance.rules.set(rules);
  fixture.detectChanges();
  fixture.componentInstance.field.set(fixture.componentInstance.input().nativeElement);
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const type = async (value: string) => {
    const input = el.querySelector<HTMLInputElement>('#pw')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const settle = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const lines = () => [...el.querySelectorAll('li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim());
  return { fixture, el, type, settle, lines };
}

afterEach(() => vi.useRealTimers());

describe('password rules, ticked off as people type', () => {
  it('lists each rule with its state', () => {
    expect(ruleLines('', RULES, 'ada.lovelace@example.com').map((l) => [l.id, l.state])).toEqual([
      ['length', 'unmet'], ['number', 'unmet'], ['email', 'unmet'], ['project', 'unmet'],
    ]);
    const typed = ruleLines('my ada.lovelace pw 1', RULES, 'ada.lovelace@example.com');
    expect(typed.map((l) => [l.id, l.state])).toEqual([['length', 'met'], ['number', 'met'], ['email', 'unmet'], ['project', 'met']]);
    expect(ruleLines('ACME-payroll is 12 long 7', RULES, 'x@example.com').find((l) => l.id === 'project')!.state).toBe('unmet');
  });

  it('names the email part and the project, shows the maximum only when it is lower than usual or exceeded, and every character class asked for', () => {
    const strict = { ...RULES, maxLength: 64, requireUppercase: true, requireLowercase: true, requireSymbol: true };
    const labels = ruleLines('', strict, 'ada.lovelace@example.com').map((l) => l.label);
    expect(labels).toEqual([
      'At least 12 characters', 'No more than 64 characters', 'A capital letter', 'A lowercase letter', 'A number', 'A symbol, such as ! or #',
      'Not your email name ("ada.lovelace")', 'Not the name "Acme Payroll"',
    ]);
    expect(ruleLines('x'.repeat(130), RULES, '').some((l) => l.id === 'max' && l.state === 'unmet')).toBe(true);
    expect(ruleLines('', { ...RULES, blockProjectName: false, blockPersonalInfo: false }, 'bob@x.io').map((l) => l.id)).toEqual(['length', 'number']);
  });

  it('rates strength from length and variety, capped at weak while a rule is broken', () => {
    expect(strengthOf('', 12, false)).toBe(0);
    expect(strengthOf('short', 12, false)).toBe(0);
    expect(strengthOf('twelve chars', 12, false)).toBe(1);
    expect(strengthOf('sixteen chars ok', 12, false)).toBe(3);
    expect(strengthOf('correct horse battery staple', 12, false)).toBe(4);
    expect(strengthOf('correct horse battery staple', 12, true)).toBe(1);
    expect(strengthOf('aaaaaaaaaaaaaaaaaaaaaaa', 12, false)).toBe(1);
  });
});

describe('PasswordMeter', () => {
  it('follows the field: ticks rules, says each state in words and shows the strength as a word', async () => {
    const { type, el, lines } = await render();
    expect(el.querySelector('.strength-label')!.textContent!.trim()).toBe('');
    await type('lovelace rocks 9');
    expect(lines()).toEqual([
      'Done: At least 12 characters', 'Done: A number', 'Done: Not your email name ("ada.lovelace")', 'Done: Not the name "Acme Payroll"',
    ]);
    expect(el.querySelector('.strength-label')!.textContent).toContain('Good');
    expect(el.querySelector('.bar')!.getAttribute('data-score')).toBe('3');
    expect(el.querySelector('.bar')!.getAttribute('aria-hidden')).toBe('true');
    await type('ada.lovelace');
    expect(lines()).toContain('Still needed: A number');
    expect(lines()).toContain('Still needed: Not your email name ("ada.lovelace")');
  });

  it('asks the server about data breaches once typing pauses, only for the latest password: checking, then a tick', async () => {
    vi.useFakeTimers();
    const check = vi.fn<PasswordChecker>(async () => ({ failed: [], breached: false }));
    const { type, settle, lines } = await render(check);
    await type('short');
    expect(lines().at(-1)).toBe('Not checked yet: Not found in a known data breach');
    await type('long enough pw 1');
    await settle(300);
    await type('long enough pw 12');
    expect(lines().at(-1)).toBe('Checking: Checking known data breaches…');
    await settle(700);
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith('long enough pw 12');
    expect(lines().at(-1)).toBe('Done: Not found in a known data breach');
  });

  it('shows a breached password with a cross and says so politely, without disabling anything', async () => {
    vi.useFakeTimers();
    const { type, settle, lines, el } = await render(async () => ({ failed: [], breached: true }));
    await type('password12345');
    await settle(1100);
    expect(lines().at(-1)).toBe('Still needed: Found in a data breach: choose a different one');
    expect(el.querySelector('li.bad')).not.toBeNull();
    const live = el.querySelector('[aria-live="polite"]')!;
    expect(live.textContent).toBe('This password appeared in a data breach. Choose a different one.');
    expect(el.querySelector('.bar')!.getAttribute('data-score')).toBe('1');
  });

  it('sums up what is still needed when typing pauses (not on every key)', async () => {
    vi.useFakeTimers();
    const { type, settle, el } = await render();
    const live = () => el.querySelector('[aria-live="polite"]')!.textContent;
    await type('ada');
    expect(live()).toBe('');
    await settle(1100);
    expect(live()).toBe('Still needed: at least 12 characters, a number.');
    await type('twelve chars long 7');
    await settle(1100);
    expect(live()).toBe('Meets the rules. Strength: good.');
  });

  it('takes the server\'s word on a rule, and says when the breach check could not run', async () => {
    vi.useFakeTimers();
    const { type, settle, lines } = await render(async () => { throw new Error('offline'); });
    await type('long enough pw 1');
    await settle(700);
    expect(lines().at(-1)).toBe("Not checked: Couldn't check data breaches now; we'll check when you save");

    const strict = await render(async () => ({ failed: ['contains_project'], breached: null }));
    await strict.type('acme-pay-roll 12 long');
    await strict.settle(700);
    expect(strict.lines()).toContain('Still needed: Not the name "Acme Payroll"');
    expect(strict.lines().at(-1)).toBe('Not checked: Data breaches are checked when you save');
  });

  it('notes the rules only saving can check, and has no breach line without a server check', async () => {
    const { el, lines } = await render(null, { ...RULES, historyCount: 3, expiryDays: 90 });
    expect([...el.querySelectorAll('.note')].map((n) => n.textContent)).toEqual([
      'Not one of your last 3 passwords (checked when you save).', "You'll be asked to change it every 90 days.",
    ]);
    expect(lines().some((l) => l.includes('data breach'))).toBe(false);
  });
});
