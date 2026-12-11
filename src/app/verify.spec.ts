import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { VerifyPage } from './verify';
import { fail, fakeApi, held, offline, ok } from '../testing/fake-api';

const INFO = { consented: true, retention_days: 90, consent_version: 'v1', account: 'ada@example.com', document_type: null, country: null, photos: [], required: null };
const JPEG = 'jpeg-bytes';
const JPEG_URL = `data:image/jpeg;base64,${btoa(JPEG)}`;

async function render(link: string | null = 'link-1') {
  history.replaceState(null, '', link === null ? '/verify' : `/verify?s=${link}`);
  const fixture = TestBed.createComponent(VerifyPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, text: () => el.textContent!.replace(/\s+/g, ' ') };
}

/**
 * jsdom cannot decode or draw images: createImageBitmap is missing and a canvas has no 2D
 * context. These stand-ins report the photo's size and "encode" it to a fixed JPEG.
 */
function stubCamera({ width = 3200, height = 2400, encodes = true } = {}) {
  const close = vi.fn();
  const createImageBitmap = vi.fn(async (_file: File) => ({ width, height, close }));
  vi.stubGlobal('createImageBitmap', createImageBitmap);
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ drawImage })) as never);
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => {
    setTimeout(() => callback(encodes ? new Blob([JPEG], { type: 'image/jpeg' }) : null));
  });
  return { createImageBitmap, close, drawImage, toBlob };
}

/** Picks a photo in the page's file input, as the phone's camera would. */
function takePhoto(el: HTMLElement, file: File | null = new File(['raw'], 'photo.jpg', { type: 'image/jpeg' })) {
  const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', { value: file ? [file] : [], configurable: true });
  input.dispatchEvent(new Event('change'));
  return input;
}

