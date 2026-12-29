/**
 * Gửi thông báo tức thời cho Admin qua Discord Webhook hoặc webhook JSON tùy chỉnh (n8n / Make / Zapier).
 * Không bao giờ ném lỗi để không làm gián đoạn luồng tạo đơn hay webhook thanh toán.
 */
export async function sendAdminAlert({ webhookUrl, title, description, color = 0xf5c451, fields = [] }) {
  const url = String(webhookUrl || '').trim();
  if (!url || !/^https:\/\//i.test(url)) return { ok: false, error: 'URL webhook phải bắt đầu bằng https://.' };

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
    let response;
    let responseText = '';
    let rateLimitWaitMs = 0;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt > 0 && rateLimitWaitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, rateLimitWaitMs));
      }
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      responseText = await response.text().catch(() => '');
      if (response.status !== 429 || attempt > 0) break;
      const retryHeader = Number(response.headers.get('retry-after'));
      let bodyRetryAfter = 0;
      try {
        bodyRetryAfter = Number(JSON.parse(responseText)?.retry_after || 0);
      } catch {
        // Some proxies return an HTML rate-limit page instead of Discord's JSON response.
      }
      const retrySeconds = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : bodyRetryAfter;
      rateLimitWaitMs = Math.ceil(retrySeconds * 1000);
      if (!rateLimitWaitMs || rateLimitWaitMs > 10_000) break;
    }

    if (!response.ok) {
      let remoteMessage = '';
      try {
        const responseJson = JSON.parse(responseText);
        remoteMessage = responseJson.message || responseJson.error || responseJson.detail || '';
      } catch {
        remoteMessage = responseText;
      }
      const retryHeader = response.headers.get('retry-after');
      const retryNote = response.status === 429 && retryHeader
        ? ` Retry-After: ${retryHeader} giây.`
        : response.status === 429
          ? ' Webhook đang bị giới hạn tần suất; đợi một lúc rồi thử lại.'
          : '';
      return {
        ok: false,
        status: response.status,
        error: `${String(remoteMessage || response.statusText || 'Webhook từ chối yêu cầu').slice(0, 300)}${retryNote}`,
      };
    }
    return { ok: true, status: response.status };
  } catch (err) {
    return { ok: false, error: err?.name === 'TimeoutError' ? 'Webhook quá thời gian phản hồi.' : (err?.message || 'Không kết nối được webhook.') };
  }
}
