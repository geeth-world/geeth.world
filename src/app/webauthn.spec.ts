import { describe, expect, it, vi } from 'vitest';
import { LoginError } from './login-api';
import {
  autofillSupported, credentialToJSON, passkeysSupported, toCreationOptions, toRequestOptions, wasCancelled,
  type CreationOptionsJSON, type RequestOptionsJSON,
} from './webauthn';
import { assertionCredential, attestationCredential, buffer, FakeAssertionResponse, stubWebAuthn } from '../testing/webauthn';

const bytes = (value: BufferSource) => Array.from(new Uint8Array(value instanceof ArrayBuffer ? value : value.buffer));

const REQUEST: RequestOptionsJSON = {
  challenge: '-_-_AQ', // base64url: "-" and "_" instead of "+" and "/", no "=" padding
  rpId: 'geeth.world',
  timeout: 60_000,
  userVerification: 'preferred',
  allowCredentials: [
    { type: 'public-key', id: 'AQID', transports: ['usb', 'nfc'] },
    { type: 'public-key', id: 'BA' },
  ],
};

const CREATION: CreationOptionsJSON = {
  challenge: 'AAEC',
  rp: { id: 'geeth.world', name: 'geeth.world' },
  user: { id: '-_8', name: 'ada@example.com', displayName: 'Ada' },
  pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
  authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  attestation: 'none',
  excludeCredentials: [{ type: 'public-key', id: 'BQ', transports: ['internal'] }],
  timeout: 120_000,
};

describe('toRequestOptions', () => {
  it('decodes the base64url challenge into bytes', () => {
    expect(bytes(toRequestOptions(REQUEST).challenge)).toEqual([0xfb, 0xff, 0xbf, 0x01]);
  });

  it('decodes each allowed credential id and keeps transports only when the server sent them', () => {
    const options = toRequestOptions(REQUEST);
    const [first, second] = options.allowCredentials!;
    expect(bytes(first!.id)).toEqual([1, 2, 3]);
    expect(first!.transports).toEqual(['usb', 'nfc']);
    expect(first!.type).toBe('public-key');
    expect(bytes(second!.id)).toEqual([4]);
    expect('transports' in second!).toBe(false);
  });

  it('passes the relying party, timeout and user verification through', () => {
    expect(toRequestOptions(REQUEST)).toMatchObject({ rpId: 'geeth.world', timeout: 60_000, userVerification: 'preferred' });
  });

  it('copes with an empty allow list (discoverable passkeys)', () => {
    expect(toRequestOptions({ ...REQUEST, allowCredentials: [] }).allowCredentials).toEqual([]);
  });
});

describe('toCreationOptions', () => {
  it('decodes the challenge and the user id, keeping the names', () => {
    const options = toCreationOptions(CREATION);
    expect(bytes(options.challenge)).toEqual([0, 1, 2]);
    expect(bytes(options.user.id)).toEqual([0xfb, 0xff]);
    expect(options.user).toMatchObject({ name: 'ada@example.com', displayName: 'Ada' });
  });

  it('passes the server choices through and decodes the credentials to exclude', () => {
    const options = toCreationOptions(CREATION);
    expect(options).toMatchObject({
      rp: CREATION.rp,
      pubKeyCredParams: CREATION.pubKeyCredParams,
      authenticatorSelection: CREATION.authenticatorSelection,
      attestation: 'none',
      timeout: 120_000,
    });
    expect(bytes(options.excludeCredentials![0]!.id)).toEqual([5]);
    expect(options.excludeCredentials![0]!.transports).toEqual(['internal']);
  });

  it('adds WebAuthn hints only when the server asks for a security key', () => {
    expect('hints' in toCreationOptions(CREATION)).toBe(false);
    const withHints = toCreationOptions({ ...CREATION, hints: ['security-key', 'client-device'] }) as { hints?: string[] };
    expect(withHints.hints).toEqual(['security-key', 'client-device']);
  });
});

describe('passkeysSupported', () => {
  it('is false in a browser without WebAuthn', () => {
    expect(passkeysSupported()).toBe(false);
  });

  it('is true when PublicKeyCredential and navigator.credentials.get both exist', () => {
    stubWebAuthn();
    expect(passkeysSupported()).toBe(true);
  });

  it('is false when navigator.credentials is missing', () => {
    vi.stubGlobal('PublicKeyCredential', class {});
    expect(passkeysSupported()).toBe(false);
  });
});

