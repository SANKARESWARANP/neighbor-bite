
import nodemailer from "nodemailer";

const isProduction = process.env.IS_PRODUCTION === "true";

export const transporter = nodemailer.createTransport({
  host: isProduction
    ? process.env.SMTP_HOST
    : "smtp.gmail.com",

  port: isProduction ? 587 : 465,

  secure: !isProduction ? true : false,

  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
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
      from: process.env.EMAIL_USER,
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
