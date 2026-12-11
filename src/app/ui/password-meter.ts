import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { Icon, type IconName } from './icon';

/**
 * The live checklist under a "choose a password" field: each of the project's rules with a tick as
 * people type, a simple strength bar, and the data-breach line, which the server checks (the
 * browser can't) once typing pauses. It never blocks the form: the submit button stays enabled and
 * the server checks every rule again.
 *
 * Accessible: each line says "done" or "still needed" in words as well as with its icon and colour,
 * the strength has a word ("Fair"), and a polite live region sums up what is still needed when typing
 * pauses, rather than announcing every keystroke.
 */

/** The rules as the sign-in pages get them (GET /login/policy `password_rules`). */
export interface MeterRules {
  minLength: number;
  maxLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireNumber: boolean;
  requireSymbol: boolean;
  blockPersonalInfo: boolean;
  blockProjectName: boolean;
  /** Given only when passwords may not contain it. */
  projectName: string | null;
  breachCheck: boolean;
  historyCount: number;
  expiryDays: number | null;
}

/** The server's answer (POST /login/password-check). `breached` null: not checked there. */
export interface PasswordCheckResult { failed: string[]; breached: boolean | null }
export type PasswordChecker = (password: string) => Promise<PasswordCheckResult>;

export type LineState = 'met' | 'unmet' | 'checking' | 'waiting' | 'unknown';
export interface MeterLine { id: string; label: string; state: LineState }

/** The server's rule ids, by checklist line. */
const SERVER_RULE: Record<string, string> = {
  length: 'too_short', max: 'too_long', upper: 'needs_uppercase', lower: 'needs_lowercase', number: 'needs_number', symbol: 'needs_symbol',
  email: 'contains_email', project: 'contains_project',
};

const normalizeWord = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const PLATFORM_MAX = 128;

/** The checklist lines for this password, from the rules alone (the breach line comes from the server). */
export function ruleLines(password: string, rules: MeterRules, email: string): MeterLine[] {
  const length = [...password].length;
  const lines: MeterLine[] = [];
  const add = (id: string, label: string, ok: boolean) => lines.push({ id, label, state: password && ok ? 'met' : 'unmet' });
  add('length', `At least ${rules.minLength} characters`, length >= rules.minLength);
  if (rules.maxLength < PLATFORM_MAX || length > rules.maxLength) add('max', `No more than ${rules.maxLength} characters`, length <= rules.maxLength);
  if (rules.requireUppercase) add('upper', 'A capital letter', /\p{Lu}/u.test(password));
  if (rules.requireLowercase) add('lower', 'A lowercase letter', /\p{Ll}/u.test(password));
  if (rules.requireNumber) add('number', 'A number', /\p{N}/u.test(password));
  if (rules.requireSymbol) add('symbol', 'A symbol, such as ! or #', /[^\p{L}\p{N}\s]/u.test(password));
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  if (rules.blockPersonalInfo) {
    add('email', local.length >= 4 ? `Not your email name ("${local}")` : 'Not your email address', local.length < 4 || !password.toLowerCase().includes(local));
  }
  const project = normalizeWord(rules.projectName ?? '');
  if (rules.blockProjectName && project.length >= 4) {
    add('project', `Not the name "${rules.projectName}"`, !normalizeWord(password).includes(project));
  }
  return lines;
}

/**
 * 0 (too weak) to 4 (strong), from length and variety: a rough guide, not a guarantee. A broken
 * rule or a breached password caps it at weak.
 */
export function strengthOf(password: string, minLength: number, blocked: boolean): number {
  const length = [...password].length;
  if (!length) return 0;
  const kinds = [/\p{Lu}/u, /\p{Ll}/u, /\p{N}/u, /[^\p{L}\p{N}]/u].filter((r) => r.test(password)).length;
  const unique = new Set(password.toLowerCase()).size;
  let score = length < minLength ? 0 : 1;
  if (length >= minLength + 4 || (length >= minLength && kinds >= 3)) score = 2;
  if (length >= 16 || (length >= minLength + 2 && kinds >= 3)) score = 3;
  if (length >= 20 && kinds >= 2) score = 4;
  // "aaaaaaaaaaaa" is long but not varied.
  if (unique < Math.min(6, length / 2)) score = Math.min(score, 1);
  return blocked ? Math.min(score, 1) : score;
}

