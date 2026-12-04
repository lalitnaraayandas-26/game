import React from 'react';
import type { VehicleClassId } from '@apex-horizon/shared';

export const ApexHorizonLogo: React.FC<{
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}> = ({ size = 'md', showTagline = false }) => {
  const iconDim = size === 'lg' ? 54 : size === 'sm' ? 30 : 40;
  const titleSize = size === 'lg' ? 34 : size === 'sm' ? 17 : 24;

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: size === 'sm' ? 10 : 14 }}>
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 64 64"
        fill="none"
        aria-label="Apex Horizon Emblem"
      >
        <defs>
          <linearGradient id="ahLogoBg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#111827" />
            <stop offset="100%" stopColor="#060911" />
          </linearGradient>
          <linearGradient id="ahLogoGrad" x1="12" y1="48" x2="52" y2="12" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f43f5e" />
            <stop offset="52%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
        </defs>
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="14"
          fill="url(#ahLogoBg)"
          stroke="rgba(56,189,248,0.45)"
          strokeWidth="2"
        />
        <path
          d="M11 45 C22 39, 42 39, 53 45"
          stroke="#38bdf8"
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.88"
        />
        <path d="M32 11 L50 47 L41 47 L32 28 L23 47 L14 47 Z" fill="url(#ahLogoGrad)" />
        <path d="M27 38 L37 38 L32 45 Z" fill="#f8fafc" />
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.05 }}>
        <div
          style={{
            fontSize: titleSize,
            fontWeight: 900,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            background: 'linear-gradient(90deg, #f8fafc 0%, #e2e8f0 55%, #38bdf8 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
          }}
        >
          APEX <span style={{ WebkitTextFillColor: '#f43f5e' }}>HORIZON</span>
        </div>
        {showTagline && (
          <span
            style={{
              fontSize: 11,
              letterSpacing: '0.26em',
              textTransform: 'uppercase',
              color: '#94a3b8',
              marginTop: 4,
              fontWeight: 600,
            }}
          >
            Open-World Championship Motorsport
          </span>
        )}
      </div>
    </div>
  );
};

export const ManufacturerBadge: React.FC<{
  badgeId: VehicleClassId;
  size?: number;
}> = ({ badgeId, size = 32 }) => {
  switch (badgeId) {
    case 'sports':
      // Kurogane Motors — Twin Forged Blades
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-label="Kurogane Motors Badge">
          <circle cx="20" cy="20" r="18" fill="#0f172a" stroke="#f43f5e" strokeWidth="2" />
          <path d="M12 28 L19 10 L22 10 L17 28 Z" fill="#f8fafc" />
          <path d="M20 28 L25 14 L29 14 L24 28 Z" fill="#f43f5e" />
        </svg>
      );
    case 'supercar':
      // Valken Dynamics — Delta Aero Wing
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-label="Valken Dynamics Badge">
          <polygon points="20,2 37,20 20,38 3,20" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
          <path d="M11 15 L20 29 L29 15 L24 15 L20 22 L16 15 Z" fill="#38bdf8" />
          <circle cx="20" cy="11" r="2.2" fill="#f8fafc" />
        </svg>
      );
    case 'muscle':
      // Ironforge Auto — Anvil Crest & V8 Bars
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-label="Ironforge Auto Badge">
          <path d="M8 6 H32 L36 16 L20 36 L4 16 Z" fill="#111827" stroke="#fb923c" strokeWidth="2" />
          <path d="M13 13 H27 L24 19 H16 Z" fill="#fb923c" />
          <path d="M16 21 H24 L20 29 Z" fill="#f8fafc" />
        </svg>
      );
    case 'sedan':
      // Aurelia Automotive — Sunburst Horizon Crest
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-label="Aurelia Automotive Badge">
          <rect x="4" y="4" width="32" height="32" rx="10" fill="#0f172a" stroke="#e2e8f0" strokeWidth="1.8" />
          <circle cx="20" cy="19" r="7" stroke="#38bdf8" strokeWidth="2.2" />
          <path d="M9 26 H31" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'suv':
      // TerraPeak Works — Twin Alpine Peaks
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-label="TerraPeak Works Badge">
          <polygon points="20,3 36,11 33,31 20,37 7,31 4,11" fill="#0f172a" stroke="#10b981" strokeWidth="2" />
          <path d="M9 27 L16 14 L22 23 L26 16 L31 27 Z" fill="#10b981" />
          <path d="M14 27 L19 19 L24 27 Z" fill="#f8fafc" opacity="0.85" />
        </svg>
      );
    case 'racing':
      // Scuderia Nova — Nova Star & Apex Chevron
      return (
        <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-label="Scuderia Nova Badge">
          <circle cx="20" cy="20" r="18" fill="#111827" stroke="#eab308" strokeWidth="2" />
          <path d="M20 7 L23.5 16.5 L33 20 L23.5 23.5 L20 33 L16.5 23.5 L7 20 L16.5 16.5 Z" fill="#eab308" />
          <circle cx="20" cy="20" r="3" fill="#0f172a" />
        </svg>
      );
  }
};

interface IconProps {
  size?: number;
  color?: string;
}

export const PlayIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M6 4L20 12L6 20V4Z" fill={color} />
  </svg>
);

export const GarageIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.1-2.1 2.4-2.2Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const CarIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M5 13l2-5h10l2 5M4 13h16v5h-2v-2H6v2H4v-5Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="7.5" cy="15.5" r="1.2" fill={color} />
    <circle cx="16.5" cy="15.5" r="1.2" fill={color} />
  </svg>
);

export const GlobeIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9" stroke={color} strokeWidth="2" />
    <path d="M3.5 12h17M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" stroke={color} strokeWidth="1.8" />
  </svg>
);

export const UsersIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="9" cy="8" r="3" stroke={color} strokeWidth="2" />
    <circle cx="16.5" cy="9" r="2.5" stroke={color} strokeWidth="1.8" />
    <path d="M3 19c0-3 2.7-5 6-5s6 2 6 5M15 14c2.8.2 5 2 5 5" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const SettingsIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="3" stroke={color} strokeWidth="2" />
    <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const ArrowLeftIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M19 12H5M11 6l-6 6 6 6" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const CopyIcon: React.FC<IconProps> = ({ size = 16, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="9" y="9" width="11" height="11" rx="2" stroke={color} strokeWidth="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke={color} strokeWidth="2" />
  </svg>
);

export const FlagIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M5 21V4M5 4h12l-2 4 2 4H5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const TimerIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="13" r="8" stroke={color} strokeWidth="2" />
    <path d="M12 9v4l2.5 2.5M9 3h6" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const FlameIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M12 3c2 3 6 5.5 6 10a6 6 0 1 1-12 0c0-2.5 1.3-4.6 3-6.2.2 1.7 1.2 2.7 2.2 2.7C11.4 7 11.4 4.8 12 3Z" stroke={color} strokeWidth="2" strokeLinejoin="round" />
  </svg>
);

export const HeadlightIcon: React.FC<IconProps> = ({ size = 18, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M14 6a6 6 0 0 0 0 12h2V6h-2Z" stroke={color} strokeWidth="2" />
    <path d="M4 9h4M3 12h5M4 15h4" stroke={color} strokeWidth="2" strokeLinecap="round" />
  </svg>
);
