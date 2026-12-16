import React, { useMemo, useState } from 'react';
import { Download, FileText, Plus, Printer, Receipt, Share2, Trash2, X } from 'lucide-react';
import { generateBillingInvoicePdf } from '../pdf/billingInvoicePdf';
import { generateClinicalRecordPdf } from '../pdf/clinicalRecordPdf';
import { downloadPdfBytes, printPdfBytes, sharePdfBytes } from '../pdf/pdfActions';
import { sanitizeFileSegment } from '../pdf/pdfHelpers';
import type { BillingLineItem, ClinicProfile, PatientRecord } from '../types';
import { amountToIndianWords, formatDateDDMMYYYY, formatRupeesNumber } from '../utils/numberToWords';

interface ClinicalRecordSheetProps {
  patient: PatientRecord;
  profile: ClinicProfile;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const ClinicalRecordSheet: React.FC<ClinicalRecordSheetProps> = ({
  patient,
  profile,
  onClose,
  onNotify
}) => {
  const [busy, setBusy] = useState(false);

  const fileName = useMemo(
    () => `ThrissurRehab_Record_${sanitizeFileSegment(patient.fullName)}.pdf`,
    [patient.fullName]
  );

  const handleAction = async (mode: 'print' | 'download' | 'share') => {
    setBusy(true);
    try {
      const bytes = await generateClinicalRecordPdf(patient, profile);
      if (mode === 'print') {
        printPdfBytes(bytes);
        onNotify('Opened Clinical Record for printing');
      } else if (mode === 'download') {
        downloadPdfBytes(bytes, fileName);
        onNotify(`Downloaded ${fileName}`);
      } else {
        const res = await sharePdfBytes(bytes, fileName, `${patient.fullName} — Clinical Record`);
        if (res === 'shared') onNotify('Shared Clinical Record PDF');
        else if (res === 'downloaded') onNotify(`Share unavailable in browser; downloaded ${fileName}`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to generate Clinical Record PDF');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-sheet-title"
      data-testid="clinical-record-sheet"
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <FileText size={20} strokeWidth={1.5} color="var(--primary)" />
            <h2 id="record-sheet-title" className="modal-title">
              Clinical Record PDF
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close record sheet">
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div className="field-card" style={{ marginTop: 0 }}>
          <div className="field-label">Document Summary (A4 Assessment Sheet)</div>
          <div className="field-value" style={{ fontSize: '0.9rem' }}>
            <div><strong>Patient:</strong> {patient.fullName} ({patient.age} yrs, {patient.sex})</div>
            <div className="tabular"><strong>Patient No.:</strong> {patient.patientNo}</div>
            <div><strong>Condition:</strong> {patient.condition}</div>
            <div><strong>Treatment Plan:</strong> {patient.treatment}</div>
          </div>
        </div>

        <p style={{ margin: '0.85rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          Multi-line names, Chief complaint, and Treatment Plan wrap onto aligned baselines with automatic overflow pages when needed.
        </p>

        <div className="export-actions-bar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void handleAction('print')}
            data-testid="record-print-btn"
          >
            <Printer size={17} strokeWidth={1.5} />
            <span>Print Record PDF</span>
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void handleAction('download')}
            data-testid="record-download-btn"
          >
            <Download size={17} strokeWidth={1.5} />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void handleAction('share')}
            data-testid="record-share-btn"
          >
            <Share2 size={17} strokeWidth={1.5} />
            <span>Share PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface BillingInvoiceSheetProps {
  patient: PatientRecord;
  profile: ClinicProfile;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const BillingInvoiceSheet: React.FC<BillingInvoiceSheetProps> = ({
  patient,
  profile,
  onClose,
  onNotify
}) => {
  const [billDate, setBillDate] = useState(formatDateDDMMYYYY());
  const [patientNo, setPatientNo] = useState(patient.patientNo);
  const [refDoctor, setRefDoctor] = useState(patient.refDoctor);
  const [items, setItems] = useState<BillingLineItem[]>([
    {
      id: 'item-1',
      particulars: patient.treatment || patient.condition || 'Physiotherapy Session',
      sessions: '1',
      amount: 500
    }
  ]);
  const [busy, setBusy] = useState(false);

  const totalAmount = items.reduce(
    (sum, item) => sum + (Number.isFinite(item.amount) ? Math.max(0, item.amount) : 0),
    0
  );

  const fileName = useMemo(
    () => `ThrissurRehab_Bill_${sanitizeFileSegment(patient.fullName)}.pdf`,
    [patient.fullName]
  );

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}-${prev.length + 1}`,
        particulars: '',
        sessions: '1',
        amount: 0
      }
    ]);
  };

  const updateItem = (id: string, patch: Partial<BillingLineItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeItem = (id: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.id !== id) : prev));
  };

  const handleAction = async (mode: 'print' | 'download' | 'share') => {
    setBusy(true);
    try {
      const bytes = await generateBillingInvoicePdf(patient, profile, {
        billDate: billDate.trim() || formatDateDDMMYYYY(),
        patientNo: patientNo.trim() || patient.patientNo,
        refDoctor: refDoctor.trim(),
        items
      });
      if (mode === 'print') {
        printPdfBytes(bytes);
        onNotify('Opened Billing Invoice for printing');
      } else if (mode === 'download') {
        downloadPdfBytes(bytes, fileName);
        onNotify(`Downloaded ${fileName}`);
      } else {
        const res = await sharePdfBytes(bytes, fileName, `${patient.fullName} — Billing Invoice`);
        if (res === 'shared') onNotify('Shared Billing Invoice PDF');
        else if (res === 'downloaded') onNotify(`Share unavailable in browser; downloaded ${fileName}`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to generate Billing Invoice PDF');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-sheet-title"
      data-testid="billing-invoice-sheet"
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Receipt size={20} strokeWidth={1.5} color="var(--secondary)" />
            <h2 id="bill-sheet-title" className="modal-title">
              Billing Invoice PDF
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close billing sheet">
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 9rem), 1fr))',
            gap: '0.65rem'
          }}
        >
          <div className="form-group">
            <label className="input-label" htmlFor="bill-pno">
              Patient&apos;s Number
            </label>
            <input
              id="bill-pno"
              className="input-control tabular"
              value={patientNo}
              onChange={(e) => setPatientNo(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="input-label" htmlFor="bill-date">
              Bill Date
            </label>
            <input
              id="bill-date"
              className="input-control tabular"
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="input-label" htmlFor="bill-ref-doctor">
              Ref. Doctor
            </label>
            <input
              id="bill-ref-doctor"
              className="input-control"
              value={refDoctor}
              onChange={(e) => setRefDoctor(e.target.value)}
              placeholder="Optional"
            />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
          <span className="input-label" style={{ margin: 0 }}>
            Particulars &amp; Sessions
          </span>
          <button type="button" className="btn" onClick={addItem} data-testid="bill-add-item">
            <Plus size={16} strokeWidth={1.5} />
            <span>Add Item</span>
          </button>
        </div>

        {items.map((item, idx) => (
          <div key={item.id} className="bill-item-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.45rem' }}>
              <span className="tabular" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Sl. No. {idx + 1}
              </span>
              {items.length > 1 && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ minHeight: '36px', minWidth: '36px' }}
                  onClick={() => removeItem(item.id)}
                  aria-label={`Remove item ${idx + 1}`}
                >
                  <Trash2 size={15} strokeWidth={1.5} />
                </button>
              )}
            </div>

            <label className="input-label" htmlFor={`part-${item.id}`}>
              Particulars
            </label>
            <input
              id={`part-${item.id}`}
              className="input-control"
              value={item.particulars}
              onChange={(e) => updateItem(item.id, { particulars: e.target.value })}
              placeholder="e.g. Physiotherapy treatment & modalities"
            />

            <div className="bill-item-metrics">
              <div>
                <label className="input-label" htmlFor={`sess-${item.id}`}>
                  Session
                </label>
                <input
                  id={`sess-${item.id}`}
                  className="input-control tabular"
                  value={item.sessions}
                  onChange={(e) => updateItem(item.id, { sessions: e.target.value })}
                  placeholder="1"
                />
              </div>
              <div>
                <label className="input-label" htmlFor={`amt-${item.id}`}>
                  Amount (₹)
                </label>
                <input
                  id={`amt-${item.id}`}
                  className="input-control tabular"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="1"
                  value={Number.isFinite(item.amount) ? String(item.amount) : '0'}
                  onChange={(e) => {
                    const parsed = parseFloat(e.target.value);
                    updateItem(item.id, { amount: Number.isFinite(parsed) ? parsed : 0 });
                  }}
                />
              </div>
            </div>
          </div>
        ))}

        <div className="field-card" style={{ marginTop: '0.6rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600 }}>Total Amount</span>
            <span className="tabular" style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary)' }}>
              ₹ {formatRupeesNumber(totalAmount)}
            </span>
          </div>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
            Rupees {amountToIndianWords(totalAmount)}
          </div>
        </div>

        <div className="export-actions-bar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void handleAction('print')}
            data-testid="bill-print-btn"
          >
            <Printer size={17} strokeWidth={1.5} />
            <span>Print Bill PDF</span>
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void handleAction('download')}
            data-testid="bill-download-btn"
          >
            <Download size={17} strokeWidth={1.5} />
            <span>Download Bill PDF</span>
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void handleAction('share')}
            data-testid="bill-share-btn"
          >
            <Share2 size={17} strokeWidth={1.5} />
            <span>Share Bill PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
