import { wrapEmailHtml } from "../configurations/email";

export const voteCodeTemplate = (code: string) => ({
  subject: "Your voting code — Mbopo Akwa Ibom",
  htmlBody: wrapEmailHtml(
    `Use this code to confirm your vote:<br><br>
     <strong style="font-size: 28px; letter-spacing: 4px;">${code}</strong><br><br>
     It expires in 10 minutes. Each person can vote once. If you didn't ask for this, you can safely ignore this email.`,
  ),
});
