import React, { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { getDaysRemainingInBin } from '../storage/vaultDb';
import type { PatientRecord } from '../types';

interface BinViewProps {
  deletedPatients: PatientRecord[];
  onRestore: (id: string) => void;
  onDeleteForever: (id: string) => void;
  onEmptyBin: () => void;
}

export const BinView: React.FC<BinViewProps> = ({
  deletedPatients,
  onRestore,
  onDeleteForever,
  onEmptyBin
}) => {
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  return (
    <section className="panel panel-pad" aria-label="15-Day Recycle Bin">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
          marginBottom: '1rem'
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 600 }}>Recycle Bin</h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Deleted patient records stay here for up to 15 days before automatic permanent removal.
          </p>
        </div>

        {deletedPatients.length > 0 && (
          !confirmEmpty ? (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmEmpty(true)}>
              <Trash2 size={16} strokeWidth={1.5} />
              <span>Empty Bin</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setConfirmEmpty(false);
                onEmptyBin();
              }}
            >
              <span>Confirm Empty Bin</span>
            </button>
          )
        )}
      </div>

      {deletedPatients.length === 0 ? (
        <div className="empty-state">
          <Trash2 size={34} strokeWidth={1.4} color="var(--text-muted)" style={{ marginBottom: '0.5rem' }} />
          <div style={{ fontWeight: 600, color: 'var(--text)' }}>Recycle Bin is empty</div>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem' }}>
            Moved records stay recoverable here for 15 days.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          {deletedPatients.map((patient) => {
            const daysLeft = getDaysRemainingInBin(patient.deletedAtEpochMs ?? Date.now());
            return (
              <div
                key={patient.id}
                className="field-card"
                style={{
                  marginTop: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  flexWrap: 'wrap'
                }}
              >
                <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                  <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{patient.fullName}</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                    {patient.condition}
                  </div>
                  <span className="badge badge-accent tabular" style={{ marginTop: '0.4rem' }}>
                    {daysLeft === 0 ? 'Expires today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn" onClick={() => onRestore(patient.id)}>
                    <RotateCcw size={15} strokeWidth={1.5} />
                    <span>Restore</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => onDeleteForever(patient.id)}
                  >
                    <Trash2 size={15} strokeWidth={1.5} />
                    <span>Delete Forever</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
