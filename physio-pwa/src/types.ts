export type PatientSex = 'Male' | 'Female' | 'Other';

export interface PatientRecord {
  id: string;
  patientNo: string;
  fullName: string;
  age: number;
  sex: PatientSex;
  condition: string;
  treatment: string;
  refDoctor: string;
  createdAtEpochMs: number;
  updatedAtEpochMs: number;
  deletedAtEpochMs: number | null;
}

export interface ClinicProfile {
  doctorName: string;
  clinicName: string;
  clinicSubtitle: string;
  clinicAddress1: string;
  clinicAddress2: string;
  clinicPhone: string;
}

export const DEFAULT_CLINIC_PROFILE: ClinicProfile = {
  doctorName: 'Dr. Physiotherapist',
  clinicName: 'Thrissur Rehabilitation Centre',
  clinicSubtitle: 'Clinic For Advanced Physiotherapy & Occupational Therapy',
  clinicAddress1: '12/344-5A, PAYYAPPILLY BUILDING, MUSEUM ROAD',
  clinicAddress2: 'CHEMBUKKAVU, THRISSUR-680 020',
  clinicPhone: 'Phone No: 9447301189, 9446055044'
};

export interface BillingLineItem {
  id: string;
  particulars: string;
  sessions: string;
  amount: number;
}

export interface BillingDraft {
  billDate: string;
  patientNo: string;
  refDoctor: string;
  items: BillingLineItem[];
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface FontScaleOption {
  scale: number;
  label: string;
}

export const FONT_SCALE_OPTIONS: readonly FontScaleOption[] = [
  { scale: 0.85, label: 'Small' },
  { scale: 1.0, label: 'Default' },
  { scale: 1.15, label: 'Large' },
  { scale: 1.3, label: 'Larger' },
  { scale: 1.5, label: 'Extra Large' },
  { scale: 1.75, label: 'Largest' },
  { scale: 2.0, label: 'Maximum' }
];

export const RETENTION_DAYS = 15;
export const MS_PER_DAY = 86_400_000;