describe('autofillSupported', () => {
  it('is false without passkeys', async () => {
    expect(await autofillSupported()).toBe(false);
  });

  it('asks the browser whether passkeys can appear in autofill', async () => {
    const webauthn = stubWebAuthn({ autofill: true });
    expect(await autofillSupported()).toBe(true);
    expect(webauthn.isConditionalMediationAvailable).toHaveBeenCalled();
  });

  it('is false when the browser says no', async () => {
    stubWebAuthn({ autofill: false });
    expect(await autofillSupported()).toBe(false);
  });

  it('is false when the browser predates conditional mediation', async () => {
    stubWebAuthn();
    vi.stubGlobal('PublicKeyCredential', class {});
    expect(await autofillSupported()).toBe(false);
  });
});

describe('credentialToJSON', () => {
  it('serializes a new passkey (attestation) with its transports', () => {
    stubWebAuthn();
    expect(credentialToJSON(attestationCredential(['usb', 'nfc'], 'cross-platform'))).toEqual({
      id: 'cred-1',
      rawId: '-_-_',
      type: 'public-key',
      authenticatorAttachment: 'cross-platform',
      response: { clientDataJSON: 'AQID', attestationObject: 'CQk', transports: ['usb', 'nfc'] },
    });
  });

  it('sends no transports when the browser cannot list them', () => {
    stubWebAuthn();
    expect(credentialToJSON(attestationCredential())['response']).toMatchObject({ transports: [] });
  });

  it('serializes a sign-in (assertion) with signature and user handle', () => {
    stubWebAuthn();
    expect(credentialToJSON(assertionCredential())).toEqual({
      id: 'cred-1',
      rawId: '-_-_',
      type: 'public-key',
      authenticatorAttachment: 'platform',
      response: { clientDataJSON: 'AQID', authenticatorData: 'BA', signature: 'BQ', userHandle: 'Bw' },
    });
  });

  it('sends a null user handle when the authenticator gave none', () => {
    stubWebAuthn();
    expect(credentialToJSON(assertionCredential(null))['response']).toMatchObject({ userHandle: null });
  });

  it('sends a null attachment when the browser does not report one', () => {
    stubWebAuthn();
    const credential = { ...assertionCredential(), authenticatorAttachment: undefined } as unknown as PublicKeyCredential;
    expect(credentialToJSON(credential)['authenticatorAttachment']).toBeNull();
  });

  it('encodes bytes as unpadded base64url', () => {
    stubWebAuthn();
    const response = new FakeAssertionResponse(buffer(0xff, 0xfe), buffer(0xfb), buffer(), null);
    const json = credentialToJSON({ ...assertionCredential(), response } as unknown as PublicKeyCredential);
    expect(json['response']).toMatchObject({ clientDataJSON: '__4', authenticatorData: '-w', signature: '' });
  });

  it('keeps only the client data for a response type it does not know', () => {
    stubWebAuthn();
    const credential = { ...assertionCredential(), response: { clientDataJSON: buffer(1) } } as unknown as PublicKeyCredential;
    expect(credentialToJSON(credential)['response']).toEqual({ clientDataJSON: 'AQ' });
  });
});

describe('wasCancelled', () => {
  it('treats a closed or timed-out prompt as a cancel', () => {
    expect(wasCancelled(new DOMException('closed', 'NotAllowedError'))).toBe(true);
    expect(wasCancelled(new DOMException('aborted', 'AbortError'))).toBe(true);
  });

  it('treats anything else as a real failure', () => {
    expect(wasCancelled(new DOMException('already registered', 'InvalidStateError'))).toBe(false);
    expect(wasCancelled(Object.assign(new Error('closed'), { name: 'NotAllowedError' }))).toBe(false);
    expect(wasCancelled(new LoginError('passkey_failed'))).toBe(false);
    expect(wasCancelled(null)).toBe(false);
    expect(wasCancelled('NotAllowedError')).toBe(false);
  });
});
