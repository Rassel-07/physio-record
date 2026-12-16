import React from 'react';
import { Search, UserPlus, Users, X } from 'lucide-react';
import type { PatientRecord } from '../types';

interface PatientDirectoryProps {
  patients: PatientRecord[];
  searchQuery: string;
  selectedPatientId: string | null;
  onSearchChange: (q: string) => void;
  onSelectPatient: (id: string) => void;
  onAddPatient: () => void;
}

const AVATAR_COLORS = ['#AD1457', '#C95B1A', '#252C6B', '#8A2253', '#B35327', '#5D335B'];

function avatarColorFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const PatientDirectory: React.FC<PatientDirectoryProps> = ({
  patients,
  searchQuery,
  selectedPatientId,
  onSearchChange,
  onSelectPatient,
  onAddPatient
}) => {
  const trimmed = searchQuery.trim().toLowerCase();
  const sorted = [...patients].sort((a, b) =>
    a.fullName.localeCompare(b.fullName, undefined, { sensitivity: 'base' })
  );
  const filtered = trimmed
    ? sorted.filter((p) => p.fullName.toLowerCase().includes(trimmed))
    : sorted;

  // Group contacts alphabetically like a phone contacts directory
  const groups = new Map<string, PatientRecord[]>();
  for (const p of filtered) {
    const ch = p.fullName.trim().charAt(0).toUpperCase();
    const key = /[A-Z]/.test(ch) ? ch : '#';
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  }

  return (
    <aside className="panel" aria-label="Patient Directory">
      <div className="panel-pad" style={{ borderBottom: '1px solid var(--border)' }}>
        <div className="search-box">
          <Search size={17} strokeWidth={1.5} className="search-icon" />
          <input
            type="search"
            className="search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search patients by name"
            aria-label="Search patients by name"
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          )}
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: '0.6rem',
            fontSize: '0.8rem',
            color: 'var(--text-secondary)'
          }}
        >
          <span className="tabular">
            {filtered.length} {filtered.length === 1 ? 'patient' : 'patients'}
          </span>
          <button type="button" className="btn btn-primary" onClick={onAddPatient} data-testid="add-patient-btn">
            <UserPlus size={16} strokeWidth={1.5} />
            <span>Add Patient</span>
          </button>
        </div>
      </div>

      {patients.length === 0 ? (
        <div className="empty-state">
          <Users size={36} strokeWidth={1.4} color="var(--primary)" style={{ marginBottom: '0.6rem' }} />
          <div style={{ fontWeight: 600, color: 'var(--text)' }}>No patients saved yet</div>
          <p style={{ margin: '0.35rem auto 1rem', maxWidth: '28ch', fontSize: '0.88rem' }}>
            Add your first patient to create encrypted clinical records and printable bills offline.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <Search size={32} strokeWidth={1.4} color="var(--text-muted)" style={{ marginBottom: '0.5rem' }} />
          <div style={{ fontWeight: 600, color: 'var(--text)' }}>No matching patients</div>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem' }}>
            Try another spelling or clear the search filter.
          </p>
        </div>
      ) : (
        <div role="list">
          {Array.from(groups.entries()).map(([letter, list]) => (
            <div key={letter}>
              <div className="letter-header">{letter}</div>
              {list.map((patient) => (
                <button
                  key={patient.id}
                  type="button"
                  role="listitem"
                  className={`patient-row ${selectedPatientId === patient.id ? 'selected' : ''}`}
                  onClick={() => onSelectPatient(patient.id)}
                >
                  <span
                    className="avatar-circle"
                    style={{ backgroundColor: avatarColorFor(patient.fullName) }}
                    aria-hidden="true"
                  >
                    {getInitials(patient.fullName)}
                  </span>
                  <span className="patient-row-text">
                    <div className="patient-row-name">{patient.fullName}</div>
                    <div className="patient-row-sub">
                      {patient.condition} • {patient.age}y {patient.sex}
                    </div>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
};
