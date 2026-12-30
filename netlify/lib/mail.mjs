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
  const subject = '【小项目基地】请验证你的邮箱';
  const text = [
    '你好：',
    '',
    '你正在注册「小项目基地」。请在 24 小时内打开下面的链接完成邮箱验证：',
    verifyUrl,
    '',
    '验证后即可返回首页登录。如果这不是你本人的操作，可以忽略这封邮件。',
    '',
    '小项目基地',
  ].join('\n');

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',\'Microsoft YaHei\',sans-serif;line-height:1.7;color:#1f2937">',
    '<h2 style="color:#4f46e5">验证你的邮箱</h2>',
    '<p>你好：</p>',
    '<p>你正在注册「小项目基地」。请在 24 小时内点击下面的按钮完成邮箱验证：</p>',
    `<p><a href="${safeUrl}" style="display:inline-block;padding:10px 20px;border-radius:8px;background:#4f46e5;color:#ffffff;text-decoration:none">验证邮箱</a></p>`,
    '<p>如果按钮无法点击，请复制下面的链接到浏览器打开：<br>',
    `<span style="word-break:break-all;color:#4f46e5">${safeUrl}</span></p>`,
    '<p>如果这不是你本人的操作，可以忽略这封邮件。</p>',
    '<p style="color:#6b7280">小项目基地</p>',
    '</div>',
  ].join('');

  return { to, subject, text, html, verifyUrl };
}

function buildPasswordResetEmail(to, resetUrl) {
  const safeUrl = escapeHtml(resetUrl);
  const subject = '【小项目基地】重置你的密码';
  const text = [
    '你好：',
    '',
    '你正在申请重置「小项目基地」的登录密码。请在 30 分钟内打开下面的链接设置新密码：',
    resetUrl,
    '',
    '如果这不是你本人的操作，请忽略这封邮件，你的密码不会被修改。',
    '',
    '小项目基地',
  ].join('\n');

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',\'Microsoft YaHei\',sans-serif;line-height:1.7;color:#1f2937">',
    '<h2 style="color:#4f46e5">重置你的密码</h2>',
    '<p>你好：</p>',
    '<p>你正在申请重置「小项目基地」的登录密码。请在 30 分钟内点击下面的按钮设置新密码：</p>',
    `<p><a href="${safeUrl}" style="display:inline-block;padding:10px 20px;border-radius:8px;background:#4f46e5;color:#ffffff;text-decoration:none">重置密码</a></p>`,
    '<p>如果按钮无法点击，请复制下面的链接到浏览器打开：<br>',
    `<span style="word-break:break-all;color:#4f46e5">${safeUrl}</span></p>`,
    '<p>如果这不是你本人的操作，请忽略这封邮件，你的密码不会被修改。</p>',
    '<p style="color:#6b7280">小项目基地</p>',
    '</div>',
  ].join('');

  return { to, subject, text, html, resetUrl };
}

function buildEmailChangeVerificationEmail(to, verifyUrl, oldEmail) {
  const safeUrl = escapeHtml(verifyUrl);
  const safeOldEmail = escapeHtml(oldEmail || '原邮箱');
  const safeNewEmail = escapeHtml(to);
  const subject = '【小项目基地】请确认更换邮箱';
  const text = [
    '你好：',
    '',
    `你正在申请将「小项目基地」账号的登录邮箱从 ${oldEmail || '原邮箱'} 更换为 ${to}。`,
    '请在 24 小时内打开下面的链接确认更换：',
    verifyUrl,
    '',
    '如果这不是你本人的操作，请忽略这封邮件，你的邮箱不会被修改。',
    '',
    '小项目基地',
  ].join('\n');

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',\'Microsoft YaHei\',sans-serif;line-height:1.7;color:#1f2937">',
    '<h2 style="color:#4f46e5">确认更换邮箱</h2>',
    '<p>你好：</p>',
    `<p>你正在申请将「小项目基地」账号的登录邮箱从 <strong>${safeOldEmail}</strong> 更换为 <strong>${safeNewEmail}</strong>。</p>`,
    '<p>请在 24 小时内点击下面的按钮确认更换：</p>',
    `<p><a href="${safeUrl}" style="display:inline-block;padding:10px 20px;border-radius:8px;background:#4f46e5;color:#ffffff;text-decoration:none">确认更换邮箱</a></p>`,
    '<p>如果按钮无法点击，请复制下面的链接到浏览器打开：<br>',
    `<span style="word-break:break-all;color:#4f46e5">${safeUrl}</span></p>`,
    '<p>如果这不是你本人的操作，请忽略这封邮件，你的邮箱不会被修改。</p>',
    '<p style="color:#6b7280">小项目基地</p>',
    '</div>',
  ].join('');

  return { to, subject, text, html, verifyUrl, purpose: 'email-change' };
}

