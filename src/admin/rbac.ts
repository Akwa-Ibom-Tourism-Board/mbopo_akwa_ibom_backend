import { AdminRole } from "./users/AdminUser";

/*
 * Server-side source of truth for the admin portal's permission matrix.
 * Ported from mbopo_akwa_ibom_admin_frontend's src/lib/rbac.ts, which
 * until now was a frontend-only check ("decides what the UI shows... does
 * nothing to stop a direct API call" — see that file's own warning
 * comment). This is the real enforcement; the two must be kept in sync by
 * hand (separate repos, no shared package) whenever either changes.
 *
 * Two capabilities below (`applicants.view`, `applicants.manage`) don't
 * exist in the frontend's matrix yet — they're new, for the Applicants-
 * vs-Contestants split (see admin-candidates.routes.ts) — add the same two
 * to the frontend's rbac.ts when Stage 7 wires it up for real.
 */

export type Capability =
  // Applicants — every registered account, from sign-up, regardless of
  // whether they ever finish. Customer Service can see but not manage.
  | "applicants.view"
  | "applicants.manage"
  // Hard-deleting a participant account entirely — Super Admin only, unlike
  // every other applicant action (shared with Admin via "applicants.manage").
  // Mirrors "users.delete" for staff accounts: the one action with no undo
  // gets the highest bar.
  | "applicants.delete"
  // The unified Participants view (src/admin/participants) — one detail
  // page reachable from the Candidates/Applicants/Contestants tabs alike.
  // Route-level gate only: who's even allowed to call the endpoint.
  // Field-level redaction inside it still runs through the candidates.*
  // capabilities below, and a Judge/Media viewer is additionally refused
  // any record that isn't a submitted Contestant — see
  // participants/services/get-one.service.ts.
  | "participants.view"
  // Start a direct email conversation with a participant from their unified
  // detail page — same mechanism as a complaint reply (see
  // admin/participants/services/message.service.ts), just a different entry
  // point. Same roster as complaints.respond: judges and Media have no
  // reason to be emailing applicants directly.
  | "participants.message"
  // Contestants — only fully-submitted applications.
  | "candidates.view"
  | "candidates.editPublicProfile"
  | "candidates.viewIdentity"
  | "candidates.viewDetails"
  | "stages.view"
  | "candidates.editDetails"
  | "candidates.viewActivity"
  // VIN is verified in the background, never blocking submission (see
  // vin-verification-queue.ts) — retrying it (e.g. after a DVP outage)
  // isn't an edit to the application, so it's its own capability rather
  // than folded into editDetails, and granted to the same roles who can
  // already see the outcome (candidates.viewDetails).
  | "candidates.retryVinVerification"
  // Judging — Judges only. Deliberately granted to no other role,
  // including Super Admin: nobody outside the panel sees live scores.
  // "results.submit" (deciding who goes through) is also a Judge power —
  // there's no Head Judge any more; opening/closing the stage itself is
  // Admin/Super Admin only (see stages.open/stages.close below).
  | "judging.access"
  | "judging.score"
  | "judging.decide"
  | "judging.leaderboard"
  | "results.submit"
  | "results.submitAnytime"
  // Admin / Super Admin choose who goes from Auditions to the Grand Finale
  // when closing it, without waiting for the judges to finish.
  | "results.decideAuditions"
  // Admin / Super Admin entering Auditions score sheets on a judge's behalf.
  | "scores.enter"
  | "stages.close"
  | "stages.open"
  | "stages.reopenAny"
  // Wipes a stage's own scores (and anything later, already touched) back
  // to never-opened — unlike reopenAny, which keeps the reopened stage's
  // own scores. Destructive and irreversible, so Super Admin only.
  | "stages.reset"
  // Read-only view of judges' submitted scores (totals + per-judge/round
  // breakdown) for Admin/Super Admin — they still can't enter or edit any.
  | "scores.view"
  // Voting platform
  | "voting.settings"
  | "voting.news"
  | "voting.sponsors"
  // Media's own upload path (Stage 4)
  | "media.upload"
  // Users — "manage" is create/edit/activate/reset-password, shared with
  // Admin; "delete" is Super Admin only (destructive and, unlike a
  // deactivation, not reversible from the UI).
  | "users.manage"
  | "users.delete"
  // Complaints
  | "complaints.view"
  | "complaints.respond"
  | "complaints.reassign"
  // Audit trail
  | "activity.view"
  // Platform-wide registration open/closed toggle (Super Admin/Admin only).
  | "registration.manage"
  // Judge groups: who's assigned to which judging panel. Super Admin/Admin
  // only — judges never manage their own assignments, only see the effect
  // of them (see judge-groups.helpers.ts).
  | "groups.manage"
  // Sending in-app notifications (optionally emailed) to applicants.
  | "notifications.send";

