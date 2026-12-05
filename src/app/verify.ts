import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { apiPost, LoginError } from './login-api';

type Kind = 'front' | 'back' | 'selfie';
type DocumentType = 'passport' | 'driver_license' | 'id_card';

interface CaptureInfo {
  account: string;
  document_type: DocumentType | null;
  country: string | null;
  photos: Kind[];
  required: Kind[] | null;
}

const STEPS: Record<Kind, { title: string; hint: string; button: string }> = {
  front: { title: 'Front of your ID', hint: 'Lay it flat in good light. All four corners visible, no glare, text readable.', button: 'Take photo of the front' },
  back: { title: 'Back of your ID', hint: 'Turn it over. Include any barcode.', button: 'Take photo of the back' },
  selfie: { title: 'A selfie', hint: 'Face the camera, no hat or sunglasses, plain background if you can.', button: 'Take a selfie' },
};

/** Longest side of the photo sent: sharp enough to read an ID, small enough for a phone upload. */
const MAX_SIDE = 1600;

/** Shrinks a camera photo to MAX_SIDE and re-encodes it as JPEG (this also drops its location data). */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.85));
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * geeth.world/verify?s=<link>: the phone side of ID verification. The link (from the QR code on
 * the account page) is the only credential; it works for one verification, for 30 minutes.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="card">
      <p class="brand">geeth.world</p>

      @switch (view()) {
        @case ('loading') {
          @if (error(); as message) {
            <p class="error" role="alert">{{ message }}</p>
          } @else {
            <p class="muted" role="status">Loading…</p>
          }
        }
        @case ('expired') {
          <h1>This link has expired</h1>
          <p class="muted">Start again from your account page: it shows a new QR code.</p>
        }
        @case ('document') {
          <h1>Verify your identity</h1>
          <p class="muted">For {{ info()?.account }}. You'll take a photo of your ID and a selfie; an administrator compares them.</p>
          <form (submit)="chooseDocument($event, type, country)" novalidate>
            <label for="type">Document</label>
            <select #type id="type" [disabled]="busy()">
              <option value="passport">Passport</option>
              <option value="driver_license">Driver's licence</option>
              <option value="id_card">National ID card</option>
            </select>
            <label for="country">Country that issued it</label>
            <input #country id="country" maxlength="2" placeholder="US" autocapitalize="characters" autocomplete="country" [disabled]="busy()" />
            <p class="hint">Two letters, for example US, GB, IN, CA.</p>
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <div class="actions"><button type="submit" [disabled]="busy()">Continue</button></div>
          </form>
        }
        @case ('photos') {
          @if (current(); as kind) {
            <h1>{{ steps[kind].title }}</h1>
            <p class="muted">{{ steps[kind].hint }}</p>
            <p class="hint">Step {{ stepNumber() }} of {{ required().length }}</p>
            @if (preview(); as url) {
              <img class="id-preview" [src]="url" alt="The last photo you took" />
            }
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <label class="button-like" [class.disabled]="busy()">
              {{ busy() ? 'Uploading…' : steps[kind].button }}
              <input type="file" accept="image/*" [attr.capture]="kind === 'selfie' ? 'user' : 'environment'" hidden
                     [disabled]="busy()" (change)="take($event, kind)" />
            </label>
          } @else {
            <h1>Ready to send</h1>
            <p class="muted">Your photos go to an administrator for review. They are kept encrypted for a limited time, then deleted.</p>
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <div class="actions"><button type="button" (click)="submit()" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Send for review' }}</button></div>
          }
        }
        @case ('done') {
          <h1>Sent</h1>
          <p class="muted">You can close this page. Your account page shows the answer once your ID has been reviewed.</p>
        }
      }
    </main>
  `,
  styles: `
    select { width: 100%; padding: .6rem; font: inherit; border: 1px solid var(--border, #ccc); border-radius: .4rem; margin-bottom: .5rem; }
    .id-preview { display: block; max-width: 100%; max-height: 14rem; margin: 0 auto 1rem; border-radius: .4rem; }
    .button-like { display: block; text-align: center; padding: .75rem 1rem; border-radius: .5rem; background: var(--accent, #2457d6); color: #fff; cursor: pointer; font-weight: 600; }
    .button-like.disabled { opacity: .6; pointer-events: none; }
  `,
})
export class VerifyPage {
  private readonly token = new URLSearchParams(window.location.search).get('s') ?? '';
  protected readonly view = signal<'loading' | 'expired' | 'document' | 'photos' | 'done'>('loading');
  protected readonly info = signal<CaptureInfo | null>(null);
  protected readonly required = signal<Kind[]>([]);
  protected readonly taken = signal<Kind[]>([]);
  protected readonly preview = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly steps = STEPS;
  /** The next photo to take, or null when all are in. */
  protected readonly current = computed(() => this.required().find((k) => !this.taken().includes(k)) ?? null);
  protected readonly stepNumber = computed(() => this.taken().filter((k) => this.required().includes(k)).length + 1);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    if (!this.token) return this.view.set('expired');
    try {
      const info = await apiPost<CaptureInfo>('/identity/capture/info', { s: this.token });
      this.info.set(info);
      this.taken.set(info.photos);
      if (info.required) {
        this.required.set(info.required);
        this.view.set('photos');
      } else {
        this.view.set('document');
      }
    } catch (err) {
      this.handle(err);
    }
  }

  protected async chooseDocument(event: Event, type: HTMLSelectElement, country: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const code = country.value.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) return this.error.set('Enter the two-letter country code, for example US.');
    await this.run(async () => {
      const result = await apiPost<{ required: Kind[] }>('/identity/capture/document', { s: this.token, document_type: type.value, country: code });
      this.required.set(result.required);
      this.view.set('photos');
    });
  }

  protected async take(event: Event, kind: Kind): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await this.run(async () => {
      const image = await shrink(file);
      const result = await apiPost<{ photos: Kind[] }>('/identity/capture/photo', { s: this.token, kind, image });
      this.preview.set(image);
      this.taken.set(result.photos);
    });
  }

  protected async submit(): Promise<void> {
    await this.run(async () => {
      await apiPost('/identity/capture/submit', { s: this.token });
      this.view.set('done');
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (err) {
      this.handle(err);
    } finally {
      this.busy.set(false);
    }
  }

  private handle(err: unknown): void {
    if (err instanceof LoginError && err.data['error'] === 'capture_expired') return this.view.set('expired');
    if (err instanceof LoginError && err.description) return this.error.set(err.description);
    if (this.view() === 'loading') return this.view.set('expired');
    this.error.set("That didn't work. Check your connection and try again.");
  }
}