function buildEmailChangedNoticeEmail(to, newEmail) {
  const safeNewEmail = escapeHtml(newEmail);
  const subject = '【小项目基地】你的邮箱已被更换';
  const text = [
    '你好：',
    '',
    `你的「小项目基地」账号邮箱刚刚被更换为 ${newEmail}。`,
    '如果这不是你本人的操作，请立即通过新邮箱使用“忘记密码”重置密码，并检查账号安全。',
    '',
    '小项目基地',
  ].join('\n');

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',\'Microsoft YaHei\',sans-serif;line-height:1.7;color:#1f2937">',
    '<h2 style="color:#4f46e5">邮箱已更换</h2>',
    '<p>你好：</p>',
    `<p>你的「小项目基地」账号邮箱刚刚被更换为 <strong>${safeNewEmail}</strong>。</p>`,
    '<p>如果这不是你本人的操作，请立即通过新邮箱使用“忘记密码”重置密码，并检查账号安全。</p>',
    '<p style="color:#6b7280">小项目基地</p>',
    '</div>',
  ].join('');

  return { to, subject, text, html, newEmail, purpose: 'email-changed' };
}

function formatBeijingTime(date) {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch (error) {
    return date.toISOString();
  }
}

function buildFeedbackEmail(to, { user, category, content, submittedAt }) {
  const safeCategory = escapeHtml(category || '其他');
  const displayName = (user && user.displayName) || '';
  const email = (user && user.email) || '';
  const userId = user && user.id != null ? String(user.id) : '';
  const safeName = escapeHtml(displayName || '未设置昵称');
  const safeEmail = escapeHtml(email || '未知邮箱');
  const safeUserId = escapeHtml(userId || '-');
  const safeContent = escapeHtml(content || '');
  const timeText = formatBeijingTime(submittedAt instanceof Date ? submittedAt : new Date());
  const subject = `【鸡米花游戏网】新意见 · ${category || '其他'}`;
  const text = [
    '你好，站长：',
    '',
    '「鸡米花游戏网」意见箱收到一条新意见：',
    '',
    `分类：${category || '其他'}`,
    `用户：${displayName || '未设置昵称'}（${email || '未知邮箱'}，ID ${userId || '-'}）`,
    `时间：${timeText}（北京时间）`,
    '',
    '内容：',
    content || '',
    '',
    '—— 鸡米花游戏网意见箱',
  ].join('\n');

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',\'Microsoft YaHei\',sans-serif;line-height:1.7;color:#1f2937">',
    '<h2 style="color:#255de3">意见箱收到新意见</h2>',
    '<p>「鸡米花游戏网」意见箱收到一条新意见：</p>',
    '<table style="border-collapse:collapse;margin:0 0 14px">',
    `<tr><td style="padding:3px 14px 3px 0;color:#6b7280">分类</td><td>${safeCategory}</td></tr>`,
    `<tr><td style="padding:3px 14px 3px 0;color:#6b7280">用户</td><td>${safeName}（${safeEmail}，ID ${safeUserId}）</td></tr>`,
    `<tr><td style="padding:3px 14px 3px 0;color:#6b7280">时间</td><td>${escapeHtml(timeText)}（北京时间）</td></tr>`,
    '</table>',
    `<div style="white-space:pre-wrap;word-break:break-word;padding:12px 14px;background:#f3f7ff;border:1px solid #dde6f6;border-radius:10px">${safeContent}</div>`,
    '<p style="color:#6b7280;margin-top:18px">—— 鸡米花游戏网意见箱</p>',
    '</div>',
  ].join('');

  return { to, subject, text, html, purpose: 'feedback', category, content, userEmail: email };
}

async function deliverEmail(message) {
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
      from: process.env.MAIL_FROM || `"小项目基地" <${smtpUser}>`,
      to: message.to,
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

export async function sendVerificationEmail({ to, verifyUrl }) {
  await deliverEmail(buildVerificationEmail(to, verifyUrl));
}

export async function sendPasswordResetEmail({ to, resetUrl }) {
  await deliverEmail(buildPasswordResetEmail(to, resetUrl));
}

export async function sendEmailChangeVerificationEmail({ to, verifyUrl, oldEmail }) {
  await deliverEmail(buildEmailChangeVerificationEmail(to, verifyUrl, oldEmail));
}

export async function sendEmailChangedNotice({ to, newEmail }) {
  await deliverEmail(buildEmailChangedNoticeEmail(to, newEmail));
}

export async function sendFeedbackEmail({ to, user, category, content, submittedAt }) {
  await deliverEmail(buildFeedbackEmail(to, { user, category, content, submittedAt }));
}
