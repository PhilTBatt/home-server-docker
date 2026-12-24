import { BackIcon as Back, CloseIcon as Close, DownIcon as Down, Icon, MoreIcon as More, RedoIcon as Redo, TickIcon as Tick, UndoIcon as Undo } from "../../studio/icons.js";
import type { MakerId } from "../makers.js";

const prefix = "fg";

export const BackIcon = () => <Back prefix={prefix} />;
export const UndoIcon = () => <Undo prefix={prefix} />;
export const RedoIcon = () => <Redo prefix={prefix} />;
export const MoreIcon = () => <More prefix={prefix} />;
export const CloseIcon = () => <Close prefix={prefix} />;
export const DownIcon = () => <Down prefix={prefix} />;
export const TickIcon = ({ size }: { size?: number }) => <Tick prefix={prefix} size={size} />;

export const CubeIcon = ({ size }: { size?: number }) => (
  <Icon prefix={prefix} size={size}>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
    <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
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

export const RulerIcon = () => (
  <Icon prefix={prefix}>
    <path d="M3 15L15 3l6 6L9 21z" />
    <path d="M8 10l2 2M11 7l2 2M5 13l2 2" />
  </Icon>
);

export const FitIcon = () => (
  <Icon prefix={prefix}>
    <path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" />
    <rect x="8" y="8" width="8" height="8" rx="1" />
  </Icon>
);

export const WallIcon = () => (
  <Icon prefix={prefix}>
    <rect x="3" y="5" width="18" height="12" rx="2" />
    <path d="M9 21h6M12 17v4" />
  </Icon>
);

export const PlayIcon = () => (
  <Icon prefix={prefix}>
    <path d="M7 5l12 7-12 7z" />
  </Icon>
);

export const BulbIcon = () => (
  <Icon prefix={prefix}>
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.800 1-2.500A6 6 0 0 0 12 3z" />
  </Icon>
);

export const ShelfIcon = () => (
  <Icon prefix={prefix}>
    <path d="M4 4v16M20 4v16M4 9h16M4 15h16M8 9V6M12 9V5M16 15v-3" />
  </Icon>
);

const shapes: Readonly<Record<MakerId, string[]>> = {
  box: ["M12 3l8 4.5v9L12 21l-8-4.5v-9z", "M4 7.5l8 4.5 8-4.5M12 12v9"],
  cylinder: ["M5 6.5C5 4.600 8.100 3 12 3s7 1.600 7 3.500v11c0 1.900-3.100 3.500-7 3.500s-7-1.600-7-3.500z", "M5 6.5C5 8.400 8.100 10 12 10s7-1.600 7-3.500"],
  sphere: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M3 12c0 1.700 4 3 9 3s9-1.300 9-3"],
  cone: ["M12 3L5 18c0 1.700 3.100 3 7 3s7-1.300 7-3z", "M5 18c0-1.700 3.100-3 7-3s7 1.300 7 3"],
  wedge: ["M3 18h13l5-4H8z", "M3 18L8 6l13 8M8 6v8"],
  extrude: ["M5 4h5v11h9v5H5z"],
  text: ["M5 19L10 5h4l5 14M7.500 14h9"],
  gear: ["M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z", "M12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900l2.100 2.100M17 17l2.100 2.100M4.900 19.100L7 17M17 7l2.100-2.100"],
  rack: ["M3 16h18v4H3z", "M3 16v-4h3l1 4M10 16l1-4h3l1 4M17 16l1-4h3v4"],
  ratchet: ["M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", "M12 3l2 3 4-1-1 4 4 1-3 3 2 4-4-1-1 4-3-3-3 3-1-4-4 1 2-4-3-3 4-1-1-4 4 1z"],
  cam: ["M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0z", "M12 5c5 0 9 3 9 7s-4 7-9 7-8-3-8-7 3-7 8-7z"],
};

export const MakerIcon = ({ id, size = 26 }: { id: MakerId; size?: number }) => (
  <Icon prefix={prefix} size={size}>
    {shapes[id].map((d) => (
      <path d={d} />
    ))}
  </Icon>
);
