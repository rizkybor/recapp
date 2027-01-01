import { createTransport } from 'nodemailer';

export type Mail = { to: string; subject: string; text: string };

/** null bila SMTP belum diatur. */
export function createMailer(env: NodeJS.ProcessEnv): ((mail: Mail) => Promise<void>) | null {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass } = env;
  if (!host || !user || !pass) return null;
  const port = Number(env.SMTP_PORT || 465);
  const transport = createTransport({ host, port, secure: port === 465, requireTLS: true, auth: { user, pass }, connectionTimeout: 15_000, socketTimeout: 30_000 });
  return async (mail) => {
    await transport.sendMail({ from: { name: 'Recapp', address: env.MAIL_FROM || user }, ...mail });
  };
}
