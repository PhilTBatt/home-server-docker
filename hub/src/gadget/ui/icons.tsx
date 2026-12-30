import { BackIcon as Back, DownIcon as Down, Icon, RedoIcon as Redo, TickIcon as Tick, UndoIcon as Undo } from "../../studio/icons.js";

const prefix = "gt";
export const BackIcon = () => <Back prefix={prefix} />;
export const UndoIcon = () => <Undo prefix={prefix} />;
export const RedoIcon = () => <Redo prefix={prefix} />;
export const TickIcon = () => <Tick prefix={prefix} size={18} />;
export const DownIcon = () => <Down prefix={prefix} size={20} />;

export const PlusIcon = ({ size = 22 }: { size?: number }) => (
  <Icon prefix={prefix} size={size}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const BuildIcon = () => (
  <Icon prefix={prefix} size={18}>
    <path d="M14.5 6.5a4.5 4.5 0 0 1 5.6-2.3l-2.8 2.8 1.7 1.7 2.8-2.8a4.5 4.5 0 0 1-6 5.4L8 19a2.1 2.1 0 0 1-3-3l7.700-7.700" />
  </Icon>
);
export const PlayIcon = () => (
  <Icon prefix={prefix} size={18}>
    <path d="M8 5v14l11-7z" />
  </Icon>
);

export const EmptyPicture = () => (
  <svg class="gt-drawn" viewBox="0 0 160 120" fill="none" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
    <path class="gt-drawn-line" d="M80 26 150 62 80 98 10 62Z" />
    <path class="gt-drawn-line" d="M80 41 121 62 80 83 39 62Z" stroke-dasharray="6 6" />
    <path class="gt-drawn-tone" d="M80 55v14M70 62h20" stroke-linecap="round" />
  </svg>
);
export const DoorPicture = () => (
  <svg class="gt-drawn" viewBox="0 0 160 120" fill="none" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
    <path class="gt-drawn-line" d="M34 38h30v44H34ZM96 38h30v44H96Z" />
    <path class="gt-drawn-tone" d="M49 82v12c0 8 10 6 16 12M44 82v14c0 10 10 8 14 14" stroke-linecap="round" />
    <path class="gt-drawn-line" d="M72 60h16" stroke-dasharray="4 5" />
  </svg>
);
export const ListIcon = () => (
  <Icon prefix={prefix} size={16}>
    <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
  </Icon>
);
