import type { ActivityStatus, CaseStatus } from "../../lib/workflow";
import { Icon } from "./icons";
import { ACTIVITY_STATUS, CASE_STATUS, OVERDUE, type StatusMeta } from "./status";

function Badge({ meta, detail }: { meta: StatusMeta; detail?: string }) {
  return (
    <span className={`badge tone-${meta.tone}`}>
      <Icon name={meta.icon} size={16} />
      <span>
        {meta.label}
        {detail ? <span className="font-normal">{` ${detail}`}</span> : null}
      </span>
    </span>
  );
}

export const ActivityStatusBadge = ({ status }: { status: ActivityStatus }) => <Badge meta={ACTIVITY_STATUS[status]} />;
export const CaseStatusBadge = ({ status }: { status: CaseStatus }) => <Badge meta={CASE_STATUS[status]} />;
export const OverdueBadge = ({ detail }: { detail?: string }) => <Badge meta={OVERDUE} detail={detail} />;

/**
 * Marks machine-written text. An AI draft is never official: it stays a draft until a doctor approves it
 * (PRD §9, AC-05.4). The label says who must act, not just that AI was involved.
 */
export function AiDraftLabel({ approved = false }: { approved?: boolean }) {
  return (
    <span className={`badge ${approved ? "tone-neutral" : "tone-accent"}`}>
      <Icon name="bot" size={16} />
      <span>{approved ? "AI-assisted draft, approved by a doctor" : "AI draft, not approved"}</span>
    </span>
  );
}
