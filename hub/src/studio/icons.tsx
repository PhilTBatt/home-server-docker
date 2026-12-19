import type { ComponentChildren } from "preact";

export type IconProps = { prefix: string; size?: number };

export function Icon({ prefix, size = 22, children }: IconProps & { children: ComponentChildren }) {
  return (
    <svg class={`${prefix}-icon`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const BackIcon = ({ prefix, size }: IconProps) => (
  <Icon prefix={prefix} size={size}>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);

export const UndoIcon = ({ prefix, size }: IconProps) => (
  <Icon prefix={prefix} size={size}>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Icon>
);

export const RedoIcon = ({ prefix, size }: IconProps) => (
  <Icon prefix={prefix} size={size}>
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </Icon>
);

export const MoreIcon = ({ prefix, size }: IconProps) => (
  <Icon prefix={prefix} size={size}>
    <circle cx="5" cy="12" r="1.4" fill="currentColor" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" />
    <circle cx="19" cy="12" r="1.4" fill="currentColor" />
  </Icon>
);

export const CloseIcon = ({ prefix, size }: IconProps) => (
  <Icon prefix={prefix} size={size}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);

export const TickIcon = ({ prefix, size }: IconProps) => (
  <Icon prefix={prefix} size={size}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);

export const DownIcon = ({ prefix, size = 16 }: IconProps) => (
  <Icon prefix={prefix} size={size}>
    <path d="M6 9l6 6 6-6" />
  </Icon>
);

export const UpIcon = ({ prefix, size = 18 }: IconProps) => (
  <Icon prefix={prefix} size={size}>
    <path d="M6 14.5l6-6 6 6" />
  </Icon>
);
