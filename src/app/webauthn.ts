/**
 * Converts between the server's JSON (base64url strings) and the ArrayBuffers that
 * navigator.credentials expects. Done by hand so it works in every browser that has passkeys.
 */

export interface CredentialDescriptorJSON {
  type: 'public-key';
  id: string;
  transports?: string[];
}

export interface RequestOptionsJSON {
  challenge: string;
  rpId: string;
  timeout: number;
  userVerification: UserVerificationRequirement;
  allowCredentials: CredentialDescriptorJSON[];
}

export interface CreationOptionsJSON {
  challenge: string;
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: { type: 'public-key'; alg: number }[];
  authenticatorSelection: AuthenticatorSelectionCriteria;
  attestation: AttestationConveyancePreference;
  excludeCredentials: CredentialDescriptorJSON[];
  timeout: number;
  /** WebAuthn hints, e.g. ['security-key', 'client-device'] when a device-bound key is required. */
  hints?: string[];
}

function fromB64url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function toB64url(buffer: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const descriptor = (d: CredentialDescriptorJSON): PublicKeyCredentialDescriptor => ({
  type: d.type,
  id: fromB64url(d.id),
  ...(d.transports ? { transports: d.transports as AuthenticatorTransport[] } : {}),
});

export function passkeysSupported(): boolean {
  return typeof window.PublicKeyCredential === 'function' && typeof navigator.credentials?.get === 'function';
}

/** True when the browser can show passkeys in the email field's autofill. */
export async function autofillSupported(): Promise<boolean> {
  return passkeysSupported() && (await PublicKeyCredential.isConditionalMediationAvailable?.()) === true;
}

export function toRequestOptions(json: RequestOptionsJSON): PublicKeyCredentialRequestOptions {
  return {
    challenge: fromB64url(json.challenge),
    rpId: json.rpId,
    timeout: json.timeout,
    userVerification: json.userVerification,
    allowCredentials: json.allowCredentials.map(descriptor),
  };
}

export function toCreationOptions(json: CreationOptionsJSON): PublicKeyCredentialCreationOptions {
  return {
    challenge: fromB64url(json.challenge),
    rp: json.rp,
    user: { ...json.user, id: fromB64url(json.user.id) },
    pubKeyCredParams: json.pubKeyCredParams,
    authenticatorSelection: json.authenticatorSelection,
    attestation: json.attestation,
    excludeCredentials: json.excludeCredentials.map(descriptor),
    timeout: json.timeout,
    // Browsers that know WebAuthn hints use them to offer a security key first; others ignore the field.
    ...(json.hints ? { hints: json.hints } : {}),
  } as PublicKeyCredentialCreationOptions;
}

/** Serializes a created or retrieved credential in the shape the server verifies. */
export function credentialToJSON(credential: PublicKeyCredential): Record<string, unknown> {
  const r = credential.response;
  const response: Record<string, unknown> = { clientDataJSON: toB64url(r.clientDataJSON) };
  if (r instanceof AuthenticatorAttestationResponse) {
    response['attestationObject'] = toB64url(r.attestationObject);
    response['transports'] = r.getTransports?.() ?? [];
  } else if (r instanceof AuthenticatorAssertionResponse) {
    response['authenticatorData'] = toB64url(r.authenticatorData);
    response['signature'] = toB64url(r.signature);
    response['userHandle'] = r.userHandle ? toB64url(r.userHandle) : null;
  }
  return {
    id: credential.id,
    rawId: toB64url(credential.rawId),
    type: credential.type,
    response,
    authenticatorAttachment: credential.authenticatorAttachment ?? null,
  };
}

/** The user closed the prompt, or it timed out: not an error worth shouting about. */
export function wasCancelled(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError');
}
