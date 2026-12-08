const nodemailer = require('nodemailer');

let transporter;

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT || 587) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }
  return transporter;
}

/**
 * Best-effort password-reset email. Returns { sent: false } (without throwing)
 * when SMTP is not configured, e.g. local demo mode.
 */
async function sendPasswordResetEmail(email, resetLink) {
  if (!smtpConfigured()) {
    return { sent: false, reason: 'SMTP not configured' };
  }
  try {
    await getTransporter().sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: email,
      subject: 'SHU-Pool password reset',
      text: `You asked to reset your SHU-Pool password. Use this link within 30 minutes:\n\n${resetLink}\n\nIf you did not request this, ignore this email.`,
      html: `<p>You asked to reset your SHU-Pool password.</p><p><a href="${resetLink}">Reset your password</a> (link expires in 30 minutes).</p><p>If you did not request this, ignore this email.</p>`
    });
    return { sent: true };
  } catch (error) {
    console.error('Failed to send password reset email:', error.message);
    return { sent: false, reason: error.message };
  }
}

module.exports = { sendPasswordResetEmail, smtpConfigured };
