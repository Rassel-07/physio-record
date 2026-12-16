import type { ClinicProfile, PatientRecord } from '../types';

const BACKUP_MAGIC = new Uint8Array([0x50, 0x4c, 0x42, 0x4b, 0x31]); // "PLBK1"
const KDF_ITERATIONS = 120_000;
const SALT_LEN = 16;
const IV_LEN = 12;

export interface EncryptedBlob {
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

export interface VaultPayload {
  version: number;
  updatedAtEpochMs: number;
  profile: ClinicProfile;
  patients: PatientRecord[];
}

export interface BackupPayload {
  version: number;
  exportedAtEpochMs: number;
  profile: ClinicProfile;
  patients: PatientRecord[];
}

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2Bits(secret: string, salt: Uint8Array): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(secret);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoded,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: KDF_ITERATIONS,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

async function importAesKeyFromRaw(raw: Uint8Array, extractable: boolean, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(raw),
    { name: 'AES-GCM', length: 256 },
    extractable,
    usages
  );
}

export async function derivePinKey(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const bits = await derivePbkdf2Bits(pin, salt);
  try {
    return await importAesKeyFromRaw(bits, false, ['encrypt', 'decrypt']);
  } finally {
    bits.fill(0);
  }
}

export async function hashPinVerifier(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  return derivePbkdf2Bits(`pin-verify:${pin}`, salt);
}

export async function verifyPin(pin: string, salt: Uint8Array, expectedHash: Uint8Array): Promise<boolean> {
  const actual = await hashPinVerifier(pin, salt);
  const ok = constantTimeEqual(actual, expectedHash);
  actual.fill(0);
  return ok;
}

export async function createDekWithPin(pin: string): Promise<{
  dek: CryptoKey;
  dekRawForBiometric: Uint8Array;
  pinSalt: Uint8Array;
  pinVerifier: Uint8Array;
  wrappedDekByPin: EncryptedBlob;
}> {
  const rawDek = randomBytes(32);
  const pinSalt = randomBytes(SALT_LEN);
  const pinVerifier = await hashPinVerifier(pin, pinSalt);
  const pinKey = await derivePinKey(pin, pinSalt);
  const wrappedDekByPin = await encryptBytes(pinKey, rawDek);
  const dek = await importAesKeyFromRaw(rawDek, false, ['encrypt', 'decrypt']);

  return {
    dek,
    dekRawForBiometric: rawDek,
    pinSalt,
    pinVerifier,
    wrappedDekByPin
  };
}

export async function unwrapDekWithPin(
  pin: string,
  pinSalt: Uint8Array,
  pinVerifier: Uint8Array,
  wrappedDekByPin: EncryptedBlob
): Promise<CryptoKey | null> {
  const ok = await verifyPin(pin, pinSalt, pinVerifier);
  if (!ok) return null;

  const pinKey = await derivePinKey(pin, pinSalt);
  const rawDek = await decryptBytes(pinKey, wrappedDekByPin);
  try {
    return await importAesKeyFromRaw(rawDek, false, ['encrypt', 'decrypt']);
  } finally {
    rawDek.fill(0);
  }
}

export async function wrapDekRaw(wrappingKey: CryptoKey, rawDek: Uint8Array): Promise<EncryptedBlob> {
  return encryptBytes(wrappingKey, rawDek);
}

export async function unwrapDekFromKey(wrappingKey: CryptoKey, wrappedDek: EncryptedBlob): Promise<CryptoKey> {
  const rawDek = await decryptBytes(wrappingKey, wrappedDek);
  try {
    return await importAesKeyFromRaw(rawDek, false, ['encrypt', 'decrypt']);
  } finally {
    rawDek.fill(0);
  }
}

export async function generateNonExtractableWrappingKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBytes(key: CryptoKey, plain: Uint8Array): Promise<EncryptedBlob> {
  const iv = randomBytes(IV_LEN);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plain)
  );
  return { iv, ciphertext: new Uint8Array(cipherBuffer) };
}

