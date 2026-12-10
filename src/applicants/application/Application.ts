import { DataTypes, Model } from "sequelize";
import { database } from "../../configurations/database";
import { User } from "../../auth/User";

export enum ApplicationStatus {
  Draft = "draft",
  Submitted = "submitted",
}

// Mirrors mbopo_akwa_ibom_admin_frontend's src/lib/phases.ts CandidateStage
// exactly. Set null -> "auditions" the moment submit.service.ts flips
// `status` to Submitted. Only two stages now — Local Government and
// Senatorial Selection were merged into one "Auditions" stage (see
// migrations/V21__auditions_stage.sql).
export enum CandidateStage {
  Auditions = "auditions",
  GrandFinale = "grand_finale",
}

// Mirrors the frontend's CandidateStatus exactly. A separate axis from
// `status` (draft/submitted) above — this only starts meaning anything
// once an application is submitted.
export enum CandidateJudgingStatus {
  Active = "active",
  Advanced = "advanced",
  Eliminated = "eliminated",
  Disqualified = "disqualified",
  Winner = "winner",
}

export interface ApplicationAttributes {
  id: string;
  applicantId: string;
  middleName?: string | null;
  phone?: string | null;
  maritalStatus?: string | null;
  socialMedia?: string | null;
  nextOfKin?: string | null;
  nextOfKinPhone?: string | null;
  nextOfKinRelationship?: string | null;
  village?: string | null;
  residenceState?: string | null;
  city?: string | null;
  address?: string | null;
  education?: string | null;
  // Free text, only meaningful (and required at submit) when education/
  // institution/occupation is literally "Other" — see
  // applicationSubmitSchema's .when() rules in application.routes.ts.
  educationOther?: string | null;
  institution?: string | null;
  institutionOther?: string | null;
  occupation?: string | null;
  occupationOther?: string | null;
  talents?: string | null;
  languages?: string | null;
  initiative?: string | null;
  why?: string | null;
  declarationIdentity?: boolean | null;
  declarationAccuracy?: boolean | null;
  declarationTerms?: boolean | null;
  vin?: string | null;
  localGovernment?: string | null;
  // The LGA they represent in the competition — their own unless an Admin
  // changes it (see migrations/V24).
  representingLga?: string | null;
  passportPhotoUrl?: string | null;
  passportPhotoPublicId?: string | null;
  certificateOfOriginUrl?: string | null;
  certificateOfOriginPublicId?: string | null;
  fullImageUrl?: string | null;
  fullImagePublicId?: string | null;
  fullImageUrl2?: string | null;
  fullImagePublicId2?: string | null;
  videoPitchUrl?: string | null;
  videoPitchPublicId?: string | null;
  status: ApplicationStatus;
  referenceCode?: string | null;
  submittedAt?: Date | null;

  // Judging state — see CandidateStage/CandidateJudgingStatus above.
  stage?: CandidateStage | null;
  phase?: string | null;
  candidateStatus?: CandidateJudgingStatus | null;
  disqualificationReason?: string | null;
  eliminatedAtPhase?: string | null;
  disqualifiedAtPhase?: string | null;

  // Public profile content — Media-managed (admin/contestants Stage 4),
  // shown on the public voting site once the candidate is visible there.
  // Never touched by the applicant's own registration flow.
  bio?: string | null;
  additionalPhotos?: string[] | null;
  additionalVideos?: { title: string; youtubeUrl: string }[] | null;

  // Public voting (Stage 6) — credited only via POST /public/votes, and
  // only while stage === "grand_finale". Payment behind that endpoint is
  // still simulated on the frontend; see cast-vote.service.ts's own note.
  voteCount: number;

  createdAt?: Date;
  updatedAt?: Date;
}

export class Application extends Model<ApplicationAttributes> {}

