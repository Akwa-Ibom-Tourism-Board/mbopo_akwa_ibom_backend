import merge from "lodash.merge";
import dotenv from "dotenv";

dotenv.config();

const stage: any = process.env.NODE_ENV;
let config;

if (stage === "development") {
  config = require("./development").default;
} else if (stage === "production") {
  config = require("./production").default;
}

const {
  APP_SECRET,
  CAPTCHA_SECRET_KEY,
  SMTP_GMAIL_USER,
  SMTP_GMAIL_PASSWORD,
  ZEPTOMAIL_API_TOKEN,
  ZEPTOMAIL_API_URL,
  ZEPTOMAIL_TOKEN,
  ZEPTO_EMAIL_FROM,
  ZEPTO_EMAIL_VOTING_FROM,
  TERMI_API_KEY,
  TERMI_BASE_URL,
  TERMI_SENDER_ID,
  DVP_BASE_URL,
  DVP_SECRET_KEY,
  DVP_PROGRAM_ID,
  MESSAGES_NOTIFY_EMAIL,
  ZOHO_CLIENT_ID,
  ZOHO_CLIENT_SECRET,
  ZOHO_REFRESH_TOKEN,
  ZOHO_ACCOUNT_ID,
  ZOHO_INBOX_FOLDER_ID,
} = process.env;

export default merge(
  {
    stage,
    APP_SECRET,
    CAPTCHA_SECRET_KEY,
    SMTP_GMAIL_USER,
    SMTP_GMAIL_PASSWORD,
    ZEPTOMAIL_API_TOKEN,
    ZEPTOMAIL_API_URL,
    ZEPTOMAIL_TOKEN,
    ZEPTO_EMAIL_FROM,
    ZEPTO_EMAIL_VOTING_FROM,
    TERMI_API_KEY,
    TERMI_BASE_URL,
    TERMI_SENDER_ID,
    DVP_BASE_URL,
    DVP_SECRET_KEY,
    DVP_PROGRAM_ID,
    MESSAGES_NOTIFY_EMAIL,
    // Same Zoho Mail account (info@akhtdc.com.ng) in both dev and
    // production — not per-environment, unlike DATABASE_URL/Cloudinary.
    ZOHO_CLIENT_ID,
    ZOHO_CLIENT_SECRET,
    ZOHO_REFRESH_TOKEN,
    ZOHO_ACCOUNT_ID,
    ZOHO_INBOX_FOLDER_ID,
  },
  config,
);
