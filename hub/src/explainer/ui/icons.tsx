import { BackIcon as Back, DownIcon as Down, Icon, RedoIcon as Redo, UndoIcon as Undo, UpIcon as Up } from "../../studio/icons.js";

const prefix = "xp";
export const BackIcon = () => <Back prefix={prefix} />;
export const UndoIcon = () => <Undo prefix={prefix} />;
export const RedoIcon = () => <Redo prefix={prefix} />;
export const DownIcon = () => <Down prefix={prefix} />;
export const UpIcon = () => <Up prefix={prefix} />;

export const PlayIcon = ({ size }: { size?: number }) => (
  <Icon prefix={prefix} size={size}>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
  </Icon>
);
export const PauseIcon = ({ size }: { size?: number }) => (
  <Icon prefix={prefix} size={size}>
    <path d="M9 6v12M15 6v12" stroke-width="3" />
  </Icon>
);
export const BeforeIcon = () => (
  <Icon prefix={prefix}>
    <path d="M17 6l-8 6 8 6zM6 6v12" />
  </Icon>
);
export const NextIcon = () => (
  <Icon prefix={prefix}>
    <path d="M7 6l8 6-8 6zM18 6v12" />
  </Icon>
);
export const VoiceIcon = ({ on }: { on: boolean }) => (
  <Icon prefix={prefix}>
    <path d="M4 10v4h3.5L12 18V6L7.5 10z" />
    {on ? <path d="M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10" /> : <path d="M16 10l4.5 4.5M20.5 10L16 14.5" />}
  </Icon>
);
export const WordsIcon = ({ on }: { on: boolean }) => (
  <Icon prefix={prefix}>
    <rect x="3" y="6" width="18" height="12" rx="2.5" />
    {on ? <path d="M7 14h6M15.5 14H17M7 10.5h2M11 10.5h6" /> : <path d="M7 15l10-6" />}
  </Icon>
);
export const WideIcon = () => (
  <Icon prefix={prefix}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </Icon>
);
export const FilmIcon = ({ size }: { size?: number }) => (
  <Icon prefix={prefix} size={size}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M8 5v14M16 5v14M3 10h5M3 14h5M16 10h5M16 14h5" />
  </Icon>
);
export const GoIcon = () => (
  <Icon prefix={prefix} size={18}>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);
export const PlusIcon = () => (
  <Icon prefix={prefix}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const PartsIcon = () => (
  <Icon prefix={prefix}>
    <path d="M4 5h6v6H4zM4 15h6v4H4zM14 7h6M14 11h4M14 17h6" />
  </Icon>
);
export const NewFilm = () => (
  <svg class="xp-blank" viewBox="0 0 160 90" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="42" y="19" width="76" height="52" rx="5" />
    <path d="M56 19v52M104 19v52M42 32h14M42 45h14M42 58h14M104 32h14M104 45h14M104 58h14" />
    <path class="xp-blank-plus" d="M80 36v18M71 45h18" />
  </svg>
);
