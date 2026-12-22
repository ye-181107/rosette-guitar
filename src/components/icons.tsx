type P = { size?: number; strokeWidth?: number };
const base = (size: number, strokeWidth: number) =>
  ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }) as const;

export const TunerIcon = ({ size = 20, strokeWidth = 2 }: P) => (
  <svg {...base(size, strokeWidth)}><path d="M8 3v7a4 4 0 0 0 8 0V3M12 14v7" /></svg>
);
export const PickIcon = ({ size = 20, strokeWidth = 2 }: P) => (
  <svg {...base(size, strokeWidth)}><path d="M12 21.5C8 18 2.500 10.500 3 6.500 3.500 3.500 8 2.500 12 2.500s8.500 1 9 4c.500 4-5 11.500-9 15z" /></svg>
);
export const ChordIcon = ({ size = 20, strokeWidth = 2 }: P) => (
  <svg {...base(size, strokeWidth)}><path d="M4 4h16M4 4v17M12 4v17M20 4v17M4 12.5h16" /><circle cx="12" cy="8.3" r="1.7" fill="currentColor" /><circle cx="4" cy="17" r="1.7" fill="currentColor" /></svg>
);
export const StrumIcon = ({ size = 20, strokeWidth = 2 }: P) => (
  <svg {...base(size, strokeWidth)}><path d="M7 3v17M3 16l4 4 4-4M17 21V4M13 8l4-4 4 4" /></svg>
);
export const DownStroke = ({ size = 26, strokeWidth = 2.6 }: P) => <svg {...base(size, strokeWidth)}><path d="M12 3v18M5.500 14.500L12 21l6.500-6.500" /></svg>;
export const UpStroke = ({ size = 26, strokeWidth = 2.2 }: P) => <svg {...base(size, strokeWidth)}><path d="M12 21V6M6.500 11.500L12 6l5.500 5.500" /></svg>;
export const MutedStroke = ({ size = 26, strokeWidth = 2.6 }: P) => <svg {...base(size, strokeWidth)}><path d="M5.500 5.500l13 13M18.500 5.500l-13 13" /></svg>;
export const ShortStroke = ({ size = 26, strokeWidth = 2.6 }: P) => <svg {...base(size, strokeWidth)}><path d="M12 3v13M6.500 10.500L12 16l5.500-5.500M6 21h12" /></svg>;
export const PalmStroke = ({ size = 26, strokeWidth = 2.6 }: P) => <svg {...base(size, strokeWidth)}><path d="M12 3v13M6.500 10.500L12 16l5.500-5.500M4 21h2.500M10.700 21h2.600M17.500 21H20" /></svg>;
export const BassStroke = ({ size = 26, strokeWidth = 2 }: P) => <svg {...base(size, strokeWidth)}><circle cx="12" cy="12" r="5.500" fill="currentColor" /></svg>;
export const AmpIcon = ({ size = 20, strokeWidth = 2 }: P) => (
  <svg {...base(size, strokeWidth)}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M7 6.500h.01M11 6.500h.01" /><circle cx="12" cy="14.500" r="3" /></svg>
);
