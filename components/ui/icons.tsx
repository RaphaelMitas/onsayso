import type { ReactNode } from 'react';

function icon(shape: ReactNode) {
  return function Icon({ className = 'size-4.5' }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`flex-none ${className}`}
      >
        {shape}
      </svg>
    );
  };
}

export const ToolsIcon = icon(
  <>
    <rect x="3" y="3" width="5.5" height="5.5" rx="1.5" />
    <rect x="11.5" y="3" width="5.5" height="5.5" rx="1.5" />
    <rect x="3" y="11.5" width="5.5" height="5.5" rx="1.5" />
    <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.5" />
  </>,
);
export const RequestsIcon = icon(
  <path d="M3 11.5 5 4h10l2 7.5V15a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 15v-3.5h4l1 2h4l1-2h4" />,
);
export const GroupsIcon = icon(
  <>
    <circle cx="7.5" cy="10" r="4.75" />
    <path d="M10.6 6.1a4.75 4.75 0 1 1 0 7.8" />
  </>,
);
export const ActivityIcon = icon(
  <>
    <circle cx="10" cy="10" r="7" />
    <path d="M10 6v4l2.5 2" />
  </>,
);
export const ConnectIcon = icon(<path d="M7 3v4M13 3v4M5 7h10v2.5a5 5 0 0 1-10 0V7ZM10 14.5V17" />);
export const AccessIcon = icon(
  <>
    <circle cx="6.5" cy="13.5" r="3.5" />
    <path d="m9 11 7.5-7.5M13 7l2.5 2.5" />
  </>,
);
export const UsageIcon = icon(<path d="M4 16.5V11M10 16.5v-13M16 16.5V8" />);
export const WatchIcon = icon(<path d="M3.5 4.5h13v9h-7l-4 3v-3h-2zM7 8h6M7 10.5h3.5" />);
export const SettingsIcon = icon(
  <>
    <path d="M3 6h7M14 6h3M3 14h3M10 14h7" />
    <circle cx="12" cy="6" r="2" />
    <circle cx="8" cy="14" r="2" />
  </>,
);
export const ChangesIcon = icon(<path d="M4 5h8M4 10h12M4 15h6M14.5 13v4M12.5 15h4" />);
export const PauseIcon = icon(<path d="M7 4.5v11M13 4.5v11" strokeWidth="2.5" />);
export const CalendarIcon = icon(
  <>
    <rect x="3.5" y="4.5" width="13" height="12" rx="2" />
    <path d="M3.5 8.5h13M7 3v3M13 3v3" />
  </>,
);
export const MoreIcon = icon(<path d="M4 10h.01M10 10h.01M16 10h.01" strokeWidth="2.5" />);
export const SearchIcon = icon(
  <>
    <circle cx="9" cy="9" r="5.5" />
    <path d="m13 13 4 4" />
  </>,
);
export const CloseIcon = icon(<path d="m5 5 10 10M15 5 5 15" />);
export const CopyIcon = icon(
  <>
    <rect x="7" y="7" width="10" height="10" rx="2" />
    <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
  </>,
);
export const DoneIcon = icon(<path d="m4 10.5 4 4 8-9" />);
export const NextIcon = icon(<path d="m8 5 5 5-5 5" />);
export const BackIcon = icon(<path d="m12 5-5 5 5 5" />);
export const OutIcon = icon(
  <path d="M8 4H5a1.5 1.5 0 0 0-1.5 1.5V15A1.5 1.5 0 0 0 5 16.5h9.5A1.5 1.5 0 0 0 16 15v-3M11 3.5h5.5V9M16 4l-7 7" />,
);
export const PlusIcon = icon(<path d="M10 4v12M4 10h12" />);
export const LeaveIcon = icon(
  <path d="M8 3.5H5A1.5 1.5 0 0 0 3.5 5v10A1.5 1.5 0 0 0 5 16.5h3M13 6.5l3.5 3.5-3.5 3.5M16.5 10H8" />,
);
export const ChevronIcon = icon(<path d="m5 8 5 5 5-5" strokeWidth="2" />);
export const LockIcon = icon(
  <>
    <rect x="4" y="9" width="12" height="8" rx="2" />
    <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
  </>,
);
export const PersonIcon = icon(
  <>
    <circle cx="10" cy="7" r="3" />
    <path d="M4.5 16.5c.7-3 2.8-4.5 5.5-4.5s4.8 1.5 5.5 4.5" />
  </>,
);
export const PlayIcon = icon(<path d="M6.5 4.5v11l9-5.5-9-5.5Z" />);
export const PhoneIcon = icon(
  <>
    <rect x="5.5" y="2.5" width="9" height="15" rx="2" />
    <path d="M9 15h2" />
  </>,
);
