import { BackIcon as Back, CloseIcon as Close, DownIcon as Down, Icon, RedoIcon as Redo, TickIcon as Tick, UndoIcon as Undo } from "../../studio/icons.js";

const prefix = "fg";

export const BackIcon = () => <Back prefix={prefix} />;
export const UndoIcon = () => <Undo prefix={prefix} />;
export const RedoIcon = () => <Redo prefix={prefix} />;
export const CloseIcon = () => <Close prefix={prefix} />;
export const DownIcon = () => <Down prefix={prefix} />;
export const TickIcon = ({ size }: { size?: number }) => <Tick prefix={prefix} size={size} />;

export const FitIcon = () => (
  <Icon prefix={prefix}>
    <path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" />
    <rect x="8" y="8" width="8" height="8" rx="1" />
  </Icon>
);

export const PlayIcon = () => (
  <Icon prefix={prefix}>
    <path d="M7 5l12 7-12 7z" />
  </Icon>
);

export const BuildIcon = () => (
  <Icon prefix={prefix}>
    <path d="M14.5 6.5a4.5 4.5 0 0 1 5.6-2.3l-2.8 2.8 1.7 1.7 2.8-2.8a4.5 4.5 0 0 1-6 5.4L8 19a2.1 2.1 0 0 1-3-3l7.7-7.7" />
  </Icon>
);

export const PlusIcon = ({ size }: { size?: number }) => (
  <Icon prefix={prefix} size={size}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);

export const NextIcon = () => (
  <Icon prefix={prefix} size={18}>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);
