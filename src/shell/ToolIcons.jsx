const iconClass = 'shell-dash__icon-svg';

export const TOOL_ICONS = {
  endpoint: () => (
    <svg className={iconClass} viewBox="0 0 48 48" fill="none" aria-hidden>
      <rect x="8" y="28" width="8" height="12" rx="1" fill="currentColor" opacity="0.9" />
      <rect x="20" y="20" width="8" height="20" rx="1" fill="currentColor" opacity="0.7" />
      <rect x="32" y="12" width="8" height="28" rx="1" fill="currentColor" />
      <path d="M6 40h36" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.35" />
    </svg>
  ),
  colony: () => (
    <svg className={iconClass} viewBox="0 0 48 48" fill="none" aria-hidden>
      <circle cx="24" cy="24" r="17" stroke="currentColor" strokeWidth="2" opacity="0.45" />
      <circle cx="17" cy="20" r="2.5" fill="currentColor" />
      <circle cx="27" cy="18" r="2" fill="currentColor" opacity="0.8" />
      <circle cx="22" cy="28" r="2.2" fill="currentColor" opacity="0.9" />
      <circle cx="31" cy="27" r="1.8" fill="currentColor" opacity="0.65" />
      <circle cx="15" cy="29" r="1.6" fill="currentColor" opacity="0.55" />
    </svg>
  ),
  gel: () => (
    <svg className={iconClass} viewBox="0 0 48 48" fill="none" aria-hidden>
      <rect x="10" y="14" width="28" height="22" rx="2" stroke="currentColor" strokeWidth="2" opacity="0.5" />
      <rect x="16" y="20" width="16" height="10" rx="1" stroke="currentColor" strokeWidth="2" />
      <line x1="10" y1="38" x2="38" y2="38" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.35" />
    </svg>
  ),
  qpcr: () => (
    <svg className={iconClass} viewBox="0 0 48 48" fill="none" aria-hidden>
      <rect x="8" y="26" width="6" height="10" rx="1" fill="currentColor" opacity="0.55" />
      <rect x="17" y="18" width="6" height="18" rx="1" fill="currentColor" opacity="0.75" />
      <rect x="26" y="12" width="6" height="24" rx="1" fill="currentColor" />
      <rect x="35" y="22" width="6" height="14" rx="1" fill="currentColor" opacity="0.65" />
      <path d="M6 38h38" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.35" />
    </svg>
  ),
  figure: () => (
    <svg className={iconClass} viewBox="0 0 48 48" fill="none" aria-hidden>
      <rect x="8" y="10" width="32" height="28" rx="2" stroke="currentColor" strokeWidth="2" opacity="0.45" />
      <path d="M14 30l6-8 5 5 7-10 4 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="14" cy="30" r="1.5" fill="currentColor" />
      <circle cx="20" cy="22" r="1.5" fill="currentColor" />
      <circle cx="25" cy="27" r="1.5" fill="currentColor" />
      <circle cx="32" cy="17" r="1.5" fill="currentColor" />
    </svg>
  ),
  sequence: () => (
    <svg className={iconClass} viewBox="0 0 48 48" fill="none" aria-hidden>
      <path
        d="M10 14h20M10 22h26M10 30h18"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.4"
      />
      <path
        d="M28 12c6 2 8 6 8 12s-2 10-8 12M32 14v20"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="12" cy="14" r="2" fill="currentColor" />
      <circle cx="12" cy="22" r="2" fill="currentColor" opacity="0.85" />
      <circle cx="12" cy="30" r="2" fill="currentColor" opacity="0.7" />
    </svg>
  ),
};

export function ToolIcon({ name }) {
  const Icon = TOOL_ICONS[name] ?? TOOL_ICONS.endpoint;
  return <Icon />;
}
