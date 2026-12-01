/**
 * App icon set: lucide-react (same as NiryatIQ). Icons are decorative (aria-hidden by lucide);
 * the text next to them always carries the meaning.
 */
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleSlash,
  CircleX,
  ClockExclamationPoint,
  DoorOpen,
  House,
  Inbox,
  OctagonExclamationPoint,
  OctagonPause,
  PencilLine,
  Signature,
  UserCheck,
  type LucideIcon,
} from "lucide-react";

const ICONS = {
  "circle-dashed": CircleDashed,
  "user-check": UserCheck,
  "circle-half": CircleDot,
  "octagon-alert": OctagonExclamationPoint,
  "octagon-pause": OctagonPause,
  "circle-check": CircleCheck,
  "circle-x": CircleX,
  "circle-slash": CircleSlash,
  "pencil-line": PencilLine,
  inbox: Inbox,
  "door-open": DoorOpen,
  house: House,
  "clock-alert": ClockExclamationPoint,
  bot: Bot,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "pen-signature": Signature,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  const C = ICONS[name];
  return <C size={size} strokeWidth={1.6} aria-hidden="true" focusable="false" className={className} style={{ flexShrink: 0 }} />;
}
