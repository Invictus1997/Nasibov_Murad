// Відправка email через SMTP (бібліотека nodemailer).
// Підійде будь-який SMTP: Gmail (пароль застосунку), Brevo, Mailtrap тощо.
// Якщо SMTP_HOST не задано (локальна розробка), лист не відправляється, а друкується в консоль.
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

const transporter = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : null;

export async function sendMail({ to, subject, text }) {
  if (!transporter) {
    if (process.env.NODE_ENV !== 'test') {
      console.log(`[mail] Кому: ${to}\nТема: ${subject}\n${text}\n`);
    }
    return;
  }
  await transporter.sendMail({ from: process.env.MAIL_FROM, to, subject, text });
}
