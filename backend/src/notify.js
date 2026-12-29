/**
 * Gửi thông báo tức thời cho Admin qua Discord Webhook hoặc webhook JSON tùy chỉnh (n8n / Make / Zapier).
 * Không bao giờ ném lỗi để không làm gián đoạn luồng tạo đơn hay webhook thanh toán.
 */
export async function sendAdminAlert({ webhookUrl, title, description, color = 0xf5c451, fields = [] }) {
  const url = String(webhookUrl || '').trim();
  if (!url || !/^https:\/\//i.test(url)) return false;

  const isDiscord =
    url.includes('discord.com/api/webhooks/') || url.includes('discordapp.com/api/webhooks/');

  const body = isDiscord
    ? {
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: String(title || 'Thông báo đơn hàng'),
            description: String(description || ''),
            color,
            fields: fields.map((f) => ({
              name: String(f.name || ''),
              value: String(f.value || '—'),
              inline: Boolean(f.inline),
            })),
            timestamp: new Date().toISOString(),
            footer: { text: 'Locket Gold Store' },
          },
        ],
      }
    : {
        source: 'locket-gold-store',
        title: String(title || ''),
        description: String(description || ''),
        fields,
        timestamp: new Date().toISOString(),
      };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
