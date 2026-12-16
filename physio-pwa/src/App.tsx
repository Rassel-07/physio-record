import React, { useCallback, useEffect, useState } from 'react';
import { Lock, RefreshCw, Settings, Trash2, Users } from 'lucide-react';
import { BinView } from './components/BinView';
import { ClinicLogo } from './components/ClinicLogo';
import { LockScreen } from './components/LockScreen';
import { PatientDetail } from './components/PatientDetail';
import { PatientDirectory } from './components/PatientDirectory';
import { PatientFormSheet } from './components/PatientFormSheet';
import { SettingsView } from './components/SettingsView';
import {
  checkBiometricAvailability,
  enrollBiometricUnlock,
  unlockWithBiometrics,
  type BiometricAvailability
} from './crypto/biometricAuth';
import {
  createDekWithPin,
  decryptBytes,
  decryptVaultPayload,
  derivePinKey,
  encryptBytes,
  encryptVaultPayload,
  exportEncryptedBackup,
  hashPinVerifier,
  importEncryptedBackup,
  randomBytes,
  unwrapDekWithPin,
  verifyPin
} from './crypto/vaultCrypto';
import {
  buildEmptyPatient,
  clearBiometricDeviceKey,
  loadAuthMeta,
  loadBiometricDeviceKey,
  loadEncryptedVaultBlob,
  loadPreferences,
  normalizeImportedProfile,
  purgeExpiredBinPatients,
  requestPersistentStorage,
  saveAuthMeta,
  saveEncryptedVaultBlob,
  savePreferences,
  storeBiometricDeviceKey,
  type AuthMetaRecord
} from './storage/vaultDb';
import type { ClinicProfile, PatientRecord, PatientSex, ThemeMode } from './types';
import { DEFAULT_CLINIC_PROFILE } from './types';
import { formatDateDDMMYYYY } from './utils/numberToWords';

