import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { apiPost, LoginError } from './login-api';
import { Frame } from './ui/frame';
import { Icon } from './ui/icon';

type Kind = 'front' | 'back' | 'selfie';
type DocumentType = 'passport' | 'driver_license' | 'id_card';

interface CaptureInfo {
  consented: boolean;
  retention_days: number;
  consent_version: string;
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
  imports: [Frame, Icon],
  template: `
    <app-frame>

      @switch (view()) {
        @case ('loading') {
          @if (error(); as message) {
            <p class="error" role="alert">{{ message }}</p>
          } @else {
            <div class="state"><span class="spinner" aria-hidden="true"></span><p class="muted" role="status">Loading…</p></div>
          }
        }
        @case ('expired') {
          <span class="state-icon warn"><app-icon name="clock" [size]="24" /></span>
          <h1>This link has expired</h1>
          <p class="muted">Start again from your account page: it shows a new QR code.</p>
        }
        @case ('consent') {
          <span class="state-icon"><app-icon name="id" [size]="24" /></span>
          <h1>Before you start</h1>
          <p class="muted">For {{ info()?.account }}. Please read how your ID photos are used.</p>
          <!-- DRAFT wording for Geeth LLC's counsel to review before launch (docs/identity-verification.md).
               Whenever this text changes, change ID_CONSENT_VERSION in the auth server (routes/identity.ts). -->
          <ul class="consent" aria-label="How your ID photos are used">
            <li><strong>Why.</strong> To confirm who you are. Geeth LLC and your project's administrators compare a photo of your ID document and a selfie, and may then confirm your name and date of birth to the apps you sign in to.</li>
            <li><strong>Who sees them.</strong> Only authorised administrators of this project, after a second sign-in step. Every time a photo is opened it is recorded in an audit log.</li>
            <li><strong>How they are stored.</strong> Encrypted. They are not used for anything else.</li>
            <li><strong>How long.</strong> Photos are deleted automatically {{ info()?.retention_days }} days after you send them. If you never send them, they are deleted within about 90 minutes. The result (verified or not, the name and date of birth that were confirmed) is kept for as long as your account exists.</li>
            <li><strong>Deleting them sooner.</strong> Deleting your account deletes your photos and the result at once. You can also stop now: close this page and nothing is sent.</li>
          </ul>
          @if (error(); as message) {
            <p class="error" role="alert">{{ message }}</p>
          }
          <div class="actions"><button type="button" (click)="accept()" [disabled]="busy()">{{ busy() ? 'Saving…' : 'I understand and agree' }}</button></div>
        }
        @case ('document') {
          <span class="state-icon"><app-icon name="id" [size]="24" /></span>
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
            <div class="stepper" aria-hidden="true">
              @for (k of required(); track k; let i = $index) {
                <span [class.done]="i < stepNumber() - 1" [class.current]="i === stepNumber() - 1"></span>
              }
            </div>
            <p class="eyebrow">Step {{ stepNumber() }} of {{ required().length }}</p>
            <h1>{{ steps[kind].title }}</h1>
            <p class="muted">{{ steps[kind].hint }}</p>
            @if (preview(); as url) {
              <img class="id-preview" [src]="url" alt="The last photo you took" />
            }
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <label class="button-like" [class.disabled]="busy()">
              <app-icon name="camera" />
              {{ busy() ? 'Uploading…' : steps[kind].button }}
              <input type="file" accept="image/*" [attr.capture]="kind === 'selfie' ? 'user' : 'environment'" hidden
                     [disabled]="busy()" (change)="take($event, kind)" />
            </label>
          } @else {
            <span class="state-icon ok"><app-icon name="check" [size]="24" /></span>
            <h1>Ready to send</h1>
            <p class="muted">Your photos go to an administrator for review. They are kept encrypted for a limited time, then deleted.</p>
            @if (error(); as message) {
              <p class="error" role="alert">{{ message }}</p>
            }
            <div class="actions"><button type="button" (click)="submit()" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Send for review' }}</button></div>
          }
        }
        @case ('done') {
          <span class="state-icon ok"><app-icon name="check" [size]="24" /></span>
          <h1>Sent</h1>
          <p class="muted">You can close this page. Your account page shows the answer once your ID has been reviewed.</p>
        }
      }
    </app-frame>
  `,
})
export class VerifyPage {
  private readonly token = new URLSearchParams(window.location.search).get('s') ?? '';
  protected readonly view = signal<'loading' | 'expired' | 'consent' | 'document' | 'photos' | 'done'>('loading');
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
      if (!info.consented) {
        this.view.set('consent');
      } else if (info.required) {
        this.required.set(info.required);
        this.view.set('photos');
      } else {
        this.view.set('document');
      }
    } catch (err) {
      this.handle(err);
    }
  }

  protected async accept(): Promise<void> {
    const version = this.info()?.consent_version;
    await this.run(async () => {
      await apiPost('/identity/capture/consent', { s: this.token, version });
      this.view.set(this.required().length ? 'photos' : 'document');
    });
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
