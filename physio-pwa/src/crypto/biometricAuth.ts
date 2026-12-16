import {
  generateNonExtractableWrappingKey,
  randomBytes,
  unwrapDekFromKey,
  wrapDekRaw,
  type EncryptedBlob
} from './vaultCrypto';

export interface BiometricAvailability {
  supported: boolean;
  label: string;
}

export interface BiometricConfig {
  credentialId: Uint8Array;
  publicKeySpki: Uint8Array | null;
  publicKeyAlg: number;
  prfSalt: Uint8Array;
  mode: 'prf' | 'assertion';
  wrappedDek: EncryptedBlob;
}

const RP_NAME = 'PhysioRecord';

function toBufferSource(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function detectBiometricLabel(): string {
  if (typeof navigator === 'undefined') return 'Biometric Unlock';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod|macintosh/.test(ua)) {
    return 'Face ID / Touch ID';
  }
  if (/android/.test(ua)) {
    return 'Fingerprint / Biometrics';
  }
  return 'Device Biometrics';
}

export async function checkBiometricAvailability(): Promise<BiometricAvailability> {
  const label = detectBiometricLabel();
  if (
    typeof window === 'undefined' ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !window.isSecureContext
  ) {
    return { supported: false, label };
  }
  const host = window.location.hostname;
  const isIpLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
  if (!host || isIpLiteral) {
    return { supported: false, label };
  }
  try {
    const uvpa = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    return { supported: uvpa, label };
  } catch {
    return { supported: false, label };
  }
}

async function derivePrfAesKey(prfOutput: ArrayBuffer): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey('raw', prfOutput, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: new TextEncoder().encode('physiorecord-biometric-dek-v1')
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Enrolls device platform biometrics (Android Fingerprint / iOS Face ID or Touch ID)
 * via WebAuthn with `userVerification: "required"`. Uses WebAuthn PRF hardware key
 * material when supported, or verifies ECDSA/RSA WebAuthn assertions paired with a
 * non-extractable CryptoKey held in origin storage.
 */
export async function enrollBiometricUnlock(
  doctorName: string,
  dekRaw: Uint8Array,
  storeDeviceKey: (key: CryptoKey) => Promise<void>
): Promise<BiometricConfig> {
  const availability = await checkBiometricAvailability();
  if (!availability.supported) {
    throw new Error('Platform biometrics are not available in this browser or context.');
  }

  const challenge = randomBytes(32);
  const userId = randomBytes(16);
  const prfSalt = randomBytes(32);

  const rpId = window.location.hostname || 'localhost';
  const createOptions: PublicKeyCredentialCreationOptions & {
    extensions?: Record<string, unknown>;
  } = {
    challenge: toBufferSource(challenge),
    rp: {
      name: RP_NAME,
      id: rpId
    },
    user: {
      id: toBufferSource(userId),
      name: doctorName.trim() || 'Doctor',
      displayName: doctorName.trim() || 'Doctor'
    },
    pubKeyCredParams: [
      { type: 'public-key', alg: -7 }, // ES256 (standard on iOS & Android)
      { type: 'public-key', alg: -257 } // RS256 fallback
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: 'required'
    },
    timeout: 60_000,
    attestation: 'none',
    extensions: {
      prf: {
        eval: {
          first: toBufferSource(prfSalt)
        }
      }
    } as AuthenticationExtensionsClientInputs & Record<string, unknown>
  };

  const credential = (await navigator.credentials.create({
    publicKey: createOptions
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric registration was cancelled.');
  }

  const response = credential.response as AuthenticatorAttestationResponse & {
    getPublicKey?: () => ArrayBuffer | null;
    getPublicKeyAlgorithm?: () => number;
  };

  const spkiBuffer = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
  const publicKeySpki = spkiBuffer ? new Uint8Array(spkiBuffer) : null;
  const publicKeyAlg =
    typeof response.getPublicKeyAlgorithm === 'function' ? response.getPublicKeyAlgorithm() : -7;

  const extResults = (credential.getClientExtensionResults?.() ?? {}) as {
    prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } };
  };

  const credentialId = new Uint8Array(credential.rawId);

  if (extResults.prf?.results?.first) {
    const prfKey = await derivePrfAesKey(extResults.prf.results.first);
    const wrappedDek = await wrapDekRaw(prfKey, dekRaw);
    return {
      credentialId,
      publicKeySpki,
      publicKeyAlg,
      prfSalt,
      mode: 'prf',
      wrappedDek
    };
  }

  // Fallback for iOS/Android WebAuthn browsers without PRF output:
  // store a non-extractable AES-GCM key locally and gate DEK unwrapping behind
  // OS user-verified WebAuthn signature assertion.
  const deviceKey = await generateNonExtractableWrappingKey();
  await storeDeviceKey(deviceKey);
  const wrappedDek = await wrapDekRaw(deviceKey, dekRaw);

  return {
    credentialId,
    publicKeySpki,
    publicKeyAlg,
    prfSalt,
    mode: 'assertion',
    wrappedDek
  };
}

/** Convert ASN.1 DER ECDSA signature to WebCrypto IEEE P1363 raw (r || s) 64-byte format */
function derSigToRawP1363(derBytes: Uint8Array): Uint8Array {
  if (derBytes.length < 8 || derBytes[0] !== 0x30) {
    return derBytes;
  }
  let offset = 2;
  if (derBytes[1] & 0x80) {
    offset = 2 + (derBytes[1] & 0x7f);
  }
  if (derBytes[offset] !== 0x02) return derBytes;
  const rLen = derBytes[offset + 1];
  const rBytes = derBytes.slice(offset + 2, offset + 2 + rLen);
  offset = offset + 2 + rLen;
  if (derBytes[offset] !== 0x02) return derBytes;
  const sLen = derBytes[offset + 1];
  const sBytes = derBytes.slice(offset + 2, offset + 2 + sLen);

  const out = new Uint8Array(64);
  const rTrim = rBytes.length > 32 ? rBytes.slice(rBytes.length - 32) : rBytes;
  const sTrim = sBytes.length > 32 ? sBytes.slice(sBytes.length - 32) : sBytes;
  out.set(rTrim, 32 - rTrim.length);
  out.set(sTrim, 64 - sTrim.length);
  return out;
}

async function verifyAssertionSignature(
  config: BiometricConfig,
  assertion: AuthenticatorAssertionResponse,
  expectedChallenge: Uint8Array
): Promise<void> {
  const clientDataBytes = new Uint8Array(assertion.clientDataJSON);
  const clientData = JSON.parse(new TextDecoder().decode(clientDataBytes)) as {
    type?: string;
    challenge?: string;
  };
  if (clientData.type !== 'webauthn.get') {
    throw new Error('Invalid biometric authentication type.');
  }
  const expectedB64 = bytesToBase64Url(expectedChallenge);
  if (clientData.challenge !== expectedB64) {
    throw new Error('Biometric challenge mismatch.');
  }

  if (!config.publicKeySpki) return;

  const authData = new Uint8Array(assertion.authenticatorData);
  // Check UP (bit 0) and UV (bit 2) flags in authenticatorData byte 32
  if (authData.length < 37 || (authData[32] & 0x01) === 0 || (authData[32] & 0x04) === 0) {
    throw new Error('User biometric verification flag was not asserted by device.');
  }

  const clientHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', toBufferSource(clientDataBytes))
  );
  const signedPayload = new Uint8Array(authData.length + clientHash.length);
  signedPayload.set(authData, 0);
  signedPayload.set(clientHash, authData.length);

  const sigBytes = new Uint8Array(assertion.signature);

  if (config.publicKeyAlg === -7) {
    const pubKey = await crypto.subtle.importKey(
      'spki',
      toBufferSource(config.publicKeySpki),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const rawSig = derSigToRawP1363(sigBytes);
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pubKey,
      toBufferSource(rawSig),
      toBufferSource(signedPayload)
    );
    if (!valid) throw new Error('Biometric signature verification failed.');
  } else if (config.publicKeyAlg === -257) {
    const pubKey = await crypto.subtle.importKey(
      'spki',
      toBufferSource(config.publicKeySpki),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      pubKey,
      toBufferSource(sigBytes),
      toBufferSource(signedPayload)
    );
    if (!valid) throw new Error('Biometric signature verification failed.');
  }
}

