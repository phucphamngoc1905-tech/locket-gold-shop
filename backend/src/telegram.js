import crypto from 'node:crypto';

const TG_API = 'https://api.telegram.org';

async function callTelegram(botToken, method, payload) {
  if (!botToken) return null;
  const res = await fetch(`${TG_API}/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.description || `Telegram HTTP ${res.status}`);
  }
  return data.result;
}

export async function sendTelegramMessage(botToken, chatId, text, extra = {}) {
  if (!botToken || !chatId) return null;
  return callTelegram(botToken, 'sendMessage', {
    chat_id: String(chatId).trim(),
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...extra,
  });
}

export async function answerCallbackQuery(botToken, callbackQueryId, text) {
  if (!botToken || !callbackQueryId) return null;
  return callTelegram(botToken, 'answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text,
    show_alert: false,
  });
}

export async function editMessageText(botToken, chatId, messageId, text) {
  if (!botToken || !chatId || !messageId) return null;
  return callTelegram(botToken, 'editMessageText', {
    chat_id: String(chatId).trim(),
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });
}

export async function registerTelegramWebhook(botToken, webhookUrl, secretToken) {
  if (!botToken || !webhookUrl) return null;
  return callTelegram(botToken, 'setWebhook', {
    url: webhookUrl,
    secret_token: secretToken,
    allowed_updates: ['message', 'callback_query'],
  });
}

export function deriveTelegramSecret(botToken) {
  return crypto
    .createHash('sha256')
    .update(`tg_wh_${botToken || ''}`)
    .digest('hex')
    .slice(0, 32);
}

export function formatOrderInfoHtml(order) {
  const mitm =
    order.os === 'ios' && order.mitmApps?.length
      ? `\n📱 <b>App MITM:</b> ${order.mitmApps.join(', ')}`
      : '';
  return [
    `🛒 <b>ĐƠN HÀNG MỚI #${order.orderCode}</b>`,
    `👤 <b>Locket:</b> @${order.username}`,
    `📦 <b>Gói:</b> ${order.packageName} (${Number(order.amount || 0).toLocaleString('vi-VN')} đ)`,
    `💻 <b>Thiết bị:</b> ${String(order.os || 'ios').toUpperCase()}${mitm}`,
    order.contact ? `📞 <b>Liên hệ:</b> ${order.contact}` : '',
    order.note ? `📝 <b>Ghi chú:</b> ${order.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatPaymentConfirmHtml(order, source = 'Xác nhận thủ công') {
  return [
    `💰 <b>XÁC NHẬN TIỀN VỀ #${order.orderCode}</b>`,
    `💵 <b>Số tiền:</b> ${Number(order.amount || 0).toLocaleString('vi-VN')} đ`,
    `👤 <b>Khách Locket:</b> @${order.username}`,
    `📦 <b>Gói:</b> ${order.packageName}`,
    `🔎 <b>Nguồn:</b> ${source}`,
  ].join('\n');
}

export function formatApproveRequestHtml(order) {
  return [
    `⚡ <b>DUYỆT NÂNG CẤP #${order.orderCode}</b>`,
    `👤 <b>Locket:</b> @${order.username}`,
    `📦 <b>Gói:</b> ${order.packageName} — <b>${Number(order.amount || 0).toLocaleString('vi-VN')} đ</b>`,
    `💻 <b>OS:</b> ${String(order.os || 'ios').toUpperCase()}`,
    `<i>Bấm nút bên dưới sau khi thấy tiền vào Techcombank:</i>`,
  ].join('\n');
}
