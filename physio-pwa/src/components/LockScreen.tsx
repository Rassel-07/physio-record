import React, { useEffect, useRef, useState } from 'react';
import { Delete, Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import type { BiometricAvailability } from '../crypto/biometricAuth';
import { DEFAULT_CLINIC_PROFILE } from '../types';
import { ClinicLogo } from './ClinicLogo';

interface LockScreenProps {
  isSetupMode: boolean;
  doctorNamePreview: string;
  clinicNamePreview: string;
  biometricAvailability: BiometricAvailability;
  biometricEnrolled: boolean;
  autoTriggerBiometric: boolean;
  onSetupVault: (args: {
    doctorName: string;
    clinicName: string;
    pin: string;
    enableBiometric: boolean;
  }) => Promise<void>;
  onUnlockPin: (pin: string) => Promise<boolean>;
  onUnlockBiometric: (signal?: AbortSignal) => Promise<void>;
}

const MAX_BIOMETRIC_AUTO_ATTEMPTS = 2;

export const LockScreen: React.FC<LockScreenProps> = ({
  isSetupMode,
  doctorNamePreview,
  clinicNamePreview,
  biometricAvailability,
  biometricEnrolled,
  autoTriggerBiometric,
  onSetupVault,
  onUnlockPin,
  onUnlockBiometric
}) => {
  const [doctorName, setDoctorName] = useState(doctorNamePreview || 'Anwar Sadat');
  const [clinicName, setClinicName] = useState(clinicNamePreview || DEFAULT_CLINIC_PROFILE.clinicName);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [enableBiometric, setEnableBiometric] = useState(biometricAvailability.supported);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bioAttemptCount, setBioAttemptCount] = useState(0);
  const [bioStatusMsg, setBioStatusMsg] = useState<string | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isSetupMode || !biometricEnrolled || !biometricAvailability.supported || !autoTriggerBiometric) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const runAutoBiometrics = async () => {
      for (let attempt = 1; attempt <= MAX_BIOMETRIC_AUTO_ATTEMPTS; attempt++) {
        if (cancelled) return;
        setBusy(true);
        setBioAttemptCount(attempt);
        setBioStatusMsg(
          attempt === 1
            ? `Waiting for ${biometricAvailability.label}...`
            : `${biometricAvailability.label} failed. Retrying (attempt 2 of 2)...`
        );
        try {
          await onUnlockBiometric(controller.signal);
          return;
        } catch (err) {
          if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
            return;
          }
          if (attempt < MAX_BIOMETRIC_AUTO_ATTEMPTS) {
            await new Promise((r) => setTimeout(r, 250));
          } else {
            setBioStatusMsg(null);
            setError(
              `${biometricAvailability.label} failed ${MAX_BIOMETRIC_AUTO_ATTEMPTS} times. Please enter your PIN.`
            );
            setTimeout(() => pinInputRef.current?.focus(), 50);
          }
        } finally {
          if (!cancelled) setBusy(false);
        }
      }
    };

    void runAutoBiometrics();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // Trigger automatic biometric check once upon opening the LockScreen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSetupMode, biometricEnrolled, biometricAvailability.supported, autoTriggerBiometric]);

  const handleDigit = (digit: string) => {
    setError(null);
    if (pin.length < 8) {
      setPin((prev) => prev + digit);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!doctorName.trim()) {
      setError('Enter your clinician name');
      return;
    }
    if (!/^\d{4,8}$/.test(pin)) {
      setError('PIN must be 4 to 8 digits');
      return;
    }
    if (pin !== confirmPin) {
      setError('PIN confirmation does not match');
      return;
    }
    setBusy(true);
    try {
      await onSetupVault({
        doctorName: doctorName.trim(),
        clinicName: clinicName.trim() || DEFAULT_CLINIC_PROFILE.clinicName,
        pin,
        enableBiometric: biometricAvailability.supported && enableBiometric
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create encrypted vault');
    } finally {
      setBusy(false);
    }
  };

  const handlePinUnlock = async (candidatePin: string) => {
    if (candidatePin.length < 4) {
      setError('Enter your 4-to-8 digit PIN');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ok = await onUnlockPin(candidatePin);
      if (!ok) {
        setError('Incorrect PIN. Please try again.');
        setPin('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unlock failed');
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const handleBiometricClick = async () => {
    setBusy(true);
    setError(null);
    const nextAttempt = bioAttemptCount + 1;
    setBioAttemptCount(nextAttempt);
    setBioStatusMsg(`Waiting for ${biometricAvailability.label}...`);
    try {
      await onUnlockBiometric();
    } catch {
      setBioStatusMsg(null);
      if (nextAttempt >= MAX_BIOMETRIC_AUTO_ATTEMPTS) {
        setError(
          `${biometricAvailability.label} failed ${nextAttempt} times. Please enter your PIN.`
        );
        setTimeout(() => pinInputRef.current?.focus(), 50);
      } else {
        setError(`${biometricAvailability.label} failed. Try again or enter your PIN.`);
      }
    } finally {
      setBusy(false);
    }
  };

  if (isSetupMode) {
    return (
      <div className="lock-wrapper">
        <form className="lock-card" onSubmit={handleSetupSubmit}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '0.9rem' }}>
            <ClinicLogo size={52} />
            <div>
              <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 600 }}>PhysioRecord Setup</h1>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Offline encrypted vault on this device only
              </p>
            </div>
          </div>

          <div className="form-group">
            <label className="input-label" htmlFor="setup-doctor">
              Clinician Name
            </label>
            <input
              id="setup-doctor"
              className="input-control"
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              placeholder="e.g. Anwar Sadat"
              required
            />
          </div>

          <div className="form-group">
            <label className="input-label" htmlFor="setup-clinic">
              Clinic Name (for Printed PDFs & Bills)
            </label>
            <input
              id="setup-clinic"
              className="input-control"
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              placeholder="Thrissur Rehabilitation Centre"
            />
          </div>

          <div className="form-group">
            <label className="input-label" htmlFor="setup-pin">
              Create Vault PIN (4–8 digits)
            </label>
            <input
              id="setup-pin"
              className="input-control tabular"
              type="password"
              inputMode="numeric"
              pattern="\d{4,8}"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter 4–8 digit PIN"
              required
            />
          </div>

          <div className="form-group">
            <label className="input-label" htmlFor="setup-confirm-pin">
              Confirm PIN
            </label>
            <input
              id="setup-confirm-pin"
              className="input-control tabular"
              type="password"
              inputMode="numeric"
              pattern="\d{4,8}"
              maxLength={8}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Re-enter PIN"
              required
            />
          </div>

          {biometricAvailability.supported && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                padding: '0.65rem 0.75rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--surface-subtle)',
                marginBottom: '1rem',
                fontSize: '0.88rem',
                cursor: 'pointer'
              }}
            >
              <input
                type="checkbox"
                checked={enableBiometric}
                onChange={(e) => setEnableBiometric(e.target.checked)}
                style={{ width: '1.1rem', height: '1.1rem' }}
              />
              <span>Enable {biometricAvailability.label} unlock</span>
            </label>
          )}

          {error && <p className="error-text" role="alert">{error}</p>}

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>
            <ShieldCheck size={18} strokeWidth={1.5} />
            <span>{busy ? 'Creating Vault...' : 'Create Encrypted Vault'}</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="lock-wrapper">
      <div className="lock-card">
        <div style={{ textAlign: 'center' }}>
          <ClinicLogo size={56} />
          <h1 style={{ margin: '0.7rem 0 0.15rem', fontSize: '1.2rem', fontWeight: 600 }}>
            {clinicNamePreview || 'PhysioRecord'}
          </h1>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            {doctorNamePreview} — Enter PIN to unlock
          </p>
        </div>

        <div className="pin-dots" aria-label={`${pin.length} digits entered`}>
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <span key={idx} className={`pin-dot ${idx < pin.length ? 'filled' : ''}`} />
          ))}
        </div>

        <div className="form-group" style={{ marginBottom: '0.5rem' }}>
          <label className="input-label" htmlFor="unlock-pin-input" style={{ textAlign: 'center' }}>
            Vault PIN
          </label>
          <input
            ref={pinInputRef}
            id="unlock-pin-input"
            className="input-control tabular"
            style={{ textAlign: 'center', letterSpacing: '0.2em' }}
            type="password"
            inputMode="numeric"
            maxLength={8}
            value={pin}
            onChange={(e) => {
              setError(null);
              setPin(e.target.value.replace(/\D/g, ''));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handlePinUnlock(pin);
              }
            }}
            placeholder="••••"
            aria-label="Vault PIN"
          />
        </div>

        {bioStatusMsg && (
          <p
            style={{
              textAlign: 'center',
              fontSize: '0.85rem',
              color: 'var(--primary)',
              fontWeight: 500,
              margin: '0.25rem 0'
            }}
            role="status"
            data-testid="biometric-status-msg"
          >
            {bioStatusMsg}
          </p>
        )}

        {error && <p className="error-text" style={{ textAlign: 'center' }} role="alert">{error}</p>}

        <div className="keypad-grid" role="group" aria-label="PIN Keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              className="key-btn tabular"
              onClick={() => handleDigit(d)}
              disabled={busy}
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            className="key-btn"
            onClick={() => {
              setError(null);
              setPin('');
            }}
            disabled={busy}
            aria-label="Clear PIN"
          >
            C
          </button>
          <button
            type="button"
            className="key-btn tabular"
            onClick={() => handleDigit('0')}
            disabled={busy}
          >
            0
          </button>
          <button
            type="button"
            className="key-btn"
            onClick={() => setPin((prev) => prev.slice(0, -1))}
            disabled={busy}
            aria-label="Backspace"
          >
            <Delete size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginTop: '0.9rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => void handlePinUnlock(pin)}
            disabled={busy || pin.length < 4}
          >
            <Lock size={17} strokeWidth={1.5} />
            <span>{busy ? 'Unlocking...' : 'Unlock with PIN'}</span>
          </button>

          {biometricEnrolled && biometricAvailability.supported && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%' }}
              onClick={() => void handleBiometricClick()}
              disabled={busy}
            >
              <Fingerprint size={18} strokeWidth={1.5} />
              <span>Unlock with {biometricAvailability.label}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
