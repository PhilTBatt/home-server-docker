import { BackIcon as Back, Icon, MoreIcon as More, RedoIcon as Redo, TickIcon as Tick, UndoIcon as Undo } from "../../studio/icons.js";

const prefix = "gt";
export const BackIcon = () => <Back prefix={prefix} />;
export const MoreIcon = () => <More prefix={prefix} />;
export const UndoIcon = () => <Undo prefix={prefix} />;
export const RedoIcon = () => <Redo prefix={prefix} />;
export const TickIcon = () => <Tick prefix={prefix} size={18} />;

export const GadgetIcon = () => (
  <Icon prefix={prefix}>
    <rect x="5" y="3" width="14" height="18" rx="2.5" />
    <path d="M8.5 6.5h7v3h-7zM9 13h.01M12 13h.01M15 13h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01" />
  </Icon>
);
export const PlusIcon = () => (
  <Icon prefix={prefix}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
