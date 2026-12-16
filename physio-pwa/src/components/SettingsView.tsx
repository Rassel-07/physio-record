import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Fingerprint,
  KeyRound,
  Moon,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Upload
} from 'lucide-react';
import type { BiometricAvailability } from '../crypto/biometricAuth';
import type { ClinicProfile, ThemeMode } from '../types';
import { FONT_SCALE_OPTIONS } from '../types';

interface SettingsViewProps {
  profile: ClinicProfile;
  fontScale: number;
  themeMode: ThemeMode;
  biometricAvailability: BiometricAvailability;
  biometricEnrolled: boolean;
  storagePersisted: boolean;
  canInstallPrompt: boolean;
  onFontScaleChange: (scale: number) => void;
  onThemeModeChange: (mode: ThemeMode) => void;
  onSaveProfile: (next: ClinicProfile) => Promise<void>;
  onToggleBiometric: (enable: boolean, pin: string) => Promise<void>;
  onChangePin: (currentPin: string, nextPin: string) => Promise<void>;
  onExportBackup: (passphrase: string) => Promise<void>;
  onImportBackup: (file: File, passphrase: string) => Promise<void>;
  onTriggerInstallPrompt: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  fontScale,
  themeMode,
  biometricAvailability,
  biometricEnrolled,
  storagePersisted,
  canInstallPrompt,
  onFontScaleChange,
  onThemeModeChange,
  onSaveProfile,
  onToggleBiometric,
  onChangePin,
  onExportBackup,
  onImportBackup,
  onTriggerInstallPrompt
}) => {
  const [clinicForm, setClinicForm] = useState<ClinicProfile>(profile);
  const [bioPin, setBioPin] = useState('');
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [backupPass, setBackupPass] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentIdx = Math.max(
    0,
    FONT_SCALE_OPTIONS.findIndex((o) => Math.abs(o.scale - fontScale) < 0.01)
  );
  const activeOption = FONT_SCALE_OPTIONS[currentIdx] ?? FONT_SCALE_OPTIONS[1];

  const clearAlerts = () => {
    setFeedback(null);
    setError(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Display & Font Size Slider (85% to 200%) */}
      <section className="panel panel-pad" aria-label="Display and Font Size">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <SlidersHorizontal size={18} strokeWidth={1.5} color="var(--primary)" />
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600 }}>Display &amp; Font Size</h2>
          </div>
          <span className="badge badge-accent tabular" data-testid="font-scale-badge">
            {Math.round(activeOption.scale * 100)}% {activeOption.label}
          </span>
        </div>

        <p style={{ margin: '0.4rem 0 0.85rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Slide right to enlarge all clinical text for easy reading, or left for compact viewing.
        </p>

        {/* Live Font Preview Card */}
        <div
          className="field-card"
          style={{
            marginTop: 0,
            marginBottom: '0.9rem',
            background: 'var(--surface-subtle)',
            borderColor: 'var(--border-strong)'
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '1.02rem' }}>Meenakshi Sundaram</div>
          <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
            64 yrs • Female • Lumbar canal stenosis — Interferential therapy &amp; core bracing
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>A</span>
          <input
            type="range"
            min={0}
            max={FONT_SCALE_OPTIONS.length - 1}
            step={1}
            value={currentIdx}
            onChange={(e) => onFontScaleChange(FONT_SCALE_OPTIONS[Number(e.target.value)].scale)}
            aria-label="App font size slider"
            data-testid="font-size-slider"
            style={{ flex: 1, accentColor: 'var(--primary)', minHeight: '44px' }}
          />
          <span style={{ fontSize: '1.35rem', fontWeight: 700 }}>A</span>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
            marginTop: '0.4rem'
          }}
        >
          <button
            type="button"
            className="btn"
            onClick={() => onFontScaleChange(1.0)}
            disabled={activeOption.scale === 1.0}
          >
            <RotateCcw size={15} strokeWidth={1.5} />
            <span>Reset to Default (100%)</span>
          </button>

          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {(['system', 'light', 'dark'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`btn ${themeMode === mode ? 'btn-primary' : ''}`}
                onClick={() => onThemeModeChange(mode)}
              >
                {mode === 'dark' ? <Moon size={15} strokeWidth={1.5} /> : <Sun size={15} strokeWidth={1.5} />}
                <span style={{ textTransform: 'capitalize' }}>{mode}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Security: Biometrics (Android Fingerprint & iOS Face ID) + Change PIN */}
      <section className="panel panel-pad" aria-label="Security and Biometric Unlock">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <Shield size={18} strokeWidth={1.5} color="var(--primary)" />
          <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600 }}>Security &amp; Biometrics</h2>
        </div>

        <div className="field-card" style={{ marginTop: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Fingerprint size={17} strokeWidth={1.5} />
                <span>{biometricAvailability.label}</span>
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                {biometricAvailability.supported
                  ? biometricEnrolled
                    ? 'Active: unlock vault using device biometrics or PIN fallback.'
                    : 'Available on this device. Enter your PIN below to enroll.'
                  : 'Not exposed by this browser context; PIN unlock stays active.'}
              </div>
            </div>
            <span className="badge">
              {biometricEnrolled ? 'Enabled' : 'Disabled'}
            </span>
          </div>

          {biometricAvailability.supported && (
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
              {!biometricEnrolled ? (
                <>
                  <input
                    type="password"
                    inputMode="numeric"
                    className="input-control tabular"
                    style={{ flex: '1 1 140px' }}
                    value={bioPin}
                    onChange={(e) => setBioPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter current PIN"
                    aria-label="Current PIN to enroll biometrics"
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={async () => {
                      clearAlerts();
                      try {
                        await onToggleBiometric(true, bioPin);
                        setBioPin('');
                        setFeedback(`${biometricAvailability.label} enabled`);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Failed to enable biometrics');
                      }
                    }}
                  >
                    <Fingerprint size={16} strokeWidth={1.5} />
                    <span>Enable Biometrics</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    clearAlerts();
                    try {
                      await onToggleBiometric(false, '');
                      setFeedback('Biometric unlock disabled (PIN still required)');
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to disable biometrics');
                    }
                  }}
                >
                  Disable Biometrics
                </button>
              )}
            </div>
          )}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            clearAlerts();
            try {
              await onChangePin(oldPin, newPin);
              setOldPin('');
              setNewPin('');
              setFeedback('Vault PIN updated');
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Could not update PIN');
            }
          }}
          style={{ marginTop: '0.9rem' }}
        >
          <div className="input-label">Change Vault PIN</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 10rem), 1fr))', gap: '0.6rem' }}>
            <input
              type="password"
              inputMode="numeric"
              className="input-control tabular"
              value={oldPin}
              onChange={(e) => setOldPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Current PIN"
              maxLength={8}
            />
            <input
              type="password"
              inputMode="numeric"
              className="input-control tabular"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              placeholder="New PIN (4–8 digits)"
              maxLength={8}
            />
            <button type="submit" className="btn">
              <KeyRound size={15} strokeWidth={1.5} />
              <span>Update PIN</span>
            </button>
          </div>
        </form>
      </section>

      {/* Clinic Header & Invoice Details */}
      <section className="panel panel-pad" aria-label="Clinic Header for PDFs">
        <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.1rem', fontWeight: 600 }}>
          Clinic Details (PDF Header &amp; Bills)
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            clearAlerts();
            await onSaveProfile(clinicForm);
            setFeedback('Clinic details updated');
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))', gap: '0.65rem' }}>
            <div>
              <label className="input-label" htmlFor="set-doc-name">Clinician Name</label>
              <input
                id="set-doc-name"
                className="input-control"
                value={clinicForm.doctorName}
                onChange={(e) => setClinicForm((p) => ({ ...p, doctorName: e.target.value }))}
              />
            </div>
            <div>
              <label className="input-label" htmlFor="set-clinic-name">Clinic Title</label>
              <input
                id="set-clinic-name"
                className="input-control"
                value={clinicForm.clinicName}
                onChange={(e) => setClinicForm((p) => ({ ...p, clinicName: e.target.value }))}
              />
            </div>
            <div>
              <label className="input-label" htmlFor="set-addr1">Address Line 1</label>
              <input
                id="set-addr1"
                className="input-control"
                value={clinicForm.clinicAddress1}
                onChange={(e) => setClinicForm((p) => ({ ...p, clinicAddress1: e.target.value }))}
              />
            </div>
            <div>
              <label className="input-label" htmlFor="set-phone">Clinic Phone</label>
              <input
                id="set-phone"
                className="input-control"
                value={clinicForm.clinicPhone}
                onChange={(e) => setClinicForm((p) => ({ ...p, clinicPhone: e.target.value }))}
              />
            </div>
          </div>
          <button type="submit" className="btn btn-primary" style={{ marginTop: '0.75rem' }}>
            Save Clinic Details
          </button>
        </form>
      </section>

      {/* Local Encrypted Backup & Restore */}
      <section className="panel panel-pad" aria-label="Local Encrypted Backup">
        <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.1rem', fontWeight: 600 }}>
          Encrypted Backup &amp; Restore (.physio)
        </h2>
        <p style={{ margin: '0 0 0.85rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          Save an AES-256-GCM encrypted backup file to your phone storage before switching phones or clearing browser data.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))', gap: '0.85rem' }}>
          <div className="field-card" style={{ marginTop: 0 }}>
            <div className="input-label">Export Encrypted File</div>
            <input
              type="password"
              className="input-control"
              value={backupPass}
              onChange={(e) => setBackupPass(e.target.value)}
              placeholder="Backup passphrase (min 6 chars)"
              style={{ marginBottom: '0.55rem' }}
            />
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={async () => {
                clearAlerts();
                try {
                  await onExportBackup(backupPass);
                  setBackupPass('');
                  setFeedback('Encrypted .physio backup downloaded');
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Backup export failed');
                }
              }}
            >
              <Download size={16} strokeWidth={1.5} />
              <span>Export .physio Backup</span>
            </button>
          </div>

          <div className="field-card" style={{ marginTop: 0 }}>
            <div className="input-label">Restore From File</div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".physio,application/octet-stream"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              style={{ marginBottom: '0.5rem', maxWidth: '100%' }}
            />
            <input
              type="password"
              className="input-control"
              value={restorePass}
              onChange={(e) => setRestorePass(e.target.value)}
              placeholder="Passphrase for backup file"
              style={{ marginBottom: '0.55rem' }}
            />
            <button
              type="button"
              className="btn"
              style={{ width: '100%' }}
              disabled={!selectedFile}
              onClick={async () => {
                if (!selectedFile) return;
                clearAlerts();
                try {
                  await onImportBackup(selectedFile, restorePass);
                  setRestorePass('');
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                  setFeedback('Patient records restored safely');
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Restore failed');
                }
              }}
            >
              <Upload size={16} strokeWidth={1.5} />
              <span>Restore Backup</span>
            </button>
          </div>
        </div>
      </section>

      {/* Install & Offline Persistence Info */}
      <section className="panel panel-pad" aria-label="Install to Phone">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Smartphone size={18} strokeWidth={1.5} color="var(--primary)" />
            <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>Install on iPhone &amp; Android</h2>
          </div>
          <span className="badge">
            <CheckCircle2 size={14} strokeWidth={1.6} />
            <span>{storagePersisted ? 'Persistent Offline Storage' : 'Offline Ready'}</span>
          </span>
        </div>
        <p style={{ margin: '0.45rem 0 0.7rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          <strong>iPhone / iPad (Safari):</strong> Tap Share -&gt; <em>Add to Home Screen</em>.<br />
          <strong>Android (Chrome):</strong> Tap the browser menu -&gt; <em>Install app</em>.
        </p>
        {canInstallPrompt && (
          <button type="button" className="btn btn-primary" onClick={() => void onTriggerInstallPrompt()}>
            Install PhysioRecord App
          </button>
        )}
      </section>

      {feedback && (
        <div className="notice-banner" role="status">
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="error-text" role="alert">
          {error}
        </div>
      )}
    </div>
  );
};
