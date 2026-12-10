import { User } from "../../auth/User";
import { Application } from "../../applicants/application/Application";
import { senatorialDistrictOf } from "../../configurations/constants";
import { can, type Capability } from "../rbac";
import { AdminRole } from "../users/AdminUser";

/**
 * The one place that decides how much of a contestant's record a given
 * viewer gets back — enforced here, not just hidden in the frontend. Three
 * tiers, gated by the existing candidates.* capabilities (see rbac.ts):
 *  - candidates.view only (Media): name/photo/location/stage — nothing
 *    about the application itself.
 *  - + candidates.viewDetails (Judge/Admin/Super Admin/Customer
 *    Service): the full application — contact info, background, media,
 *    story, the VIN as entered (draftVin) and its verification outcome.
 *  - + candidates.viewIdentity (Admin/Super Admin only): raw NIN, and the
 *    separately-confirmed `vin` an applicant now owns once verification
 *    actually succeeds. The one exception: a Judge gets these for the
 *    candidates in their own group(s) — see groupIdentityOf below.
 *
 * `application` is nullable so this also serves the unified Participants
 * view (src/admin/participants) for someone who registered but never
 * started an application at all — every Application-sourced field below
 * just comes back null in that case, same as any other unfilled field.
 */
export function serializeCandidateForViewer(
  user: User,
  application: Application | null,
  viewerRole: AdminRole | null | undefined,
) {
  const json: any = application?.toJSON() ?? {};
  const userJson: any = user.toJSON();
  const name = [userJson.firstName, userJson.lastName].filter(Boolean).join(" ");

  const base = {
    // Application id — null until one exists. The applicant/user id below
    // is the stable identifier across their whole lifecycle (registered →
    // drafting → submitted) and what the unified Participants route is
    // keyed on; this one is only for the contestant-only action routes
    // (edit details, documents, profile) that operate on the Application.
    id: json.id ?? null,
    applicantId: userJson.id,
    name,
    // Account state — a disabled participant can't log in (see auth/
    // services/login.service.ts). Shown alongside the rest of the base
    // tier since it's no more sensitive than the status/stage fields
    // already there, and every role that can see a participant at all
    // benefits from knowing their account is disabled.
    active: userJson.active,
    photo: userJson.avatarUrl ?? null,
    lga: json.localGovernment ?? null,
    representingLga: json.representingLga ?? json.localGovernment ?? null,
    senatorialDistrict: senatorialDistrictOf(json.localGovernment),
    // null = never started an application at all, distinct from "draft".
    status: json.status ?? null,
    referenceCode: json.referenceCode ?? null,
    submittedAt: json.submittedAt ?? null,
    voteCount: json.voteCount ?? 0,
    // Public-profile content lives in the base tier (not gated behind
    // candidates.viewDetails) because Media — who only ever holds
    // candidates.view — is exactly the role that manages it. It's also
    // what the public voting site eventually shows, so there's nothing
    // sensitive in it the way the rest of the application is.
    bio: json.bio ?? null,
    additionalPhotos: json.additionalPhotos ?? [],
    additionalVideos: json.additionalVideos ?? [],
  };

  const hasCapability = (capability: Capability) => can(viewerRole, capability);
  if (!hasCapability("candidates.viewDetails")) {
    return base;
  }

  const details = {
    ...base,
    // Judging state — gated behind viewDetails (not the base tier) so
    // Media never sees it, matching the admin frontend's own original
    // dummy design (Media gets name/bio/photos/videos and nothing about
    // where a candidate stands in the competition). Judge/Admin/Super
    // Admin all hold viewDetails, so the judging UI (which
    // filters candidates by exactly these fields — see inField()/
    // participantsOf() on both sides) always has them.
    stage: json.stage ?? null,
    phase: json.phase ?? null,
    candidateStatus: json.candidateStatus ?? null,
    disqualificationReason: json.disqualificationReason ?? null,
    eliminatedAtPhase: json.eliminatedAtPhase ?? null,
    disqualifiedAtPhase: json.disqualifiedAtPhase ?? null,
    middleName: userJson.middleName ?? null,
    gender: userJson.gender ?? null,
    dateOfBirth: userJson.dateOfBirth ?? null,
    email: userJson.email ?? null,
    phone: json.phone ?? null,
    maritalStatus: json.maritalStatus ?? null,
    socialMedia: json.socialMedia ?? null,
    nextOfKin: json.nextOfKin ?? null,
    nextOfKinPhone: json.nextOfKinPhone ?? null,
    nextOfKinRelationship: json.nextOfKinRelationship ?? null,
    village: json.village ?? null,
    residenceState: json.residenceState ?? null,
    city: json.city ?? null,
    address: json.address ?? null,
    education: json.education ?? null,
    educationOther: json.educationOther ?? null,
    institution: json.institution ?? null,
    institutionOther: json.institutionOther ?? null,
    occupation: json.occupation ?? null,
    occupationOther: json.occupationOther ?? null,
    talents: json.talents ?? null,
    languages: json.languages ?? null,
    initiative: json.initiative ?? null,
    why: json.why ?? null,
    certificateOfOriginUrl: json.certificateOfOriginUrl ?? null,
    fullImageUrl: json.fullImageUrl ?? null,
    fullImageUrl2: json.fullImageUrl2 ?? null,
    videoPitchUrl: json.videoPitchUrl ?? null,
    // VIN is optional and is no longer verified synchronously at submit —
    // it's checked afterwards, in the background (see
    // vin-verification-queue.ts), and never blocks submission. The
    // *outcome* (verified / failed + why) and the VIN *as entered* are both
    // a judging signal — Admin/Judge all need to see "no VIN",
    // "has a VIN but it's unverified", or "verified" at a glance, so both
    // live in the viewDetails tier. Only the separately-confirmed, *owned*
    // `User.vin` (set once verification actually succeeds) stays
    // Admin/Super-Admin-only, below — that one doubles as a raw identity
    // document in a way the as-entered draft value doesn't.
    isVinVerified: userJson.isVinVerified ?? null,
    vinVerificationFailedReason: userJson.vinVerificationFailedReason ?? null,
    draftVin: json.vin ?? null,
  };

  if (!hasCapability("candidates.viewIdentity")) {
    return details;
  }

  return {
    ...details,
    nin: userJson.nin ?? null,
    vin: userJson.vin ?? null,
  };
}

/**
 * Identity fields a Judge may see, and only for a candidate in their own
 * group(s) — callers must check membership before spreading this in.
 */
export function groupIdentityOf(user: User) {
  const json: any = user.toJSON();
  return {
    nin: json.nin ?? null,
    vin: json.vin ?? null,
    identityVerified: Boolean(json.identityVerified),
  };
}
