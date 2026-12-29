import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

/** Name shown in every outgoing email — subject, heading and footer. */
const BRAND = 'AD & Sons Commission Shop';

@Injectable()
export class MailService {
  private readonly logger = new Logger('MailService');
  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
      const port = Number(process.env.SMTP_PORT) || 587;
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
      this.logger.log('SMTP configured — OTP emails will be sent.');
    } else {
      this.logger.warn(
        'SMTP not configured (SMTP_USER/SMTP_PASS missing). OTPs will be logged to console for testing.',
      );
    }
  }

  /** Returns true if a real email was sent, false if dev-logged. */
  async sendOtp(to: string, otp: string, name?: string): Promise<boolean> {
    return this.send({
      to,
      otp,
      name,
      subject: `Password Reset Code — ${BRAND}`,
      heading: 'Password reset code',
      intro: 'Use the code below to reset your password.',
    });
  }

  /**
   * Verification code for a sensitive action (for example closing a season).
   * `action` is shown to the recipient so an unexpected code is obvious.
   */
  async sendActionOtp(
    to: string,
    otp: string,
    action: string,
    name?: string,
  ): Promise<boolean> {
    return this.send({
      to,
      otp,
      name,
      subject: `Verification Code — ${action} — ${BRAND}`,
      heading: 'Verification code',
      intro: `Use the code below to confirm this action: <b>${action}</b>.`,
    });
  }

  private async send(o: {
    to: string;
    otp: string;
    name?: string;
    subject: string;
    heading: string;
    intro: string;
  }): Promise<boolean> {
    const greeting = o.name ? `Dear ${o.name},` : 'Hello,';
    const plainIntro = o.intro.replace(/<\/?b>/g, '');
    const text =
      `${greeting}\n\n${plainIntro}\n\nYour code is: ${o.otp}\n\n` +
      `This code expires in 5 minutes. If you did not request it, please ignore this email ` +
      `and consider changing your password.\n\n${BRAND}`;
    const html = `<div style="font-family:system-ui,Segoe UI,sans-serif;max-width:480px;margin:auto">
      <h2 style="color:#1c7a4f;margin:0 0 4px">${BRAND}</h2>
      <p style="color:#152019;font-size:14px;margin:0 0 4px">${greeting}</p>
      <p style="color:#516359;font-size:14px;margin:0 0 14px">${o.intro}</p>
      <div style="font-size:30px;font-weight:700;letter-spacing:8px;color:#152019;background:#eef1ea;padding:16px 20px;border-radius:12px;text-align:center">${o.otp}</div>
      <p style="color:#516359;font-size:13px;margin-top:14px">This code expires in <b>5 minutes</b>. If you did not request it, please ignore this email and consider changing your password.</p>
      <p style="color:#788a7f;font-size:12px;margin-top:18px;border-top:1px solid #e3e8de;padding-top:10px">${BRAND} · Commission Shop &amp; Arhti</p>
    </div>`;
    if (!this.transporter) {
      this.logger.warn(`DEV OTP for ${o.to}: ${o.otp}`);
      return false;
    }
    try {
      await this.transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: o.to,
        subject: o.subject,
        text,
        html,
      });
      this.logger.log(`OTP email sent to ${o.to}`);
      return true;
    } catch (e) {
      this.logger.error(`OTP email failed for ${o.to}: ${(e as Error).message}`);
      this.logger.warn(`DEV OTP for ${o.to}: ${o.otp}`);
      return false;
    }
  }
}
