import { wrapEmailHtml } from "../../configurations/email";
import configurations from "../../configurations";

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const adminPasswordResetTemplate = (
  firstName: string | null,
  temporaryPassword: string,
) => ({
  subject: "Your password has been reset — Mbopo Akwa Ibom",
  htmlBody: wrapEmailHtml(
    `Hello${firstName ? ` ${escapeHtml(firstName)}` : ""},<br><br>
     Your password for the Mbopo Akwa Ibom admin platform has just been reset by an administrator.<br><br>
     Use this temporary password to sign in:<br><br>
     <span style="font-family: monospace; font-size: 18px; letter-spacing: 1px;">${escapeHtml(temporaryPassword)}</span><br><br>
     Your old password no longer works. Please change this one in the settings tab after signing in. If you didn't expect this, contact an administrator right away.`,
    `${configurations.ADMIN_FRONTEND_URL}/login`,
    "Sign in",
  ),
});
