import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'play'
  | 'pause'
  | 'next'
  | 'prev'
  | 'backward30'
  | 'forward10'
  | 'shuffle'
  | 'repeat'
  | 'repeat1'
  | 'star'
  | 'trash'
  | 'folder'
  | 'folderPlus'
  | 'clock'
  | 'refresh'
  | 'more'
  | 'ellipsis'
  | 'sort'
  | 'close'
  | 'chevronDown'
  | 'check'
  | 'sliders'
  | 'fullscreen'
  | 'film'
  | 'music'
  | 'drag'
  | 'plus';

/** Hand-drawn 24×24 stroke icons (SF Symbols-inspired) so no icon font is required. */
const ICONS: Record<IconName, ReactNode> = {
  play: (
    <path
      d="M8 5.3v13.4a.9.9 0 0 0 1.4.8l10.2-6.7a.9.9 0 0 0 0-1.6L9.4 4.5A.9.9 0 0 0 8 5.3Z"
      fill="currentColor"
      stroke="none"
    />
  ),
  pause: (
    <>
      <rect x="6.2" y="4.8" width="4.2" height="14.4" rx="1.3" fill="currentColor" stroke="none" />
      <rect x="13.6" y="4.8" width="4.2" height="14.4" rx="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  next: (
    <>
      <path
        d="M4.8 5.5v13a.9.9 0 0 0 1.4.8l9.4-6.5a.9.9 0 0 0 0-1.6L6.2 4.7a.9.9 0 0 0-1.4.8Z"
        fill="currentColor"
        stroke="none"
      />
      <path d="M19 5v14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  prev: (
    <>
      <path
        d="M19.2 5.5v13a.9.9 0 0 1-1.4.8l-9.4-6.5a.9.9 0 0 1 0-1.6l9.4-6.5a.9.9 0 0 1 1.4.8Z"
        fill="currentColor"
        stroke="none"
      />
      <path d="M5 5v14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  backward30: (
    <>
      <path d="M12 4.8a7.2 7.2 0 1 0 6.9 5.2" />
      <path d="M3.9 6.2l1.7 3.9 3.9-1.9" />
      <text x="12" y="15.2" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="currentColor" stroke="none">
        30
      </text>
    </>
  ),
  forward10: (
    <>
      <path d="M12 4.8a7.2 7.2 0 1 1-6.9 5.2" />
      <path d="M20.1 6.2l-1.7 3.9-3.9-1.9" />
      <text x="12" y="15.2" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="currentColor" stroke="none">
        10
      </text>
    </>
  ),
  shuffle: (
    <>
      <path d="M3 7h3.2c2 0 3.3.9 4.5 2.6l2.6 3.8c1.2 1.7 2.5 2.6 4.5 2.6H21" />
      <path d="m18 13 3 3-3 3" />
      <path d="M3 17h3.2c1.5 0 2.6-.5 3.5-1.4" />
      <path d="M13.3 8.4c.9-.9 2-1.4 3.5-1.4H21" />
      <path d="m18 4 3 3-3 3" />
    </>
  ),
  repeat: (
    <>
      <path d="M4 11.2V9.6A2.6 2.6 0 0 1 6.6 7H20" />
      <path d="m17 4 3 3-3 3" />
      <path d="M20 12.8v1.6a2.6 2.6 0 0 1-2.6 2.6H4" />
      <path d="m7 20-3-3 3-3" />
    </>
  ),
  repeat1: (
    <>
      <path d="M4 11.2V9.6A2.6 2.6 0 0 1 6.6 7H20" />
      <path d="m17 4 3 3-3 3" />
      <path d="M20 12.8v1.6a2.6 2.6 0 0 1-2.6 2.6H4" />
      <path d="m7 20-3-3 3-3" />
      <text x="12" y="14.6" textAnchor="middle" fontSize="7.6" fontWeight="700" fill="currentColor" stroke="none">
        1
      </text>
    </>
  ),
  star: (
    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
  ),
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9.4 7V5.2A1.2 1.2 0 0 1 10.6 4h2.8a1.2 1.2 0 0 1 1.2 1.2V7" />
      <path d="M6.3 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.8a1.5 1.5 0 0 0 1.5-1.4l.8-12" />
      <path d="M10 11v5.5M14 11v5.5" />
    </>
  ),
  folder: (
    <path d="M3.5 7.4a2 2 0 0 1 2-2h3.7l2 2.2h7.3a2 2 0 0 1 2 2v7.6a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
  ),
  folderPlus: (
    <>
      <path d="M3.5 7.4a2 2 0 0 1 2-2h3.7l2 2.2h7.3a2 2 0 0 1 2 2v7.6a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
      <path d="M12 11.6v4.6M9.7 13.9h4.6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7.4V12l3 1.9" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.6 12a7.6 7.6 0 1 1-2.2-5.4" />
      <path d="M19.8 4.4v4.4h-4.4" />
    </>
  ),
  more: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <circle cx="8" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="16" cy="12" r="1.15" fill="currentColor" stroke="none" />
    </>
  ),
  ellipsis: (
    <>
      <circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  sort: (
    <>
      <path d="M7 4.5v15M4 16.5l3 3 3-3" />
      <path d="M17 19.5v-15M14 7.5l3-3 3 3" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  chevronDown: <path d="m5.5 9 6.5 6.5L18.5 9" />,
  check: <path d="m5 12.6 4.6 4.6L19 7.4" />,
  sliders: (
    <>
      <path d="M4 7h9.2M19 7h1M4 12h2.2M12 12h8M4 17h7.2M17 17h3" />
      <circle cx="16.1" cy="7" r="2.1" />
      <circle cx="9" cy="12" r="2.1" />
      <circle cx="14" cy="17" r="2.1" />
    </>
  ),
  fullscreen: (
    <path d="M4.5 9.2V4.5h4.7M19.5 9.2V4.5h-4.7M4.5 14.8v4.7h4.7M19.5 14.8v4.7h-4.7" />
  ),
  film: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
      <path d="M7.6 4.5v15M16.4 4.5v15" />
      <path d="M3.5 9.5h4.1M16.4 9.5h4.1M3.5 14.5h4.1M16.4 14.5h4.1" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V6.6l10-2.1v11.1" />
      <ellipse cx="6.5" cy="18" rx="2.6" ry="2.2" />
      <ellipse cx="16.5" cy="15.6" rx="2.6" ry="2.2" />
    </>
  ),
  drag: <path d="M5 8.2h14M5 12h14M5 15.8h14" />,
  plus: <path d="M12 5v14M5 12h14" />,
};

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
  /** When true the icon is filled (e.g. an active favorite star). */
  filled?: boolean;
}

export function Icon({ name, size = 22, filled = false, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {ICONS[name]}
    </svg>
  );
}
