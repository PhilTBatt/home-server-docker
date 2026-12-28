import { BackIcon as Back, CloseIcon as Close, DownIcon as Down, Icon, MoreIcon as More, RedoIcon as Redo, TickIcon as Tick, UndoIcon as Undo, UpIcon as Up } from "../../studio/icons.js";

const prefix = "xp";
export const BackIcon = () => <Back prefix={prefix} />;
export const MoreIcon = () => <More prefix={prefix} />;
export const CloseIcon = () => <Close prefix={prefix} />;
export const UndoIcon = () => <Undo prefix={prefix} />;
export const RedoIcon = () => <Redo prefix={prefix} />;
export const DownIcon = () => <Down prefix={prefix} />;
export const UpIcon = () => <Up prefix={prefix} />;
export const TickIcon = () => <Tick prefix={prefix} />;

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
export const CubeIcon = ({ size }: { size?: number }) => (
  <Icon prefix={prefix} size={size}>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
    <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
  </Icon>
);