export const PERMISSIONS: Record<Capability, readonly AdminRole[]> = {
  "applicants.view": [
    AdminRole.SuperAdmin,
    AdminRole.Admin,
    AdminRole.CustomerService,
  ],
  "applicants.manage": [AdminRole.SuperAdmin, AdminRole.Admin],
  "applicants.delete": [AdminRole.SuperAdmin],

  "participants.view": [
    AdminRole.SuperAdmin,
    AdminRole.Admin,
    AdminRole.CustomerService,
    AdminRole.Media,
    AdminRole.Judge,
  ],
  "participants.message": [
    AdminRole.SuperAdmin,
    AdminRole.Admin,
    AdminRole.CustomerService,
  ],

  "candidates.view": [
    AdminRole.SuperAdmin,
    AdminRole.Admin,
    AdminRole.Media,
    AdminRole.Judge,
  ],
  "candidates.editPublicProfile": [
    AdminRole.SuperAdmin,
    AdminRole.Admin,
    AdminRole.Media,
  ],
  "candidates.viewIdentity": [AdminRole.SuperAdmin, AdminRole.Admin],
  // Customer Service gained this alongside the unified Participants view —
  // they need the full application (not just name/photo) to follow up with
  // someone before the deadline, same reason they already hold
  // applicants.view. They still never get viewIdentity (raw NIN/VIN).
  "candidates.viewDetails": [
    AdminRole.SuperAdmin,
    AdminRole.Admin,
    AdminRole.Judge,
    AdminRole.CustomerService,
  ],
  "stages.view": [AdminRole.SuperAdmin, AdminRole.Admin, AdminRole.Judge],
  "candidates.editDetails": [AdminRole.SuperAdmin, AdminRole.Admin],
  "candidates.viewActivity": [AdminRole.SuperAdmin, AdminRole.Admin],
  "candidates.retryVinVerification": [
    AdminRole.SuperAdmin,
    AdminRole.Admin,
    AdminRole.Judge,
  ],

  "judging.access": [AdminRole.Judge],
  "judging.score": [AdminRole.Judge],
  "judging.decide": [AdminRole.Judge],
  "judging.leaderboard": [AdminRole.Judge],
  "results.submit": [AdminRole.Judge, AdminRole.SuperAdmin],
  "results.submitAnytime": [AdminRole.SuperAdmin],
  "results.decideAuditions": [AdminRole.Admin, AdminRole.SuperAdmin],
  "scores.enter": [AdminRole.Admin, AdminRole.SuperAdmin],
  "stages.close": [AdminRole.Admin, AdminRole.SuperAdmin],

  "stages.open": [AdminRole.SuperAdmin, AdminRole.Admin],
  "stages.reopenAny": [AdminRole.SuperAdmin],
  "stages.reset": [AdminRole.SuperAdmin],
  "scores.view": [AdminRole.SuperAdmin, AdminRole.Admin],

  "voting.settings": [AdminRole.SuperAdmin, AdminRole.Admin],
  "voting.news": [AdminRole.SuperAdmin, AdminRole.Admin, AdminRole.Media],
  "voting.sponsors": [AdminRole.SuperAdmin, AdminRole.Admin, AdminRole.Media],

  "media.upload": [AdminRole.SuperAdmin, AdminRole.Admin, AdminRole.Media],

  "users.manage": [AdminRole.SuperAdmin, AdminRole.Admin],
  "users.delete": [AdminRole.SuperAdmin],

  "complaints.view": [
    AdminRole.SuperAdmin,
    AdminRole.Admin,
    AdminRole.CustomerService,
  ],
  "complaints.respond": [
    AdminRole.SuperAdmin,
    AdminRole.Admin,
    AdminRole.CustomerService,
  ],
  "complaints.reassign": [AdminRole.SuperAdmin, AdminRole.Admin],

  "activity.view": [AdminRole.SuperAdmin, AdminRole.Admin],
  "registration.manage": [AdminRole.SuperAdmin, AdminRole.Admin],
  "groups.manage": [AdminRole.SuperAdmin, AdminRole.Admin],
  "notifications.send": [AdminRole.SuperAdmin, AdminRole.Admin],
};

// Which roles a given role may create/edit/deactivate. SuperAdmin is never
// a value anywhere — it can't be created through any API, by anyone; see
// admin/helpers/admin-users.helpers.ts's assertAssignable().
export const ASSIGNABLE_ROLES: Record<AdminRole, readonly AdminRole[]> = {
  [AdminRole.SuperAdmin]: [
    AdminRole.Admin,
    AdminRole.Media,
    AdminRole.Judge,
    AdminRole.CustomerService,
  ],
  [AdminRole.Admin]: [
    AdminRole.Media,
    AdminRole.Judge,
    AdminRole.CustomerService,
  ],
  [AdminRole.Media]: [],
  [AdminRole.Judge]: [],
  [AdminRole.CustomerService]: [],
};

// Kept as a named predicate (rather than inlined at call sites) since it
// used to cover two roles (Judge, Head Judge) and several call sites still
// read naturally as "is this a judging-panel role" — now just Judge.
export const isJudgeRole = (role: AdminRole | null | undefined) =>
  role === AdminRole.Judge;

export function can(
  role: AdminRole | null | undefined,
  capability: Capability,
): boolean {
  return !!role && PERMISSIONS[capability].includes(role);
}

export function canAssignRole(
  actor: AdminRole | null | undefined,
  target: AdminRole,
): boolean {
  return !!actor && ASSIGNABLE_ROLES[actor].includes(target);
}