export const STRENGTH_LABELS = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'] as const;

const ICON: Record<LineState, IconName> = { met: 'check', unmet: 'dot', checking: 'clock', waiting: 'dot', unknown: 'dot' };
const SPOKEN: Record<LineState, string> = { met: 'Done:', unmet: 'Still needed:', checking: 'Checking:', waiting: 'Not checked yet:', unknown: 'Not checked:' };

@Component({
  selector: 'app-password-meter',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'password-meter' },
  styles: `
    :host { display: block; margin: 6px 0 12px; }
    .strength { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
    .bar { flex: 1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
    .bar span { height: 6px; border-radius: 3px; background: var(--border, #d0d5dd); }
    .bar[data-score='1'] span:nth-child(-n+1) { background: var(--error); }
    .bar[data-score='2'] span:nth-child(-n+2) { background: var(--warn); }
    .bar[data-score='3'] span:nth-child(-n+3) { background: var(--ok); }
    .bar[data-score='4'] span { background: var(--ok); }
    .strength-label { min-width: 74px; font-size: 12.5px; font-weight: 600; color: var(--text); text-align: right; }
    ul { display: grid; gap: 3px; margin: 0; padding: 0; list-style: none; }
    li { display: flex; align-items: center; gap: 7px; font-size: 13px; color: var(--muted); }
    li .icon { flex: none; }
    li.met { color: var(--text); }
    li.met .icon { color: var(--ok); }
    li.unmet.typed { color: var(--text); }
    li.unmet.typed .icon { color: var(--error); }
    li.bad { color: var(--error); font-weight: 600; }
    li.bad .icon { color: var(--error); }
    li.checking .icon { animation: spin 1.2s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { li.checking .icon { animation: none; } }
    .note { margin: 6px 0 0; font-size: 12.5px; color: var(--muted); }
    .sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  `,
  template: `
    <div class="strength">
      <div class="bar" aria-hidden="true" [attr.data-score]="strength()"><span></span><span></span><span></span><span></span></div>
      <span class="strength-label">@if (password()) { <span class="sr">Password strength: </span>{{ strengthLabel() }} } @else { &nbsp; }</span>
    </div>
    <ul [attr.aria-label]="'Password rules'">
      @for (line of lines(); track line.id) {
        <li [class]="line.state" [class.typed]="password().length > 0" [class.bad]="line.id === 'breach' && line.state === 'unmet'">
          <app-icon [name]="icon(line.state, line.id)" [size]="14" />
          <span><span class="sr">{{ spoken(line.state) }} </span>{{ line.label }}</span>
        </li>
      }
    </ul>
    @for (n of notes(); track n) { <p class="note">{{ n }}</p> }
    <p class="sr" aria-live="polite" aria-atomic="true">{{ announcement() }}</p>
  `,
})
export class PasswordMeter {
  /** The password field to follow (its `input` events). */
  readonly field = input.required<HTMLInputElement>();
  readonly rules = input.required<MeterRules>();
  /** The person's email address, for the "not your email name" rule. */
  readonly email = input('');
  /** The server check (breach and the rules); null: none, the breach line is not shown. */
  readonly check = input<PasswordChecker | null>(null);
  /** Quiet time after the last keystroke before asking the server, in ms. */
  readonly debounceMs = input(600);

  protected readonly password = signal('');
  /** The server's answer, for the password it was asked about. */
  private readonly server = signal<{ password: string; result: PasswordCheckResult | 'failed' } | null>(null);
  private readonly asking = signal<string | null>(null);
  protected readonly announcement = signal('');
  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  private announceTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly local = computed(() => ruleLines(this.password(), this.rules(), this.email()));

  protected readonly lines = computed<MeterLine[]>(() => {
    const pw = this.password();
    const answer = this.server();
    const result = answer && answer.password === pw && answer.result !== 'failed' ? answer.result : null;
    // The server has the last word on a rule (it is the one that enforces them).
    const lines = this.local().map((l) => (result?.failed.includes(SERVER_RULE[l.id] ?? '') ? { ...l, state: 'unmet' as const } : l));
    if (this.rules().breachCheck && this.check()) lines.push({ id: 'breach', ...this.breachLine(pw, lines) });
    return lines;
  });