type NavTab = 'patients' | 'bin' | 'settings';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const App: React.FC = () => {
  const [booting, setBooting] = useState(true);
  const [authMeta, setAuthMeta] = useState<AuthMetaRecord | null>(null);
  const [dek, setDek] = useState<CryptoKey | null>(null);

  const [profile, setProfile] = useState<ClinicProfile>(DEFAULT_CLINIC_PROFILE);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [activeTab, setActiveTab] = useState<NavTab>('patients');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [editingPatient, setEditingPatient] = useState<PatientRecord | null | undefined>(undefined);

  const [fontScale, setFontScale] = useState(1.0);
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const [biometricAvailability, setBiometricAvailability] = useState<BiometricAvailability>({
    supported: false,
    label: 'Biometrics'
  });
  const [storagePersisted, setStoragePersisted] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [isDesktopSplit, setIsDesktopSplit] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : false
  );
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply responsive breakpoint watcher
  useEffect(() => {
    const onResize = () => setIsDesktopSplit(window.innerWidth >= 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Apply root font scaling + light/dark theme reliably across iOS & Android
  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale));
  }, [fontScale]);

  useEffect(() => {
    const applyTheme = () => {
      const darkPreferred = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const effective =
        themeMode === 'system' ? (darkPreferred ? 'dark' : 'light') : themeMode;
      document.documentElement.setAttribute('data-theme', effective);
    };
    applyTheme();
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', applyTheme);
    return () => mq?.removeEventListener?.('change', applyTheme);
  }, [themeMode]);

  // Boot sequence: load preferences, auth metadata, biometrics, persistent storage & SW updates
  useEffect(() => {
    let active = true;
    (async () => {
      const [prefs, meta, bioAvail, persisted] = await Promise.all([
        loadPreferences(),
        loadAuthMeta(),
        checkBiometricAvailability(),
        requestPersistentStorage()
      ]);
      if (!active) return;
      setFontScale(prefs.fontScale);
      setThemeMode(prefs.themeMode);
      setAuthMeta(meta);
      setBiometricAvailability(bioAvail);
      setStoragePersisted(persisted);
      setBooting(false);
    })();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    const onSwUpdate = (e: Event) => {
      const worker = (e as CustomEvent<ServiceWorker>).detail;
      if (worker) setWaitingWorker(worker);
    };
    window.addEventListener('physio-sw-update', onSwUpdate);

    return () => {
      active = false;
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('physio-sw-update', onSwUpdate);
    };
  }, []);

  const persistVault = useCallback(
    async (activeDek: CryptoKey, nextPatients: PatientRecord[], nextProfile: ClinicProfile) => {
      const { kept } = purgeExpiredBinPatients(nextPatients);
      const blob = await encryptVaultPayload(activeDek, {
        version: 1,
        updatedAtEpochMs: Date.now(),
        profile: nextProfile,
        patients: kept
      });
      await saveEncryptedVaultBlob(blob);
      setPatients(kept);
      setProfile(nextProfile);
    },
    []
  );

  const openVaultWithDek = useCallback(async (activeDek: CryptoKey) => {
    const blob = await loadEncryptedVaultBlob();
    if (!blob) {
      setPatients([]);
      setDek(activeDek);
      return;
    }
    const decrypted = await decryptVaultPayload(activeDek, blob);
    const { kept, purgedCount } = purgeExpiredBinPatients(decrypted.patients ?? []);
    const normalizedProfile = normalizeImportedProfile(decrypted.profile, DEFAULT_CLINIC_PROFILE);

    if (purgedCount > 0) {
      const reEncrypted = await encryptVaultPayload(activeDek, {
        version: 1,
        updatedAtEpochMs: Date.now(),
        profile: normalizedProfile,
        patients: kept
      });
      await saveEncryptedVaultBlob(reEncrypted);
    }

    setProfile(normalizedProfile);
    setPatients(kept);
    setDek(activeDek);
  }, []);

  const handleSetupVault = async ({
    doctorName,
    clinicName,
    pin,
    enableBiometric
  }: {
    doctorName: string;
    clinicName: string;
    pin: string;
    enableBiometric: boolean;
  }) => {
    const { dek: createdDek, dekRawForBiometric, pinSalt, pinVerifier, wrappedDekByPin } =
      await createDekWithPin(pin);

    let biometricConfig = null;
    try {
      if (enableBiometric) {
        biometricConfig = await enrollBiometricUnlock(
          doctorName,
          dekRawForBiometric,
          storeBiometricDeviceKey
        );
      }
    } finally {
      dekRawForBiometric.fill(0);
    }

    const initialProfile: ClinicProfile = {
      ...DEFAULT_CLINIC_PROFILE,
      doctorName,
      clinicName
    };

    const newMeta: AuthMetaRecord = {
      pinSalt,
      pinVerifier,
      wrappedDekByPin,
      doctorNamePreview: doctorName,
      clinicNamePreview: clinicName,
      biometric: biometricConfig
    };

    await saveAuthMeta(newMeta);
    await persistVault(createdDek, [], initialProfile);
    setAuthMeta(newMeta);
    setDek(createdDek);
    showToast('Encrypted vault ready on this device');
  };

  const handleUnlockPin = async (pin: string): Promise<boolean> => {
    if (!authMeta) return false;
    const unlockedDek = await unwrapDekWithPin(
      pin,
      authMeta.pinSalt,
      authMeta.pinVerifier,
      authMeta.wrappedDekByPin
    );
    if (!unlockedDek) return false;
    await openVaultWithDek(unlockedDek);
    return true;
  };

  const handleUnlockBiometric = async () => {
    if (!authMeta?.biometric) {
      throw new Error('Biometrics not configured yet');
    }
    const unlockedDek = await unlockWithBiometrics(authMeta.biometric, loadBiometricDeviceKey);
    await openVaultWithDek(unlockedDek);
  };

  const handleSavePatient = async (formData: {
    id?: string;
    patientNo: string;
    fullName: string;
    age: number;
    sex: PatientSex;
    condition: string;
    treatment: string;
    refDoctor: string;
  }) => {
    if (!dek) return;
    const now = Date.now();
    let nextPatients: PatientRecord[];
    let targetId: string;

    if (formData.id) {
      targetId = formData.id;
      nextPatients = patients.map((p) =>
        p.id === formData.id
          ? {
              ...p,
              patientNo: formData.patientNo.trim() || p.patientNo,
              fullName: formData.fullName,
              age: formData.age,
              sex: formData.sex,
              condition: formData.condition,
              treatment: formData.treatment,
              refDoctor: formData.refDoctor,
              updatedAtEpochMs: now
            }
          : p
      );
    } else {
      const created = buildEmptyPatient({
        patientNo: formData.patientNo,
        fullName: formData.fullName,
        age: formData.age,
        sex: formData.sex,
        condition: formData.condition,
        treatment: formData.treatment,
        refDoctor: formData.refDoctor
      });
      targetId = created.id;
      nextPatients = [created, ...patients];
    }

    await persistVault(dek, nextPatients, profile);
    setEditingPatient(undefined);
    setSelectedPatientId(targetId);
    showToast(formData.id ? 'Patient record updated' : 'Patient added safely');
  };

  const handleMoveToBin = async (id: string) => {
    if (!dek) return;
    const now = Date.now();
    const nextPatients = patients.map((p) =>
      p.id === id ? { ...p, deletedAtEpochMs: now, updatedAtEpochMs: now } : p
    );
    await persistVault(dek, nextPatients, profile);
    if (selectedPatientId === id) setSelectedPatientId(null);
    showToast('Moved to 15-day Recycle Bin');
  };

  const handleRestoreFromBin = async (id: string) => {
    if (!dek) return;
    const nextPatients = patients.map((p) =>
      p.id === id ? { ...p, deletedAtEpochMs: null, updatedAtEpochMs: Date.now() } : p
    );
    await persistVault(dek, nextPatients, profile);
    showToast('Patient restored to directory');
  };

  const handleDeleteForever = async (id: string) => {
    if (!dek) return;
    const nextPatients = patients.filter((p) => p.id !== id);
    await persistVault(dek, nextPatients, profile);
    showToast('Patient permanently deleted');
  };

  const handleEmptyBin = async () => {
    if (!dek) return;
    const nextPatients = patients.filter((p) => p.deletedAtEpochMs === null);
    await persistVault(dek, nextPatients, profile);
    showToast('Recycle Bin emptied');
  };

  const handleFontScaleChange = (scale: number) => {
    setFontScale(scale);
    void savePreferences({ fontScale: scale, themeMode });
  };

  const handleThemeChange = (mode: ThemeMode) => {
    setThemeMode(mode);
    void savePreferences({ fontScale, themeMode: mode });
  };

  const handleSaveProfile = async (next: ClinicProfile) => {
    if (!dek || !authMeta) return;
    const updatedMeta: AuthMetaRecord = {
      ...authMeta,
      doctorNamePreview: next.doctorName.trim() || authMeta.doctorNamePreview,
      clinicNamePreview: next.clinicName.trim() || authMeta.clinicNamePreview
    };
    await saveAuthMeta(updatedMeta);
    await persistVault(dek, patients, next);
    setAuthMeta(updatedMeta);
  };

  const handleToggleBiometric = async (enable: boolean, currentPin: string) => {
    if (!authMeta) return;
    if (!enable) {
      await clearBiometricDeviceKey();
      const updated = { ...authMeta, biometric: null };
      await saveAuthMeta(updated);
      setAuthMeta(updated);
      return;
    }

    if (!/^\d{4,8}$/.test(currentPin)) {
      throw new Error('Enter your current 4–8 digit PIN to enroll biometrics');
    }
    const ok = await verifyPin(currentPin, authMeta.pinSalt, authMeta.pinVerifier);
    if (!ok) throw new Error('Incorrect PIN');

    const pinKey = await derivePinKey(currentPin, authMeta.pinSalt);
    const rawDek = await decryptBytes(pinKey, authMeta.wrappedDekByPin);

    try {
      const bioConfig = await enrollBiometricUnlock(
        profile.doctorName,
        rawDek,
        storeBiometricDeviceKey
      );
      const updated = { ...authMeta, biometric: bioConfig };
      await saveAuthMeta(updated);
      setAuthMeta(updated);
    } finally {
      rawDek.fill(0);
    }
  };

  const handleChangePin = async (currentPin: string, nextPin: string) => {
    if (!authMeta) return;
    if (!/^\d{4,8}$/.test(nextPin)) {
      throw new Error('New PIN must be 4 to 8 digits');
    }
    const ok = await verifyPin(currentPin, authMeta.pinSalt, authMeta.pinVerifier);
    if (!ok) {
      throw new Error('Current PIN is incorrect');
    }

    const oldPinKey = await derivePinKey(currentPin, authMeta.pinSalt);
    const rawDek = await decryptBytes(oldPinKey, authMeta.wrappedDekByPin);

    try {
      const newSalt = randomBytes(16);
      const newVerifier = await hashPinVerifier(nextPin, newSalt);
      const newPinKey = await derivePinKey(nextPin, newSalt);
      const newWrapped = await encryptBytes(newPinKey, rawDek);
      const updated: AuthMetaRecord = {
        ...authMeta,
        pinSalt: newSalt,
        pinVerifier: newVerifier,
        wrappedDekByPin: newWrapped
      };
      await saveAuthMeta(updated);
      setAuthMeta(updated);
    } finally {
      rawDek.fill(0);
    }
  };

  const handleExportBackup = async (passphrase: string) => {
    const encrypted = await exportEncryptedBackup(patients, profile, passphrase);
    const copy = new Uint8Array(encrypted.byteLength);
    copy.set(encrypted);
    const blob = new Blob([copy.buffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const stamp = formatDateDDMMYYYY().replace(/\//g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `PhysioRecord_${stamp}.physio`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const handleImportBackup = async (file: File, passphrase: string) => {
    if (!dek) return;
    const buffer = await file.arrayBuffer();
    const payload = await importEncryptedBackup(new Uint8Array(buffer), passphrase);

    const byId = new Map<string, PatientRecord>();
    for (const existing of patients) {
      byId.set(existing.id, existing);
    }
    for (const incoming of payload.patients) {
      const cur = byId.get(incoming.id);
      if (!cur || incoming.updatedAtEpochMs >= cur.updatedAtEpochMs) {
        byId.set(incoming.id, incoming);
      }
    }

    const mergedProfile = normalizeImportedProfile(payload.profile, profile);
    await persistVault(dek, Array.from(byId.values()), mergedProfile);
  };

  const activePatients = patients.filter((p) => p.deletedAtEpochMs === null);
  const deletedPatients = patients
    .filter((p) => p.deletedAtEpochMs !== null)
    .sort((a, b) => (b.deletedAtEpochMs ?? 0) - (a.deletedAtEpochMs ?? 0));
  const selectedPatient = activePatients.find((p) => p.id === selectedPatientId) ?? null;

  if (booting) {
    return (
      <div className="lock-wrapper">
        <div style={{ textAlign: 'center' }}>
          <ClinicLogo size={52} />
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Loading encrypted vault...</p>
        </div>
      </div>
    );
  }

  if (!dek) {
    return (
      <LockScreen
        isSetupMode={!authMeta}
        doctorNamePreview={authMeta?.doctorNamePreview ?? ''}
        clinicNamePreview={authMeta?.clinicNamePreview ?? DEFAULT_CLINIC_PROFILE.clinicName}
        biometricAvailability={biometricAvailability}
        biometricEnrolled={Boolean(authMeta?.biometric)}
        onSetupVault={handleSetupVault}
        onUnlockPin={handleUnlockPin}
        onUnlockBiometric={handleUnlockBiometric}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-group">
            <ClinicLogo size={38} />
            <div style={{ minWidth: 0 }}>
              <h1 className="brand-title">PhysioRecord</h1>
              <p className="brand-subtitle">{profile.clinicName}</p>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Main sections">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'patients' ? 'active' : ''}`}
              onClick={() => setActiveTab('patients')}
            >
              <Users size={16} strokeWidth={1.5} />
              <span>Patients</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'bin' ? 'active' : ''}`}
              onClick={() => setActiveTab('bin')}
            >
              <Trash2 size={16} strokeWidth={1.5} />
              <span>Bin{deletedPatients.length > 0 ? ` (${deletedPatients.length})` : ''}</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              <Settings size={16} strokeWidth={1.5} />
              <span>Settings</span>
            </button>
          </nav>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setDek(null);
                setSelectedPatientId(null);
              }}
              aria-label="Lock Vault"
            >
              <Lock size={15} strokeWidth={1.5} />
              <span>Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {waitingWorker && (
          <div className="notice-banner" role="status">
            <span>A new app update is ready offline.</span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                waitingWorker.postMessage({ type: 'SKIP_WAITING' });
                window.location.reload();
              }}
            >
              <RefreshCw size={15} strokeWidth={1.5} />
              <span>Update Now</span>
            </button>
          </div>
        )}

        {activeTab === 'patients' && (
          <div className="master-detail-grid">
            {(isDesktopSplit || !selectedPatient) && (
              <PatientDirectory
                patients={activePatients}
                searchQuery={searchQuery}
                selectedPatientId={selectedPatient?.id ?? null}
                onSearchChange={setSearchQuery}
                onSelectPatient={(id) => setSelectedPatientId(id)}
                onAddPatient={() => setEditingPatient(null)}
              />
            )}

            {selectedPatient ? (
              <PatientDetail
                patient={selectedPatient}
                profile={profile}
                showBackButton={!isDesktopSplit}
                onBack={() => setSelectedPatientId(null)}
                onEdit={(p) => setEditingPatient(p)}
                onMoveToBin={(id) => void handleMoveToBin(id)}
                onNotify={showToast}
              />
            ) : (
              isDesktopSplit && (
                <section className="panel panel-pad empty-state">
                  <p style={{ margin: 0, fontWeight: 500 }}>
                    Select a patient to view clinical notes, print their Assessment Record PDF, or generate a Billing Invoice PDF.
                  </p>
                </section>
              )
            )}
          </div>
        )}

        {activeTab === 'bin' && (
          <BinView
            deletedPatients={deletedPatients}
            onRestore={(id) => void handleRestoreFromBin(id)}
            onDeleteForever={(id) => void handleDeleteForever(id)}
            onEmptyBin={() => void handleEmptyBin()}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            profile={profile}
            fontScale={fontScale}
            themeMode={themeMode}
            biometricAvailability={biometricAvailability}
            biometricEnrolled={Boolean(authMeta?.biometric)}
            storagePersisted={storagePersisted}
            canInstallPrompt={Boolean(installPrompt)}
            onFontScaleChange={handleFontScaleChange}
            onThemeModeChange={handleThemeChange}
            onSaveProfile={handleSaveProfile}
            onToggleBiometric={handleToggleBiometric}
            onChangePin={handleChangePin}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onTriggerInstallPrompt={async () => {
              if (!installPrompt) return;
              await installPrompt.prompt();
              await installPrompt.userChoice;
              setInstallPrompt(null);
            }}
          />
        )}
      </main>

      {editingPatient !== undefined && (
        <PatientFormSheet
          initialPatient={editingPatient}
          onCancel={() => setEditingPatient(undefined)}
          onSave={handleSavePatient}
        />
      )}

      {toast && (
        <div className="status-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
