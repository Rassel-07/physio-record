import React, { useState } from 'react';
import { ArrowLeft, Edit3, FileText, Receipt, Trash2 } from 'lucide-react';
import type { ClinicProfile, PatientRecord } from '../types';
import { formatDateDDMMYYYY } from '../utils/numberToWords';
import { BillingInvoiceSheet, ClinicalRecordSheet } from './DocumentSheets';

interface PatientDetailProps {
  patient: PatientRecord;
  profile: ClinicProfile;
  showBackButton: boolean;
  onBack: () => void;
  onEdit: (patient: PatientRecord) => void;
  onMoveToBin: (patientId: string) => void;
  onNotify: (msg: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const PatientDetail: React.FC<PatientDetailProps> = ({
  patient,
  profile,
  showBackButton,
  onBack,
  onEdit,
  onMoveToBin,
  onNotify
}) => {
  const [activeSheet, setActiveSheet] = useState<'record' | 'bill' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <section className="panel panel-pad" aria-label="Patient Record Details">
      <div className="detail-header">
        <div className="detail-identity">
          {showBackButton && (
            <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to patients">
              <ArrowLeft size={18} strokeWidth={1.5} />
            </button>
          )}
          <div
            className="avatar-circle"
            style={{ backgroundColor: '#AD1457' }}
            aria-hidden="true"
          >
            {getInitials(patient.fullName)}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2
              data-testid="detail-patient-name"
              style={{ margin: 0, fontSize: '1.15rem', fontWeight: 600, overflowWrap: 'break-word' }}
            >
              {patient.fullName}
            </h2>
            <div className="chip-row">
              <span className="badge tabular">{patient.age} yrs</span>
              <span className="badge">{patient.sex}</span>
              <span className="badge badge-accent tabular">{patient.patientNo}</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => onEdit(patient)}>
            <Edit3 size={16} strokeWidth={1.5} />
            <span>Edit</span>
          </button>
          {!confirmDelete ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={16} strokeWidth={1.5} />
              <span>Move to Bin</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setConfirmDelete(false);
                onMoveToBin(patient.id);
              }}
            >
              <span>Confirm Move to Bin</span>
            </button>
          )}
        </div>
      </div>

      {/* Strictly separated 2 document options: Print Record vs Print Bill */}
      <div style={{ marginTop: '0.9rem' }}>
        <div className="field-label" style={{ marginBottom: '0.45rem' }}>
          Printable Clinic Documents
        </div>
        <div className="doc-action-grid" data-testid="document-options-grid">
          <button
            type="button"
            className="doc-option-card"
            onClick={() => setActiveSheet('record')}
            data-testid="open-record-pdf-option"
          >
            <div className="doc-option-title">
              <FileText size={18} strokeWidth={1.5} color="var(--primary)" />
              <span>Print Clinical Record</span>
            </div>
            <div className="doc-option-desc">
              2-page clinical assessment PDF — print, download, or share
            </div>
          </button>

          <button
            type="button"
            className="doc-option-card is-bill"
            onClick={() => setActiveSheet('bill')}
            data-testid="open-bill-pdf-option"
          >
            <div className="doc-option-title">
              <Receipt size={18} strokeWidth={1.5} color="var(--secondary)" />
              <span>Print Billing Invoice</span>
            </div>
            <div className="doc-option-desc">
              Clinic receipt &amp; session invoice PDF — edit charges, print, download, or share
            </div>
          </button>
        </div>
      </div>

      <div className="field-card">
        <div className="field-label">Condition / Chief Complaint</div>
        <div className="field-value">{patient.condition}</div>
      </div>

      <div className="field-card">
        <div className="field-label">Treatment Plan</div>
        <div className="field-value">{patient.treatment}</div>
      </div>

      {patient.refDoctor && (
        <div className="field-card">
          <div className="field-label">Referring Doctor</div>
          <div className="field-value">{patient.refDoctor}</div>
        </div>
      )}

      <div className="chip-row" style={{ marginTop: '0.85rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
        <span className="tabular">Added: {formatDateDDMMYYYY(patient.createdAtEpochMs)}</span>
        <span>•</span>
        <span className="tabular">Updated: {formatDateDDMMYYYY(patient.updatedAtEpochMs)}</span>
      </div>

      {activeSheet === 'record' && (
        <ClinicalRecordSheet
          patient={patient}
          profile={profile}
          onClose={() => setActiveSheet(null)}
          onNotify={onNotify}
        />
      )}

      {activeSheet === 'bill' && (
        <BillingInvoiceSheet
          patient={patient}
          profile={profile}
          onClose={() => setActiveSheet(null)}
          onNotify={onNotify}
        />
      )}
    </section>
  );
};
