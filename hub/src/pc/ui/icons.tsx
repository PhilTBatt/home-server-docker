import { BackIcon as Back, CloseIcon as Close, DownIcon as Down, Icon, MoreIcon as More, RedoIcon as Redo, TickIcon as Tick, UndoIcon as Undo } from "../../studio/icons.js";
import type { Kind } from "../model.js";

const prefix = "pc";

export const BackIcon = () => <Back prefix={prefix} />;
export const UndoIcon = () => <Undo prefix={prefix} />;
export const RedoIcon = () => <Redo prefix={prefix} />;
export const MoreIcon = () => <More prefix={prefix} />;
export const CloseIcon = () => <Close prefix={prefix} />;
export const DownIcon = () => <Down prefix={prefix} />;
export const TickIcon = ({ size }: { size?: number }) => <Tick prefix={prefix} size={size} />;

export const FitIcon = () => (
  <Icon prefix={prefix}>
    <path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" />
    <rect x="8" y="8" width="8" height="8" rx="1" />
  </Icon>
);

export const EditIcon = () => (
  <Icon prefix={prefix}>
    <path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19z" />
    <path d="M14 6.5l3.5 3.5" />
  </Icon>
);

export const PlayIcon = () => (
  <Icon prefix={prefix}>
    <path d="M7 4.5l12 7.5-12 7.5z" />
  </Icon>
);

export const PlusIcon = () => (
  <Icon prefix={prefix}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);

export const ChecksIcon = () => (
  <Icon prefix={prefix}>
    <path d="M4 7l2 2 3-3M4 15l2 2 3-3M13 8h7M13 16h7" />
  </Icon>
);

export const ListIcon = () => (
  <Icon prefix={prefix}>
    <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
  </Icon>
);

export const LessonsIcon = () => (
  <Icon prefix={prefix}>
    <path d="M4 6.5c2.6-1 5.4-1 8 .5v12c-2.6-1.5-5.4-1.5-8-.5z" />
    <path d="M20 6.5c-2.6-1-5.4-1-8 .5v12c2.6-1.5 5.4-1.5 8-.5z" />
  </Icon>
);

export const BinIcon = () => (
  <Icon prefix={prefix}>
    <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />
  </Icon>
);

export const WallIcon = () => (
  <Icon prefix={prefix}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20h8" />
  </Icon>
);

export const CaseIcon = () => (
  <Icon prefix={prefix}>
    <rect x="6" y="2.5" width="12" height="19" rx="1.5" />
    <path d="M9 6h6M9 18h.01" />
  </Icon>
);

const shapes: Readonly<Record<Kind | "cables", () => preact.JSX.Element>> = {
  cpu: () => (
    <>
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
      <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
    </>
  ),
  cooler: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 12c0-3 1.5-5 4-5M12 12c3 0 5 1.5 5 4M12 12c0 3-1.5 5-4 5M12 12c-3 0-5-1.5-5-4" />
    </>
  ),
  board: () => (
    <>
      <rect x="3" y="3" width="18" height="18" rx="1.5" />
      <rect x="7" y="7" width="5" height="5" />
      <path d="M15 6v7M17.5 6v7M6 16h10" />
    </>
  ),
  memory: () => (
    <>
      <rect x="2.5" y="7" width="19" height="8" rx="1" />
      <path d="M6 15v3M10 15v3M14 15v3M18 15v3M6 10h2M10 10h2M14 10h2" />
    </>
  ),
  gpu: () => (
    <>
      <rect x="2.5" y="6" width="19" height="10" rx="1.5" />
      <circle cx="9" cy="11" r="2.5" />
      <circle cx="16" cy="11" r="2.5" />
      <path d="M5 16v3h8" />
    </>
  ),
  storage: () => (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <circle cx="12" cy="11" r="4" />
      <path d="M8 18h.01" />
    </>
  ),
  psu: () => (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="1.5" />
      <path d="M13 8l-3 4h4l-3 4" />
    </>
  ),
  case: () => (
    <>
      <rect x="6" y="2.5" width="12" height="19" rx="1.5" />
      <path d="M9 6h6M9 18h.01" />
    </>
  ),
  fan: () => (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="12" cy="12" r="1.5" />
      <path d="M12 10.5c0-3 1-5 3-5M13.5 12c3 0 5 1 5 3M12 13.5c0 3-1 5-3 5M10.5 12c-3 0-5-1-5-3" />
    </>
  ),
  cables: () => <path d="M4 18c4 0 4-12 8-12s4 12 8 12M4 18v-2M20 18v-2M12 6V4" />,
};

export function KindIcon({ kind, size }: { kind: Kind | "cables"; size?: number }) {
  const Shape = shapes[kind];
  return (
    <Icon prefix={prefix} size={size}>
      <Shape />
    </Icon>
  );
}
