import axios from "axios";
import configurations from ".";
import log from "./logger";

// Text messages through Termii (the same account as the hotel platform).
// Used for voting codes as an alternative to email.

const SENDER_ID = configurations.TERMI_SENDER_ID || "AKSHTBoard";

export const smsConfigured = (): boolean =>
  Boolean(configurations.TERMI_API_KEY && configurations.TERMI_BASE_URL);

/** "+2348031234567" -> "+234 803 ••• 4567", for logs and screens. */
export const maskPhone = (phone: string): string =>
  phone.replace(/^(\+\d{3})(\d{3})\d{3}(\d{4})$/, "$1 $2 ••• $3");

/**
 * Sends one text. `to` is an international number such as +2348031234567.
 * Throws on any failure so the caller can tell the voter; the provider's
 * own reason goes to the server log, never to the voter.
 */
export const sendSms = async (to: string, message: string): Promise<void> => {
  if (!smsConfigured())
    throw new Error(
      "Termii is not configured (TERMI_API_KEY / TERMI_BASE_URL)",
    );
  try {
    const response = await axios.post(
      `${configurations.TERMI_BASE_URL}/api/sms/send`,
      {
        to: to.replace(/^\+/, ""), // Termii wants 234803…, without the plus
        from: SENDER_ID,
        sms: message,
        type: "plain",
        api_key: configurations.TERMI_API_KEY,
        channel: "dnd", // also reaches numbers that opted out of promotions
      },
      { timeout: 10_000 },
    );
    const { code, message_id, balance } = response.data ?? {};
    log(
      `SMS ${maskPhone(to)}: code=${code} msg="${message}" id=${message_id} balance=${balance}`,
    );
    if (code && code !== "ok")
      throw new Error(`Termii replied ${JSON.stringify(response.data)}`);
  } catch (error: any) {
    const detail = error?.response?.data
      ? JSON.stringify(error.response.data)
      : error.message;
    console.error(`SMS to ${maskPhone(to)} failed: ${detail}`);
    throw new Error("SMS could not be sent");
  }
};

export const voteCodeSms = (code: string): string =>
  `Your Mbopo Akwa Ibom voting code is ${code}. It expires in 10 minutes. Do not share it.`;
