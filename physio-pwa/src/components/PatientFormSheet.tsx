import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { PatientRecord, PatientSex } from '../types';

interface PatientFormSheetProps {
  initialPatient: PatientRecord | null;
  onCancel: () => void;
  onSave: (data: {
    id?: string;
    fullName: string;
    age: number;
    sex: PatientSex;
    condition: string;
    treatment: string;
  }) => Promise<void>;
}

export const PatientFormSheet: React.FC<PatientFormSheetProps> = ({
  initialPatient,
  onCancel,
  onSave
}) => {
  const [fullName, setFullName] = useState(initialPatient?.fullName ?? '');
  const [ageText, setAgeText] = useState(initialPatient ? String(initialPatient.age) : '');
  const [sex, setSex] = useState<PatientSex>(initialPatient?.sex ?? 'Male');
  const [condition, setCondition] = useState(initialPatient?.condition ?? '');
  const [treatment, setTreatment] = useState(initialPatient?.treatment ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const parsedAge = Number(ageText.trim());
    if (!fullName.trim()) {
      setError('Patient full name is required');
      return;
    }
    if (!Number.isInteger(parsedAge) || parsedAge < 0 || parsedAge > 130) {
      setError('Enter a valid age between 0 and 130');
      return;
    }
    if (!condition.trim()) {
      setError('Condition / Chief complaint is required');
      return;
    }
    if (!treatment.trim()) {
      setError('Treatment plan is required');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: initialPatient?.id,
        fullName: fullName.trim(),
        age: parsedAge,
        sex,
        condition: condition.trim(),
        treatment: treatment.trim()
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save patient record');
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="patient-form-title">
      <div className="modal-sheet">
        <div className="modal-header">
          <h2 id="patient-form-title" className="modal-title">
            {initialPatient ? 'Edit Patient Record' : 'New Patient'}
          </h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close form">
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="input-label" htmlFor="p-fullname">
              Full Name *
            </label>
            <input
              id="p-fullname"
              className="input-control"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Subramanian Venkataraman"
              required
            />
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr))',
              gap: '0.75rem'
            }}
          >
            <div className="form-group">
              <label className="input-label" htmlFor="p-age">
                Age (yrs) *
              </label>
              <input
                id="p-age"
                className="input-control tabular"
                type="number"
                inputMode="numeric"
                min={0}
                max={130}
                value={ageText}
                onChange={(e) => setAgeText(e.target.value)}
                placeholder="42"
                required
              />
            </div>

            <div className="form-group">
              <label className="input-label" htmlFor="p-sex">
                Sex *
              </label>
              <select
                id="p-sex"
                className="select-control"
                value={sex}
                onChange={(e) => setSex(e.target.value as PatientSex)}
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="input-label" htmlFor="p-condition">
              Condition / Chief Complaint *
            </label>
            <textarea
              id="p-condition"
              className="textarea-control"
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              placeholder="Enter diagnosis or presenting complaint..."
              required
            />
          </div>

          <div className="form-group">
            <label className="input-label" htmlFor="p-treatment">
              Treatment Plan *
            </label>
            <textarea
              id="p-treatment"
              className="textarea-control"
              value={treatment}
              onChange={(e) => setTreatment(e.target.value)}
              placeholder="Enter modalities, exercises, session plan..."
              required
            />
          </div>

          {error && <p className="error-text" role="alert">{error}</p>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : initialPatient ? 'Save Changes' : 'Save Patient'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