export async function decryptBytes(key: CryptoKey, blob: EncryptedBlob): Promise<Uint8Array> {
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(blob.iv) },
    key,
    toArrayBuffer(blob.ciphertext)
  );
  return new Uint8Array(plainBuffer);
}

export async function encryptVaultPayload(dek: CryptoKey, payload: VaultPayload): Promise<EncryptedBlob> {
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  return encryptBytes(dek, encoded);
}

export async function decryptVaultPayload(dek: CryptoKey, blob: EncryptedBlob): Promise<VaultPayload> {
  const plain = await decryptBytes(dek, blob);
  const json = new TextDecoder().decode(plain);
  return JSON.parse(json) as VaultPayload;
}

/**
 * Exports encrypted `.physio` archive compatible with the native PLBK1 format:
 * "PLBK1" (5B) + salt (16B) + IV (12B) + AES-256-GCM ciphertext (PBKDF2 120,000 SHA-256).
 */
export async function exportEncryptedBackup(
  patients: PatientRecord[],
  profile: ClinicProfile,
  passphrase: string
): Promise<Uint8Array> {
  if (passphrase.length < 6) {
    throw new Error('Backup passphrase must be at least 6 characters');
  }
  const payload: BackupPayload = {
    version: 1,
    exportedAtEpochMs: Date.now(),
    profile,
    patients
  };
  const plainBytes = new TextEncoder().encode(JSON.stringify(payload));
  const salt = randomBytes(SALT_LEN);
  const keyBits = await derivePbkdf2Bits(passphrase, salt);
  const aesKey = await importAesKeyFromRaw(keyBits, false, ['encrypt']);
  keyBits.fill(0);

  const encrypted = await encryptBytes(aesKey, plainBytes);
  const result = new Uint8Array(BACKUP_MAGIC.length + SALT_LEN + IV_LEN + encrypted.ciphertext.length);
  let offset = 0;
  result.set(BACKUP_MAGIC, offset);
  offset += BACKUP_MAGIC.length;
  result.set(salt, offset);
  offset += SALT_LEN;
  result.set(encrypted.iv, offset);
  offset += IV_LEN;
  result.set(encrypted.ciphertext, offset);
  return result;
}

export async function importEncryptedBackup(
  encryptedBytes: Uint8Array,
  passphrase: string
): Promise<BackupPayload> {
  if (!passphrase) {
    throw new Error('Backup passphrase is required');
  }
  const minLength = BACKUP_MAGIC.length + SALT_LEN + IV_LEN + 16;
  if (encryptedBytes.length < minLength) {
    throw new Error('Invalid or corrupted backup file');
  }
  const header = encryptedBytes.slice(0, BACKUP_MAGIC.length);
  if (!constantTimeEqual(header, BACKUP_MAGIC)) {
    throw new Error('Unsupported backup file format');
  }

  const salt = encryptedBytes.slice(BACKUP_MAGIC.length, BACKUP_MAGIC.length + SALT_LEN);
  const iv = encryptedBytes.slice(
    BACKUP_MAGIC.length + SALT_LEN,
    BACKUP_MAGIC.length + SALT_LEN + IV_LEN
  );
  const ciphertext = encryptedBytes.slice(BACKUP_MAGIC.length + SALT_LEN + IV_LEN);

  const keyBits = await derivePbkdf2Bits(passphrase, salt);
  const aesKey = await importAesKeyFromRaw(keyBits, false, ['decrypt']);
  keyBits.fill(0);

  const plainBytes = await decryptBytes(aesKey, { iv, ciphertext });
  const parsed = JSON.parse(new TextDecoder().decode(plainBytes)) as BackupPayload;
  if (!parsed || !Array.isArray(parsed.patients)) {
    throw new Error('Invalid backup archive structure');
  }
  return parsed;
}
