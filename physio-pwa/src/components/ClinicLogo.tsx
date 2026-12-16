import React from 'react';

interface ClinicLogoProps {
  size?: number;
  className?: string;
}

export const ClinicLogo: React.FC<ClinicLogoProps> = ({ size = 40, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 108 108"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="PhysioRecord Clinic Mark"
    role="img"
    className={className}
  >
    <rect width="108" height="108" rx="24" fill="#FCF9FA" />
    <rect x="2" y="2" width="104" height="104" rx="22" stroke="#E0D5DA" strokeWidth="2.5" />
    {/* Head (Warm Burnt Orange) */}
    <circle cx="50.5" cy="31.5" r="5.2" fill="#D96722" />
    {/* Outstretched arms & upper torso (Vibrant Pinkish-Magenta) */}
    <path
      d="M31.5 41.5c0-1.8 1.5-3.2 3.2-3.2h38.6c1.8 0 3.2 1.4 3.2 3.2s-1.4 3.2-3.2 3.2H54.2v10.2c0 1.8-1.4 3.2-3.2 3.2s-3.2-1.4-3.2-3.2V44.7H34.7c-1.7 0-3.2-1.4-3.2-3.2z"
      fill="#B0155A"
    />
    {/* Lower thigh & supporting balancing leg (Warm Burnt Orange) */}
    <path
      d="M53.2 59.5h19.6c1.8 0 3.2 1.4 3.2 3.2s-1.4 3.2-3.2 3.2H56.1l-4.9 15.6c-0.5 1.7-2.3 2.6-4 2.1-1.7-0.5-2.6-2.3-2.1-4l5.1-16.8c0.4-1.9 1.6-3.3 3.0-3.3z"
      fill="#D96722"
    />
  </svg>
);