export async function unlockWithBiometrics(
  config: BiometricConfig,
  loadDeviceKey: () => Promise<CryptoKey | null>,
  signal?: AbortSignal
): Promise<CryptoKey> {
  const challenge = randomBytes(32);
  const rpId = window.location.hostname || 'localhost';

  const getOptions: PublicKeyCredentialRequestOptions & {
    extensions?: Record<string, unknown>;
  } = {
    challenge: toBufferSource(challenge),
    rpId,
    allowCredentials: [
      {
        id: toBufferSource(config.credentialId),
        type: 'public-key',
        transports: ['internal']
      }
    ],
    userVerification: 'required',
    timeout: 60_000,
    extensions:
      config.mode === 'prf'
        ? ({
            prf: {
              eval: {
                first: toBufferSource(config.prfSalt)
              }
            }
          } as AuthenticationExtensionsClientInputs & Record<string, unknown>)
        : undefined
  };

  const credential = (await navigator.credentials.get({
    publicKey: getOptions,
    signal
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric prompt was cancelled.');
  }

  const assertion = credential.response as AuthenticatorAssertionResponse;
  await verifyAssertionSignature(config, assertion, challenge);

  if (config.mode === 'prf') {
    const extResults = (credential.getClientExtensionResults?.() ?? {}) as {
      prf?: { results?: { first?: ArrayBuffer } };
    };
    const prfOutput = extResults.prf?.results?.first;
    if (!prfOutput) {
      throw new Error('Device did not return biometric key material. Use your PIN to unlock.');
    }
    const prfKey = await derivePrfAesKey(prfOutput);
    return unwrapDekFromKey(prfKey, config.wrappedDek);
  }

  const deviceKey = await loadDeviceKey();
  if (!deviceKey) {
    throw new Error('Biometric key missing on device. Unlock with PIN and re-enable biometrics.');
  }
  return unwrapDekFromKey(deviceKey, config.wrappedDek);
}