  protected readonly strength = computed(() => {
    const pw = this.password();
    const blocked = this.lines().some((l) => l.state === 'unmet' && l.id !== 'length');
    return strengthOf(pw, this.rules().minLength, blocked);
  });
  protected readonly strengthLabel = computed(() => STRENGTH_LABELS[this.strength()]);

  /** The rules that can only be checked on saving. */
  protected readonly notes = computed(() => {
    const r = this.rules();
    return [
      ...(r.historyCount > 0 ? [`Not one of your last ${r.historyCount} password${r.historyCount === 1 ? '' : 's'} (checked when you save).`] : []),
      ...(r.expiryDays !== null ? [`You'll be asked to change it every ${r.expiryDays} days.`] : []),
    ];
  });

  constructor() {
    effect((onCleanup) => {
      const el = this.field();
      const read = () => this.typed(el.value);
      el.addEventListener('input', read);
      el.addEventListener('change', read);
      read();
      onCleanup(() => {
        el.removeEventListener('input', read);
        el.removeEventListener('change', read);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.checkTimer) clearTimeout(this.checkTimer);
      if (this.announceTimer) clearTimeout(this.announceTimer);
    });
  }

  protected icon(state: LineState, id: string): IconName {
    if (id === 'breach' && state === 'unmet') return 'cross';
    return ICON[state];
  }

  protected spoken(state: LineState): string {
    return SPOKEN[state];
  }

  private breachLine(pw: string, lines: MeterLine[]): { label: string; state: LineState } {
    const label = 'Not found in a known data breach';
    if (!pw || lines.some((l) => l.id === 'length' && l.state !== 'met')) return { label, state: 'waiting' };
    const answer = this.server();
    if (this.asking() === pw || !answer || answer.password !== pw) return { label: 'Checking known data breaches…', state: 'checking' };
    if (answer.result === 'failed') return { label: "Couldn't check data breaches now; we'll check when you save", state: 'unknown' };
    if (answer.result.breached === null) return { label: 'Data breaches are checked when you save', state: 'unknown' };
    return answer.result.breached
      ? { label: 'Found in a data breach: choose a different one', state: 'unmet' }
      : { label, state: 'met' };
  }

  private typed(value: string): void {
    if (value === this.password()) return;
    this.password.set(value);
    if (this.checkTimer) clearTimeout(this.checkTimer);
    if (this.announceTimer) clearTimeout(this.announceTimer);
    const checker = this.check();
    const longEnough = [...value].length >= this.rules().minLength;
    if (checker && longEnough) this.checkTimer = setTimeout(() => void this.ask(checker, value), this.debounceMs());
    // Spoken once typing pauses (a little after the check would start, so its result can join in).
    this.announceTimer = setTimeout(() => this.announce(), this.debounceMs() + 400);
  }

  private async ask(checker: PasswordChecker, value: string): Promise<void> {
    this.asking.set(value);
    let result: PasswordCheckResult | 'failed';
    try {
      result = await checker(value);
    } catch {
      result = 'failed';
    }
    if (this.asking() === value) this.asking.set(null);
    // Only an answer for what is in the field now counts.
    if (this.password() !== value) return;
    this.server.set({ password: value, result });
    if (result !== 'failed' && result.breached) this.announcement.set('This password appeared in a data breach. Choose a different one.');
  }

  private announce(): void {
    if (!this.password()) return this.announcement.set('');
    const missing = this.lines().filter((l) => l.state === 'unmet' && l.id !== 'breach').map((l) => l.label.toLowerCase());
    const breached = this.lines().some((l) => l.id === 'breach' && l.state === 'unmet');
    if (breached) return this.announcement.set('This password appeared in a data breach. Choose a different one.');
    this.announcement.set(missing.length ? `Still needed: ${missing.join(', ')}.` : `Meets the rules. Strength: ${this.strengthLabel().toLowerCase()}.`);
  }
}
