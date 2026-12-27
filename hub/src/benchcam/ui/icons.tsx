import type { ComponentChildren } from "preact";
import { Icon as Base } from "../../studio/icons.js";

const Icon = ({ children }: { children: ComponentChildren }) => <Base prefix="cs">{children}</Base>;

export const FingerIcon = () => (
  <Icon>
    <path d="M9 11V5.5a1.8 1.8 0 0 1 3.6 0V11l4.6 1.1c1.3.3 2 1.4 1.8 2.7l-.7 4.2A2.4 2.4 0 0 1 16 21h-4.5a3 3 0 0 1-2.3-1.1L5.5 15.5c-.8-1.2.7-2.7 1.9-1.9L9 14.8z" />
  </Icon>
);

export const SayIcon = () => (
  <Icon>
    <path d="M5 9.5h3l4-3.5v12l-4-3.5H5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </Icon>
);

export const LookIcon = () => (
  <Icon>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="M15 15l5 5" />
  </Icon>
);

export const TorchIcon = () => (
  <Icon>
    <path d="M8 3h8v4l-2 3v11h-4V10L8 7zM8 7h8" />
  </Icon>
);

export const TalkIcon = () => (
  <Icon>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
  </Icon>
);

export const ZoomIcon = () => (
  <Icon>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="M15 15l5 5M8 10.5h5M10.5 8v5" />
  </Icon>
);
