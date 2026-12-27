import type { ComponentChildren } from "preact";
import { BackIcon as Back, CloseIcon as Close, DownIcon as Down, MoreIcon as More, RedoIcon as Redo, TickIcon as Tick, UndoIcon as Undo, UpIcon as Up } from "../../studio/icons.js";

function Icon({ children, size = 22 }: { children: ComponentChildren; size?: number }) {
  return (
    <svg class="cs-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const BackIcon = () => <Back prefix="cs" />;

export const UndoIcon = () => <Undo prefix="cs" />;

export const RedoIcon = () => <Redo prefix="cs" />;

export const MoreIcon = () => <More prefix="cs" />;

export const FitIcon = () => (
  <Icon>
    <path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" />
    <rect x="9" y="9.5" width="6" height="5" rx="1" />
  </Icon>
);

export const CloseIcon = () => <Close prefix="cs" />;

export const BinIcon = () => (
  <Icon>
    <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5" />
  </Icon>
);

export const TurnIcon = () => (
  <Icon>
    <path d="M19 12a7 7 0 1 1-2.6-5.4" />
    <path d="M17 2.5v4.5h-4.5" />
  </Icon>
);

export const SwapIcon = () => (
  <Icon>
    <path d="M4 8h14M14 4l4 4-4 4" />
    <path d="M20 16H6M10 12l-4 4 4 4" />
  </Icon>
);

export const TickIcon = ({ size = 22 }: { size?: number }) => <Tick prefix="cs" size={size} />;

export const PlusIcon = () => (
  <Icon>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);

export const MinusIcon = () => (
  <Icon>
    <path d="M5 12h14" />
  </Icon>
);

export const DownIcon = () => <Down prefix="cs" />;

export const BoardsIcon = () => (
  <Icon>
    <rect x="3.5" y="5" width="17" height="14" rx="2" />
    <path d="M3.5 9.5h17M3.5 14.5h17" />
  </Icon>
);

export const JoinedIcon = () => (
  <Icon>
    <path d="M6 5v14M12 5v14M18 5v14" />
    <circle cx="6" cy="8" r="1" fill="currentColor" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
    <circle cx="18" cy="16" r="1" fill="currentColor" />
  </Icon>
);

export const ListIcon = () => (
  <Icon>
    <path d="M9 7h11M9 12h11M9 17h11" />
    <path d="M4 7l1 1 1.5-2M4 12l1 1 1.5-2M4 17l1 1 1.5-2" stroke-width="1.6" />
  </Icon>
);

export const PlayIcon = () => (
  <Icon>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
  </Icon>
);

export const PauseIcon = () => (
  <Icon>
    <path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3" />
  </Icon>
);

export const StepIcon = () => (
  <Icon>
    <path d="M6 5.5v13l9-6.5z" fill="currentColor" />
    <path d="M18 5.5v13" stroke-width="2.6" />
  </Icon>
);

export const ResetIcon = () => (
  <Icon>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" />
    <path d="M4.5 4.5v4.2h4.2" />
  </Icon>
);

export const ProbeIcon = () => (
  <Icon>
    <path d="M3 13h3.2l2-6 3.4 11 2.6-8 1.6 3H21" />
  </Icon>
);

export const WarnIcon = () => (
  <Icon>
    <path d="M12 4.5l8.5 14.5h-17z" />
    <path d="M12 10.5v3.6" />
    <path d="M12 16.6v.2" />
  </Icon>
);

export const UpIcon = () => <Up prefix="cs" />;

export const LessonIcon = () => (
  <Icon>
    <path d="M4 6.5c2.6-1 5.4-1 8 .5v12c-2.6-1.5-5.4-1.5-8-.5z" />
    <path d="M20 6.5c-2.6-1-5.4-1-8 .5v12c2.6-1.5 5.4-1.5 8-.5z" />
  </Icon>
);

export const ProjectIcon = () => (
  <Icon>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
  </Icon>
);

export const WallIcon = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20h8" />
  </Icon>
);

export const CameraIcon = () => (
  <Icon>
    <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
    <circle cx="12" cy="13" r="3.2" />
  </Icon>
);

export const BuildIcon = () => (
  <Icon>
    <path d="M15 5a4 4 0 0 0-4.6 5.4L4 16.8a1.7 1.7 0 0 0 0 2.4l.8.8a1.7 1.7 0 0 0 2.4 0l6.4-6.4A4 4 0 0 0 19 9l-3 1-2-2z" />
  </Icon>
);
