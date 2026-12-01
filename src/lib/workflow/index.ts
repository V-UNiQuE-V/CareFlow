/**
 * CareFlow workflow engine (P2). Pure TypeScript: no DB, no network, no LLM.
 * The only place checkout readiness is decided (AGENTS.md "Never", PRD §9).
 *
 * Usage: build a CaseSnapshot → call an operation → on `ok`, persist `snapshot` changes and `events`
 * together inside `audited()` (src/db/audit.ts) so the change and its history commit in one transaction.
 */
export * from "./types";
export { DEFAULT_POLICY, DEPARTMENT_LABEL, activityTitle } from "./policy";
export { checkoutEligibility } from "./eligibility";
export { balance, financialClearanceCheck, formatInr } from "./money";
export { CASE_TRANSITIONS, isLocked, reconcileCaseStatus, requestCase, cancelCase, confirmDischarge, reopenCase } from "./case-machine";
export { ACTIVITY_TRANSITIONS, ROLE_DEPARTMENT, instantiateActivities, transitionActivity, reassignActivity } from "./activity-machine";
export { grantClearance, revokeClearance, markClearanceNotApplicable } from "./clearance";
