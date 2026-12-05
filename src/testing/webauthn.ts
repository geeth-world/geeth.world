/**
 * jsdom has no WebAuthn. stubWebAuthn() adds, for one test, what the page looks for:
 * PublicKeyCredential, navigator.credentials.get/create and the two authenticator response
 * classes credentialToJSON tells apart. The globals are undone by src/test-setup.ts and
 * navigator.credentials when the test finishes.
 */
import { onTestFinished, vi } from 'vitest';

export const buffer = (...values: number[]): ArrayBuffer => new Uint8Array(values).buffer;

export class FakeAttestationResponse {
  constructor(
    readonly clientDataJSON: ArrayBuffer,
    readonly attestationObject: ArrayBuffer,
    readonly getTransports?: () => string[],
  ) {}
}

export class FakeAssertionResponse {
  constructor(
    readonly clientDataJSON: ArrayBuffer,
    readonly authenticatorData: ArrayBuffer,
    readonly signature: ArrayBuffer,
    readonly userHandle: ArrayBuffer | null,
  ) {}
}

type CredentialCall = (options?: CredentialRequestOptions & CredentialCreationOptions) => Promise<Credential | null>;

export function stubWebAuthn({ autofill = false }: { autofill?: boolean } = {}) {
  const get = vi.fn<CredentialCall>(async () => null);
  const create = vi.fn<CredentialCall>(async () => null);
  const isConditionalMediationAvailable = vi.fn(async () => autofill);
  class PublicKeyCredential {
    static isConditionalMediationAvailable = isConditionalMediationAvailable;
  }
  vi.stubGlobal('PublicKeyCredential', PublicKeyCredential);
  vi.stubGlobal('AuthenticatorAttestationResponse', FakeAttestationResponse);
  vi.stubGlobal('AuthenticatorAssertionResponse', FakeAssertionResponse);
  Object.defineProperty(navigator, 'credentials', { value: { get, create }, configurable: true });
  onTestFinished(() => {
    delete (navigator as { credentials?: unknown }).credentials;
  });
  return { get, create, isConditionalMediationAvailable };
}

function credential(response: object, attachment: string | undefined = 'platform'): PublicKeyCredential {
  return { id: 'cred-1', rawId: buffer(0xfb, 0xff, 0xbf), type: 'public-key', response, authenticatorAttachment: attachment } as unknown as PublicKeyCredential;
}

/** What navigator.credentials.get resolves with when someone uses a passkey. */
export const assertionCredential = (userHandle: ArrayBuffer | null = buffer(7)) =>
  credential(new FakeAssertionResponse(buffer(1, 2, 3), buffer(4), buffer(5), userHandle));

/** What navigator.credentials.create resolves with when someone adds a passkey. */
export const attestationCredential = (transports?: string[], attachment?: string) =>
  credential(new FakeAttestationResponse(buffer(1, 2, 3), buffer(9, 9), transports ? () => transports : undefined), attachment);

/** The page's JSON for those credentials, as the server receives it. */
export const ASSERTION_JSON = {
  id: 'cred-1', rawId: '-_-_', type: 'public-key', authenticatorAttachment: 'platform',
  response: { clientDataJSON: 'AQID', authenticatorData: 'BA', signature: 'BQ', userHandle: 'Bw' },
};
