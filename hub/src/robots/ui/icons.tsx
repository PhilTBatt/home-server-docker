import { Icon } from "../../studio/icons.js";

export const WrenchIcon = ({ size = 20 }: { size?: number }) => (
  <Icon prefix="rb" size={size}>
    <path d="M14.5 6.5a4.5 4.5 0 0 1 5.6-2.3l-2.8 2.8 1.7 1.7 2.8-2.8a4.5 4.5 0 0 1-6 5.4L8 19a2.1 2.1 0 0 1-3-3l7.7-7.7" />
  </Icon>
);

export const PlayIcon = ({ size = 20 }: { size?: number }) => (
  <Icon prefix="rb" size={size}>
    <path d="M7.5 5v14l11-7z" />
  </Icon>
);

export const StopIcon = ({ size = 20 }: { size?: number }) => (
  <Icon prefix="rb" size={size}>
    <path d="M7 7h10v10H7z" />
  </Icon>
);

export const StartIcon = ({ size = 22 }: { size?: number }) => (
  <Icon prefix="rb" size={size}>
    <path d="M4.5 5v5h5" />
    <path d="M5 10a7.5 7.5 0 1 1-.4 4.5" />
  </Icon>
);

export const PlusIcon = ({ size = 22 }: { size?: number }) => (
  <Icon prefix="rb" size={size}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
