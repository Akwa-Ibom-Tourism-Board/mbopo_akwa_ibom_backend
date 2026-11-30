import { database } from "./database";
import "../auth/User";
import "../applicants/application/Application";
import "../notifications/Notification";
import "../messages/Message";
import "../admin/users/AdminUser";
import "../admin/judging/JudgeScore";
import "../admin/stages/PhaseState";
import "../admin/activity/ActivityLog";
import "../messages/MessageReply";
import "../messages/ComplainantReply";
import "../admin/voting-content/VoteTier";
import "../admin/voting-content/NewsPost";
import "../admin/voting-content/Sponsor";
import "../registration/RegistrationSetting";
import "../admin/groups/Group";
import "../admin/groups/GroupJudge";
import "../admin/groups/GroupCandidate";
import "../admin/broadcasts/NotificationBroadcast";

export async function syncDatabases() {
  console.log("📥 Registering models...");

  console.log("🔄 Syncing databases...");
  // `alter: true` re-diffs every table on each boot and, on Postgres, can
  // pile up duplicate constraints/indexes. Opt-in only; use migrations/.
  await database.sync(
    process.env.DB_SYNC_ALTER === "true" ? { alter: true } : {},
  );
  console.log("✅ All databases synced successfully");
}
