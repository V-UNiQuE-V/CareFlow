import type { ActivityStatus, CaseStatus } from "../../lib/workflow";
import { Icon } from "./icons";
import { ACTIVITY_STATUS, CASE_STATUS, ITEM_STATUS, OVERDUE, PAYMENT_STATUS, type StatusMeta } from "./status";
import type { ItemStatus } from "../../lib/nursing/checklist";
import type { PaymentStatus } from "../../lib/workflow";

export function StatusPill({ meta, detail }: { meta: StatusMeta; detail?: string }) {
  return (
    <span className={`status tone-${meta.tone}`}>
      <Icon name={meta.icon} size={14} />
      <span>
        {meta.label}
        {detail ? <span className="font-normal opacity-90">{` ${detail}`}</span> : null}
      </span>
    </span>
  );
}

export const ActivityStatusBadge = ({ status }: { status: ActivityStatus }) => <StatusPill meta={ACTIVITY_STATUS[status]} />;
export const CaseStatusBadge = ({ status }: { status: CaseStatus }) => <StatusPill meta={CASE_STATUS[status]} />;
export const ItemStatusBadge = ({ status }: { status: ItemStatus }) => <StatusPill meta={ITEM_STATUS[status]} />;
export const PaymentStatusBadge = ({ status }: { status: PaymentStatus }) => <StatusPill meta={PAYMENT_STATUS[status]} />;
export const OverdueBadge = ({ detail }: { detail?: string }) => <StatusPill meta={OVERDUE} detail={detail} />;

/**
 * Marks machine-written text. An AI draft is never official: it stays a draft until a doctor approves it
 * (PRD §9, AC-05.4). The label says who must act, not just that AI was involved.
 */
export function AiDraftLabel({ approved = false }: { approved?: boolean }) {
  return (
    <span className={`status ${approved ? "tone-neutral" : "tone-accent"}`}>
      <Icon name="bot" size={14} />
      <span>{approved ? "AI-assisted draft, approved by a doctor" : "AI draft, not approved"}</span>
    </span>
  );
}
