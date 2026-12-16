import type { BiometricConfig } from '../crypto/biometricAuth';
import type { EncryptedBlob } from '../crypto/vaultCrypto';
import type { ClinicProfile, PatientRecord, ThemeMode } from '../types';
import { MS_PER_DAY, RETENTION_DAYS } from '../types';

const DB_NAME = 'physio_record_vault_v1';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_VAULT = 'vault';
const STORE_PREFS = 'prefs';

export interface AuthMetaRecord {
  pinSalt: Uint8Array;
  pinVerifier: Uint8Array;
  wrappedDekByPin: EncryptedBlob;
  doctorNamePreview: string;
  clinicNamePreview: string;
  biometric: BiometricConfig | null;
}

export interface UserPreferences {
  fontScale: number;
  themeMode: ThemeMode;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
      if (!db.objectStoreNames.contains(STORE_VAULT)) {
        db.createObjectStore(STORE_VAULT);
      }
      if (!db.objectStoreNames.contains(STORE_PREFS)) {
        db.createObjectStore(STORE_PREFS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open local vault database'));
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Read failed'));
  });
}

async function idbPut<T>(storeName: string, key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Write failed'));
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Delete failed'));
  });
}

export async function loadAuthMeta(): Promise<AuthMetaRecord | null> {
  return idbGet<AuthMetaRecord>(STORE_META, 'auth');
}

export async function saveAuthMeta(meta: AuthMetaRecord): Promise<void> {
  return idbPut(STORE_META, 'auth', meta);
}

export async function storeBiometricDeviceKey(key: CryptoKey): Promise<void> {
  return idbPut(STORE_META, 'biometric_device_key', key);
}

export async function loadBiometricDeviceKey(): Promise<CryptoKey | null> {
  return idbGet<CryptoKey>(STORE_META, 'biometric_device_key');
}

export async function clearBiometricDeviceKey(): Promise<void> {
  return idbDelete(STORE_META, 'biometric_device_key');
}

export async function loadEncryptedVaultBlob(): Promise<EncryptedBlob | null> {
  return idbGet<EncryptedBlob>(STORE_VAULT, 'records');
}

export async function saveEncryptedVaultBlob(blob: EncryptedBlob): Promise<void> {
  return idbPut(STORE_VAULT, 'records', blob);
}

export async function loadPreferences(): Promise<UserPreferences> {
  const saved = await idbGet<Partial<UserPreferences>>(STORE_PREFS, 'display');
  return {
    fontScale: typeof saved?.fontScale === 'number' ? saved.fontScale : 1.0,
    themeMode:
      saved?.themeMode === 'light' || saved?.themeMode === 'dark' || saved?.themeMode === 'system'
        ? saved.themeMode
        : 'system'
  };
}

export async function savePreferences(prefs: UserPreferences): Promise<void> {
  return idbPut(STORE_PREFS, 'display', prefs);
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      const already = await navigator.storage.persisted?.();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Non-fatal on restricted contexts
  }
  return false;
}

export function purgeExpiredBinPatients(
  patients: PatientRecord[],
  nowEpochMs: number = Date.now()
): { kept: PatientRecord[]; purgedCount: number } {
  const expiryMs = RETENTION_DAYS * MS_PER_DAY;
  const kept = patients.filter(
    (p) => p.deletedAtEpochMs === null || nowEpochMs - p.deletedAtEpochMs < expiryMs
  );
  return { kept, purgedCount: patients.length - kept.length };
}

export function getDaysRemainingInBin(
  deletedAtEpochMs: number,
  nowEpochMs: number = Date.now()
): number {
  const elapsedDays = Math.floor(Math.max(0, nowEpochMs - deletedAtEpochMs) / MS_PER_DAY);
  return Math.max(0, RETENTION_DAYS - elapsedDays);
}

export function buildEmptyPatient(
  overrides: Partial<PatientRecord> & Pick<PatientRecord, 'fullName' | 'age' | 'sex' | 'condition' | 'treatment'>
): PatientRecord {
  const now = Date.now();
  const id = crypto.randomUUID ? crypto.randomUUID() : `${now}-${Math.random().toString(16).slice(2, 10)}`;
  return {
    id,
    patientNo: overrides.patientNo?.trim() || `PAT-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
    fullName: overrides.fullName.trim(),
    age: overrides.age,
    sex: overrides.sex,
    condition: overrides.condition.trim(),
    treatment: overrides.treatment.trim(),
    refDoctor: overrides.refDoctor?.trim() || '',
    createdAtEpochMs: overrides.createdAtEpochMs ?? now,
    updatedAtEpochMs: overrides.updatedAtEpochMs ?? now,
    deletedAtEpochMs: overrides.deletedAtEpochMs ?? null
  };
}

export function normalizeImportedProfile(
  imported: Partial<ClinicProfile> | undefined,
  fallback: ClinicProfile
): ClinicProfile {
  return {
    doctorName: imported?.doctorName?.trim() || fallback.doctorName,
    clinicName: imported?.clinicName?.trim() || fallback.clinicName,
    clinicSubtitle: imported?.clinicSubtitle?.trim() || fallback.clinicSubtitle,
    clinicAddress1: imported?.clinicAddress1?.trim() || fallback.clinicAddress1,
    clinicAddress2: imported?.clinicAddress2?.trim() || fallback.clinicAddress2,
    clinicPhone: imported?.clinicPhone?.trim() || fallback.clinicPhone
  };
}
