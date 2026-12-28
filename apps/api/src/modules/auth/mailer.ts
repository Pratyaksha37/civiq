import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import type { Environment } from '../../config.js';

export interface ResetMail {
  to: string;
  resetUrl: string;
}
export interface Mailer {
  sendReset(mail: ResetMail): Promise<void>;
}

export function createMailer(config: Environment): Mailer {
  if (config.MAIL_MODE === 'smtp') {
    const transport = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_PORT === 465,
      requireTLS: config.SMTP_PORT !== 465,
      auth: { user: config.SMTP_USER ?? '', pass: config.SMTP_PASSWORD ?? '' },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10_000,
    });
    return {
      async sendReset({ to, resetUrl }) {
        await transport.sendMail({
          from: config.MAIL_FROM,
          to,
          subject: 'Reset your Civiq password',
          text: `Reset your password using this single-use link. It expires in 30 minutes.\n\n${resetUrl}\n\nIf you did not request this, ignore this email.`,
        });
      },
    };
  }
  if (config.NODE_ENV === 'production')
    throw new Error('Development outbox is disabled in production');
  // Compiled dist/modules/auth and source src/modules/auth resolve to the same root.
  const directory = fileURLToPath(
    new URL('../../../../../.cache/mail', import.meta.url),
  );
  return {
    async sendReset(mail) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(
        `${directory}/${randomUUID()}.json`,
        JSON.stringify(mail),
        { mode: 0o600, flag: 'wx' },
      );
    },
  };
}
