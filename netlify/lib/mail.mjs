import nodemailer from 'nodemailer';

const capturedEmails = [];

// 仅供本地/CI 测试使用：显式设置 MAIL_TRANSPORT=capture 时，把邮件保存在进程内
export function getCapturedEmails() {
  return capturedEmails;
}

export function resetCapturedEmails() {
  capturedEmails.length = 0;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function parseBoolean(value, fallback) {
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function buildVerificationEmail(to, verifyUrl) {
  const safeUrl = escapeHtml(verifyUrl);
  const subject = '【知天气】请验证你的邮箱';
  const text = [
    '你好：',
    '',
    '你正在注册「知天气」。请在 24 小时内打开下面的链接完成邮箱验证：',
    verifyUrl,
    '',
    '验证后即可返回知天气登录。如果这不是你本人的操作，可以忽略这封邮件。',
    '',
    '知天气 · 我的小项目基地',
  ].join('\n');

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',\'Microsoft YaHei\',sans-serif;line-height:1.7;color:#1f2937">',
    '<h2 style="color:#1565c0">验证你的邮箱</h2>',
    '<p>你好：</p>',
    '<p>你正在注册「知天气」。请在 24 小时内点击下面的按钮完成邮箱验证：</p>',
    `<p><a href="${safeUrl}" style="display:inline-block;padding:10px 20px;border-radius:8px;background:#1565c0;color:#ffffff;text-decoration:none">验证邮箱</a></p>`,
    '<p>如果按钮无法点击，请复制下面的链接到浏览器打开：<br>',
    `<span style="word-break:break-all;color:#1565c0">${safeUrl}</span></p>`,
    '<p>如果这不是你本人的操作，可以忽略这封邮件。</p>',
    '<p style="color:#6b7280">知天气 · 我的小项目基地</p>',
    '</div>',
  ].join('');

  return { to, subject, text, html, verifyUrl };
}

export async function sendVerificationEmail({ to, verifyUrl }) {
  const message = buildVerificationEmail(to, verifyUrl);

  if (String(process.env.MAIL_TRANSPORT || '').toLowerCase() === 'capture') {
    capturedEmails.push(message);
    return;
  }

  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (!smtpUser || !smtpPass) {
    const error = new Error('SMTP 环境变量未配置');
    error.code = 'MAIL_NOT_CONFIGURED';
    throw error;
  }

  const port = Number(process.env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.qq.com',
    port,
    secure: parseBoolean(process.env.SMTP_SECURE, port === 465),
    auth: { user: smtpUser, pass: smtpPass },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
    logger: false,
    debug: false,
  });

  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM || `"知天气" <${smtpUser}>`,
      to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  } finally {
    transport.close();
  }
}
