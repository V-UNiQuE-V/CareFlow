/** The engine surface the UI reads from. Readiness is only ever decided here (AC-08.4). */
import type { Department } from "../../../lib/workflow";

export { activityTitle, balance, checkoutEligibility, DEFAULT_POLICY, DEPARTMENT_LABEL, formatInr } from "../../../lib/workflow";
export type { ActivityKind, Department } from "../../../lib/workflow";

export const DEPARTMENTS_IN_ORDER: Department[] = ["clinical", "nursing", "billing", "administration"];
