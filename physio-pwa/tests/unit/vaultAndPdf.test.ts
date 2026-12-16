import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  createDekWithPin,
  decryptVaultPayload,
  encryptVaultPayload,
  exportEncryptedBackup,
  importEncryptedBackup,
  unwrapDekWithPin
} from '../../src/crypto/vaultCrypto';
import { generateBillingInvoicePdf } from '../../src/pdf/billingInvoicePdf';
import { generateClinicalRecordPdf } from '../../src/pdf/clinicalRecordPdf';
import {
  buildEmptyPatient,
  getDaysRemainingInBin,
  purgeExpiredBinPatients
} from '../../src/storage/vaultDb';
import { DEFAULT_CLINIC_PROFILE, MS_PER_DAY } from '../../src/types';
import { amountToIndianWords, formatRupeesNumber } from '../../src/utils/numberToWords';

describe('Vault cryptography & PLBK1 backup compatibility', () => {
  it('wraps/unwraps DEK with PIN and rejects wrong PIN', async () => {
    const { dek, dekRawForBiometric, pinSalt, pinVerifier, wrappedDekByPin } =
      await createDekWithPin('4829');
    dekRawForBiometric.fill(0);

    const wrong = await unwrapDekWithPin('1111', pinSalt, pinVerifier, wrappedDekByPin);
    expect(wrong).toBeNull();

    const right = await unwrapDekWithPin('4829', pinSalt, pinVerifier, wrappedDekByPin);
    expect(right).not.toBeNull();

    const p = buildEmptyPatient({
      fullName: 'Meera Nair',
      age: 46,
      sex: 'Female',
      condition: 'Cervical spondylosis',
      treatment: 'IFT 15 mins + isometric neck strengthening'
    });

    const blob = await encryptVaultPayload(dek, {
      version: 1,
      updatedAtEpochMs: Date.now(),
      profile: DEFAULT_CLINIC_PROFILE,
      patients: [p]
    });
    const decrypted = await decryptVaultPayload(right!, blob);
    expect(decrypted.patients).toHaveLength(1);
    expect(decrypted.patients[0].fullName).toBe('Meera Nair');
  });

  it('roundtrips PLBK1 encrypted backup archive', async () => {
    const p = buildEmptyPatient({
      fullName: 'Rohan Mehta',
      age: 42,
      sex: 'Male',
      condition: 'L4-L5 lumbar disc protrusion',
      treatment: 'McKenzie extension protocol',
      refDoctor: 'Dr. Nair'
    });
    const bytes = await exportEncryptedBackup([p], DEFAULT_CLINIC_PROFILE, 'clinicPass123');
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('PLBK1');

    await expect(importEncryptedBackup(bytes, 'wrongPass')).rejects.toThrow();

    const restored = await importEncryptedBackup(bytes, 'clinicPass123');
    expect(restored.patients).toHaveLength(1);
    expect(restored.patients[0].refDoctor).toBe('Dr. Nair');
  });

  it('enforces 15-day Recycle Bin purge & countdown', () => {
    const now = 1_750_000_000_000;
    const recent = buildEmptyPatient({
      fullName: 'Keep Patient',
      age: 30,
      sex: 'Other',
      condition: 'Ankle sprain',
      treatment: 'Ice',
      deletedAtEpochMs: now - 14 * MS_PER_DAY
    });
    const expired = buildEmptyPatient({
      fullName: 'Purge Patient',
      age: 60,
      sex: 'Female',
      condition: 'Frozen shoulder',
      treatment: 'Pendulum exercises',
      deletedAtEpochMs: now - 15 * MS_PER_DAY
    });

    expect(getDaysRemainingInBin(recent.deletedAtEpochMs!, now)).toBe(1);
    const { kept, purgedCount } = purgeExpiredBinPatients([recent, expired], now);
    expect(purgedCount).toBe(1);
    expect(kept.map((x) => x.fullName)).toEqual(['Keep Patient']);
  });
});

describe('Indian rupee wording & vector PDF generators', () => {
  it('formats Indian numbers and Lakh/Crore words accurately', () => {
    expect(formatRupeesNumber(1500)).toBe('1,500.00');
    expect(amountToIndianWords(500)).toBe('Five Hundred Only');
    expect(amountToIndianWords(125_450)).toBe('One Lakh Twenty Five Thousand Four Hundred and Fifty Only');
  });

  it('generates Clinical Record PDF across small, long, and overflow cases', async () => {
    const small = buildEmptyPatient({
      fullName: 'Anu',
      age: 5,
      sex: 'Female',
      condition: 'Sprain',
      treatment: 'Ice'
    });
    const smallDoc = await PDFDocument.load(
      await generateClinicalRecordPdf(small, DEFAULT_CLINIC_PROFILE)
    );
    expect(smallDoc.getPageCount()).toBe(2);

    const overflowText =
      'Post-stroke right hemiparesis with spastic equinovarus ankle deformity, shoulder subluxation, balance impairment, and progressive neuropathic pain requiring comprehensive gait and transfer rehabilitation. '.repeat(
        6
      );
    const overflow = buildEmptyPatient({
      fullName: 'Alexandrina Konstantinos-Subramanian-Thiruvananthapuram Junior Clinical Verification Record Holder',
      age: 84,
      sex: 'Other',
      condition: overflowText,
      treatment:
        'Neurodevelopmental treatment (NDT) weight-bearing over affected side, FES for ankle dorsiflexors, task-oriented sit-to-stand training, gentle passive prolonged stretch. '.repeat(
          12
        )
    });
    const overflowDoc = await PDFDocument.load(
      await generateClinicalRecordPdf(overflow, DEFAULT_CLINIC_PROFILE)
    );
    expect(overflowDoc.getPageCount()).toBeGreaterThanOrEqual(3);
  });

  it('generates Billing Invoice PDF with short, long, and multi-item pagination', async () => {
    const longPatient = buildEmptyPatient({
      fullName: 'Subramanian Venkataramanacharlu Thiruvananthapuram Senior Citizen Patient',
      age: 74,
      sex: 'Male',
      condition: 'Osteoarthritis knee',
      treatment: 'SWD + IFT + Quadriceps strengthening',
      refDoctor: 'Dr. Parameswaran Nambiar, MS (Orthopaedics), Thrissur Medical College'
    });

    const billBytes = await generateBillingInvoicePdf(longPatient, DEFAULT_CLINIC_PROFILE, {
      billDate: '16/12/2026',
      patientNo: 'PAT-2091',
      refDoctor: longPatient.refDoctor,
      items: [
        {
          id: '1',
          particulars:
            'Advanced Physiotherapy Management (Interferential Therapy + Short Wave Diathermy + Supervised Quadriceps & VMO Strengthening)',
          sessions: '10',
          amount: 4500
        },
        {
          id: '2',
          particulars: 'Moist Heat Pack & Gait Training Assessment',
          sessions: '5',
          amount: 1250
        }
      ]
    });

    const billDoc = await PDFDocument.load(billBytes);
    expect(billDoc.getPageCount()).toBe(1);
    expect(billDoc.getPage(0).getSize().width).toBeCloseTo(595, 1);
    expect(billDoc.getPage(0).getSize().height).toBeCloseTo(842, 1);
  });
});