const button = (el: HTMLElement, label: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!;

describe('VerifyPage', () => {
  describe('opening the link', () => {
    it('says the link has expired when it has no token, without calling the server', async () => {
      const api = fakeApi();
      const { el } = await render(null);
      expect(el.querySelector('h1')!.textContent).toBe('This link has expired');
      expect(api.requests).toEqual([]);
    });

    it('shows "Loading…" until the server answers', async () => {
      const info = held(ok(INFO));
      fakeApi({ 'POST /identity/capture/info': info.route });
      const { fixture, el } = await render();
      expect(el.querySelector('[role="status"]')!.textContent).toBe('Loading…');
      info.release();
      await vi.waitFor(() => expect(el.querySelector('h1')?.textContent).toBe('Verify your identity'));
      await fixture.whenStable();
    });

    it('asks for the document first', async () => {
      const api = fakeApi({ 'POST /identity/capture/info': ok(INFO) });
      const { el, text } = await render();
      expect(api.requests[0]!.body).toEqual({ s: 'link-1' });
      expect(el.querySelector('h1')!.textContent).toBe('Verify your identity');
      expect(text()).toContain('For ada@example.com.');
      expect([...el.querySelectorAll('option')].map((o) => o.value)).toEqual(['passport', 'driver_license', 'id_card']);
    });

    it('shows the consent screen first (purpose, who sees, retention, deletion) and takes nothing until it is accepted', async () => {
      const api = fakeApi({ 'POST /identity/capture/info': ok({ ...INFO, consented: false, retention_days: 30 }), 'POST /identity/capture/consent': ok({ consented: true }) });
      const { fixture, el, text } = await render();
      expect(el.querySelector('h1')!.textContent).toBe('Before you start');
      expect(text()).toContain('deleted automatically 30 days after you send them');
      expect(text()).toContain('Deleting your account deletes your photos');
      expect(el.querySelector('#type')).toBeNull();
      button(el, 'I understand and agree').click();
      await vi.waitFor(() => expect(el.querySelector('h1')?.textContent).toBe('Verify your identity'));
      await fixture.whenStable();
      expect(api.sent('POST /identity/capture/consent')[0]!.body).toEqual({ s: 'link-1', version: 'v1' });
    });

    it('picks up where the person left off', async () => {
      fakeApi({ 'POST /identity/capture/info': ok({ ...INFO, document_type: 'id_card', country: 'GB', photos: ['front'], required: ['front', 'back', 'selfie'] }) });
      const { el, text } = await render();
      expect(el.querySelector('h1')!.textContent).toBe('Back of your ID');
      expect(text()).toContain('Step 2 of 3');
    });

    it('says the link has expired when the server says so', async () => {
      fakeApi({ 'POST /identity/capture/info': fail(410, 'capture_expired') });
      const { el } = await render();
      expect(el.querySelector('h1')!.textContent).toBe('This link has expired');
    });

    it('says the link has expired when it cannot be opened at all', async () => {
      fakeApi({ 'POST /identity/capture/info': offline });
      const { el } = await render();
      expect(el.querySelector('h1')!.textContent).toBe('This link has expired');
    });

    it('shows the server explanation instead of "Loading…" when the link cannot be opened', async () => {
      fakeApi({ 'POST /identity/capture/info': fail(429, 'rate_limited', { error_description: 'Too many tries. Wait a minute.' }) });
      const { el } = await render();
      expect(el.querySelector('[role="status"]')).toBeNull();
      expect(el.querySelector('[role="alert"]')!.textContent).toBe('Too many tries. Wait a minute.');
    });
  });

  describe('choosing the document', () => {
    async function documentStep() {
      const api = fakeApi({ 'POST /identity/capture/info': ok(INFO) });
      const page = await render();
      const select = page.el.querySelector<HTMLSelectElement>('#type')!;
      const country = page.el.querySelector<HTMLInputElement>('#country')!;
      return { ...page, api, select, country };
    }

    it('sends the document type and the country, in capitals', async () => {
      const { fixture, el, text, api, select, country } = await documentStep();
      api.on('POST /identity/capture/document', ok({ required: ['front', 'back', 'selfie'] }));
      select.value = 'driver_license';
      country.value = ' gb ';
      button(el, 'Continue').click();
      await fixture.whenStable();

      expect(api.sent('POST /identity/capture/document')[0]!.body).toEqual({ s: 'link-1', document_type: 'driver_license', country: 'GB' });
      expect(el.querySelector('h1')!.textContent).toBe('Front of your ID');
      expect(text()).toContain('Step 1 of 3');
    });

    it.each(['', 'U', 'USA', '1A', 'é!'])('refuses %j as a country code without calling the server', async (value) => {
      const { fixture, el, api, country } = await documentStep();
      country.value = value;
      button(el, 'Continue').click();
      await fixture.whenStable();
      expect(el.querySelector('[role="alert"]')!.textContent).toBe('Enter the two-letter country code, for example US.');
      expect(api.requests).toHaveLength(1);
    });

    it('disables the form while it sends', async () => {
      const { fixture, el, api, country } = await documentStep();
      const reply = held(ok({ required: ['front', 'selfie'] }));
      api.on('POST /identity/capture/document', reply.route);
      country.value = 'US';
      button(el, 'Continue').click();
      await fixture.whenStable();
      expect(button(el, 'Continue').disabled).toBe(true);
      expect(el.querySelector<HTMLSelectElement>('#type')!.disabled).toBe(true);

      reply.release();
      await vi.waitFor(() => expect(el.querySelector('h1')!.textContent).toBe('Front of your ID'));
      await fixture.whenStable();
    });

    it('shows the server explanation when the choice is refused', async () => {
      const { fixture, el, api, country } = await documentStep();
      api.on('POST /identity/capture/document', fail(400, 'invalid_request', { error_description: 'That country is not supported yet.' }));
      country.value = 'AQ';
      button(el, 'Continue').click();
      await fixture.whenStable();
      expect(el.querySelector('[role="alert"]')!.textContent).toBe('That country is not supported yet.');
      expect(el.querySelector('h1')!.textContent).toBe('Verify your identity');
    });

    it('asks to check the connection when the request fails without an explanation', async () => {
      const { fixture, el, api, country } = await documentStep();
      api.on('POST /identity/capture/document', offline);
      country.value = 'US';
      button(el, 'Continue').click();
      await fixture.whenStable();
      expect(el.querySelector('[role="alert"]')!.textContent).toBe("That didn't work. Check your connection and try again.");
    });

    it('moves to the expired page when the link runs out meanwhile', async () => {
      const { fixture, el, api, country } = await documentStep();
      api.on('POST /identity/capture/document', fail(410, 'capture_expired'));
      country.value = 'US';
      button(el, 'Continue').click();
      await fixture.whenStable();
      expect(el.querySelector('h1')!.textContent).toBe('This link has expired');
    });
  });

  describe('taking photos', () => {
    async function photoStep(photos: string[] = [], required = ['front', 'back', 'selfie']) {
      const api = fakeApi({ 'POST /identity/capture/info': ok({ ...INFO, document_type: 'id_card', country: 'US', photos, required }) });
      return { ...(await render()), api };
    }

    it('opens the back camera for the ID and the front camera for the selfie', async () => {
      const { el } = await photoStep();
      expect(el.querySelector('input[type="file"]')!.getAttribute('capture')).toBe('environment');
      expect(el.querySelector('input[type="file"]')!.getAttribute('accept')).toBe('image/*');

      const selfie = await photoStep(['front', 'back']);
      expect(selfie.el.querySelector('h1')!.textContent).toBe('A selfie');
      expect(selfie.el.querySelector('input[type="file"]')!.getAttribute('capture')).toBe('user');
    });

    it('shrinks the photo, uploads it as a JPEG and moves to the next step', async () => {
      const camera = stubCamera();
      const { fixture, el, text, api } = await photoStep();
      api.on('POST /identity/capture/photo', ok({ photos: ['front'] }));
      const file = new File(['raw'], 'photo.jpg', { type: 'image/jpeg' });
      const input = takePhoto(el, file);
      await vi.waitFor(() => expect(api.sent('POST /identity/capture/photo')).toHaveLength(1));
      await fixture.whenStable();

      expect(camera.createImageBitmap).toHaveBeenCalledWith(file);
      expect(camera.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 1200);
      expect(camera.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.85);
      expect(camera.close).toHaveBeenCalled();
      expect(api.sent('POST /identity/capture/photo')[0]!.body).toEqual({ s: 'link-1', kind: 'front', image: JPEG_URL });
      expect(input.value).toBe('');
      expect(el.querySelector('h1')!.textContent).toBe('Back of your ID');
      expect(text()).toContain('Step 2 of 3');
      expect(el.querySelector<HTMLImageElement>('img.id-preview')!.src).toBe(JPEG_URL);
    });

    it('shrinks portrait photos by their height and leaves small photos alone', async () => {
      const tall = stubCamera({ width: 1000, height: 4000 });
      const { fixture, el, api } = await photoStep();
      api.on('POST /identity/capture/photo', ok({ photos: [] }));
      takePhoto(el);
      await vi.waitFor(() => expect(tall.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 400, 1600));
      await vi.waitFor(() => expect(api.sent('POST /identity/capture/photo')).toHaveLength(1));
      await fixture.whenStable();

      const small = stubCamera({ width: 800, height: 600 });
      takePhoto(el);
      await vi.waitFor(() => expect(small.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 600));
      await vi.waitFor(() => expect(api.sent('POST /identity/capture/photo')).toHaveLength(2));
      await fixture.whenStable();
    });

    it('shows "Uploading…" while the photo is on its way', async () => {
      stubCamera();
      const { fixture, el, api } = await photoStep();
      const reply = held(ok({ photos: ['front'] }));
      api.on('POST /identity/capture/photo', reply.route);
      takePhoto(el);
      await vi.waitFor(() => expect(api.sent('POST /identity/capture/photo')).toHaveLength(1));
      await fixture.whenStable();
      expect(el.querySelector('label.button-like')!.textContent!.trim()).toBe('Uploading…');
      expect(el.querySelector('label.button-like')!.classList).toContain('disabled');
      expect(el.querySelector<HTMLInputElement>('input[type="file"]')!.disabled).toBe(true);

      reply.release();
      await vi.waitFor(() => expect(el.querySelector('h1')!.textContent).toBe('Back of your ID'));
      await fixture.whenStable();
    });

    it('does nothing when the camera is closed without a photo', async () => {
      const camera = stubCamera();
      const { fixture, el, api } = await photoStep();
      takePhoto(el, null);
      await fixture.whenStable();
      expect(camera.createImageBitmap).not.toHaveBeenCalled();
      expect(api.requests).toHaveLength(1);
    });

    it('asks to try again when the photo cannot be encoded', async () => {
      stubCamera({ encodes: false });
      const { fixture, el, api } = await photoStep();
      takePhoto(el);
      await vi.waitFor(() => expect(el.querySelector('[role="alert"]')).not.toBeNull());
      await fixture.whenStable();
      expect(el.querySelector('[role="alert"]')!.textContent).toBe("That didn't work. Check your connection and try again.");
      expect(api.requests).toHaveLength(1);
      expect(el.querySelector('h1')!.textContent).toBe('Front of your ID');
    });

    it('shows the server explanation when a photo is refused', async () => {
      stubCamera();
      const { fixture, el, api } = await photoStep();
      api.on('POST /identity/capture/photo', fail(400, 'invalid_image', { error_description: 'The photo is too dark.' }));
      takePhoto(el);
      await vi.waitFor(() => expect(el.querySelector('[role="alert"]')).not.toBeNull());
      await fixture.whenStable();
      expect(el.querySelector('[role="alert"]')!.textContent).toBe('The photo is too dark.');
      expect(el.querySelector('img.id-preview')).toBeNull();
    });
  });

  describe('sending for review', () => {
    async function readyStep() {
      const api = fakeApi({ 'POST /identity/capture/info': ok({ ...INFO, photos: ['front', 'selfie'], required: ['front', 'selfie'] }) });
      return { ...(await render()), api };
    }

    it('offers to send once every photo is in', async () => {
      const { el } = await readyStep();
      expect(el.querySelector('h1')!.textContent).toBe('Ready to send');
      expect(el.querySelector('input[type="file"]')).toBeNull();
    });

    it('sends the photos and says they were sent', async () => {
      const { fixture, el, api } = await readyStep();
      api.on('POST /identity/capture/submit', ok());
      button(el, 'Send for review').click();
      await fixture.whenStable();
      expect(api.sent('POST /identity/capture/submit')[0]!.body).toEqual({ s: 'link-1' });
      expect(el.querySelector('h1')!.textContent).toBe('Sent');
    });

    it('shows "Sending…" and ignores a second tap while it sends', async () => {
      const { fixture, el, api } = await readyStep();
      const reply = held(ok());
      api.on('POST /identity/capture/submit', reply.route);
      const send = button(el, 'Send for review');
      send.click();
      await fixture.whenStable();
      expect(send.textContent!.trim()).toBe('Sending…');
      expect(send.disabled).toBe(true);
      (fixture.componentInstance as unknown as { submit(): Promise<void> }).submit(); // a second tap that got through
      reply.release();
      await vi.waitFor(() => expect(el.querySelector('h1')!.textContent).toBe('Sent'));
      await fixture.whenStable();
      expect(api.sent('POST /identity/capture/submit')).toHaveLength(1);
    });

    it('keeps the photos and shows an error when sending fails', async () => {
      const { fixture, el, api } = await readyStep();
      api.on('POST /identity/capture/submit', offline);
      button(el, 'Send for review').click();
      await fixture.whenStable();
      expect(el.querySelector('h1')!.textContent).toBe('Ready to send');
      expect(el.querySelector('[role="alert"]')!.textContent).toBe("That didn't work. Check your connection and try again.");
      expect(button(el, 'Send for review').disabled).toBe(false);
    });
  });
});