Application.init(
  {
    id: {
      type: DataTypes.UUID,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
    },

    // One application per applicant, enforced at the DB level via this
    // unique index — not by an application-level check. See BUILD_ME.md §10.
    applicantId: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: {
        name: "Application_applicantId_key",
        msg: "An application already exists for this account",
      },
      references: {
        model: User,
        key: "id",
      },
    },

    middleName: { type: DataTypes.STRING, allowNull: true },
    phone: { type: DataTypes.STRING, allowNull: true },
    maritalStatus: { type: DataTypes.STRING(20), allowNull: true },
    socialMedia: { type: DataTypes.STRING, allowNull: true },
    nextOfKin: { type: DataTypes.STRING, allowNull: true },
    nextOfKinPhone: { type: DataTypes.STRING, allowNull: true },
    nextOfKinRelationship: { type: DataTypes.STRING(50), allowNull: true },
    village: { type: DataTypes.STRING, allowNull: true },
    residenceState: { type: DataTypes.STRING, allowNull: true },
    city: { type: DataTypes.STRING, allowNull: true },
    address: { type: DataTypes.TEXT, allowNull: true },
    education: { type: DataTypes.STRING, allowNull: true },
    educationOther: { type: DataTypes.STRING(100), allowNull: true },
    institution: { type: DataTypes.STRING, allowNull: true },
    institutionOther: { type: DataTypes.STRING(150), allowNull: true },
    occupation: { type: DataTypes.STRING, allowNull: true },
    occupationOther: { type: DataTypes.STRING(100), allowNull: true },
    talents: { type: DataTypes.TEXT, allowNull: true },
    languages: { type: DataTypes.STRING, allowNull: true },
    initiative: { type: DataTypes.TEXT, allowNull: true },
    why: { type: DataTypes.TEXT, allowNull: true },

    declarationIdentity: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
    },
    declarationAccuracy: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
    },
    declarationTerms: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
    },

    // Plain draft text — deliberately NOT unique (an unverified VIN typed into
    // a draft must never block another applicant). Uniqueness lives on
    // User.vin, written only once a VIN is verified at submit.
    vin: { type: DataTypes.STRING(19), allowNull: true },
    localGovernment: { type: DataTypes.STRING, allowNull: true },
    representingLga: { type: DataTypes.STRING(64), allowNull: true },

    passportPhotoUrl: { type: DataTypes.TEXT, allowNull: true },
    passportPhotoPublicId: { type: DataTypes.TEXT, allowNull: true },
    certificateOfOriginUrl: { type: DataTypes.TEXT, allowNull: true },
    certificateOfOriginPublicId: { type: DataTypes.TEXT, allowNull: true },
    fullImageUrl: { type: DataTypes.TEXT, allowNull: true },
    fullImagePublicId: { type: DataTypes.TEXT, allowNull: true },
    fullImageUrl2: { type: DataTypes.TEXT, allowNull: true },
    fullImagePublicId2: { type: DataTypes.TEXT, allowNull: true },
    videoPitchUrl: { type: DataTypes.TEXT, allowNull: true },
    videoPitchPublicId: { type: DataTypes.TEXT, allowNull: true },

    status: {
      type: DataTypes.ENUM(...Object.values(ApplicationStatus)),
      allowNull: false,
      defaultValue: ApplicationStatus.Draft,
      validate: {
        isIn: [Object.values(ApplicationStatus)],
      },
    },

    referenceCode: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: {
        name: "Application_referenceCode_key",
        msg: "Reference code already in use",
      },
    },

    submittedAt: { type: DataTypes.DATE, allowNull: true },

    stage: {
      type: DataTypes.ENUM(...Object.values(CandidateStage)),
      allowNull: true,
      validate: { isIn: [Object.values(CandidateStage)] },
    },
    phase: { type: DataTypes.STRING(16), allowNull: true },
    candidateStatus: {
      type: DataTypes.ENUM(...Object.values(CandidateJudgingStatus)),
      allowNull: true,
      validate: { isIn: [Object.values(CandidateJudgingStatus)] },
    },
    disqualificationReason: { type: DataTypes.TEXT, allowNull: true },
    eliminatedAtPhase: { type: DataTypes.STRING(16), allowNull: true },
    disqualifiedAtPhase: { type: DataTypes.STRING(16), allowNull: true },

    bio: { type: DataTypes.TEXT, allowNull: true },
    additionalPhotos: { type: DataTypes.JSONB, allowNull: true, defaultValue: [] },
    additionalVideos: { type: DataTypes.JSONB, allowNull: true, defaultValue: [] },

    voteCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  {
    sequelize: database,
    tableName: "Application",
    timestamps: true,
  },
);

export default Application;

// A submitted application always has a representing LGA: it defaults to
// the contestant's own local government until an Admin changes it.
Application.addHook("beforeSave", (application: Application) => {
  if (
    application.get("status") === ApplicationStatus.Submitted &&
    !application.get("representingLga") &&
    application.get("localGovernment")
  ) {
    application.set("representingLga", application.get("localGovernment") as string);
  }
});
