
import nodemailer from "nodemailer";
import { env } from "./env";

export const transporter = nodemailer.createTransport({
  host: env.mail.smtpHost,

  port: env.isProduction ? 587 : 465,

  secure: !env.isProduction,

  auth: {
    user: env.mail.user,
    pass: env.mail.pass,
  },
});

interface MailOptions {
  to: string;
  subject: string;
  html: string;
}

export const sendMail = async ({
  to,
  subject,
  html,
}: MailOptions) => {
  try {
    const info = await transporter.sendMail({
      from: env.mail.user,
      to,
      subject,
      html,
    });

    return {
      success: true,
      messageId: info.messageId,
    };
  } catch (error) {
    console.error("Email sending failed:", error);
    throw error;
  }
};
