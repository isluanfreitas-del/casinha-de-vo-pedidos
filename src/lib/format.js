export function formatBRL(value) {
  const num = Number(value) || 0;
  return num.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatOrderNumber(num) {
  return `#${String(Number(num) || 0).padStart(3, '0')}`;
}

export function getBahiaParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Bahia',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = {};
  for (const p of formatter.formatToParts(date)) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

export function getPromoStatus(settings, now = new Date()) {
  const cutoffStr = settings?.promo_cutoff_time || '20:00';
  const [cutH, cutM] = cutoffStr.split(':').map((n) => Number(n) || 0);
  const enabled = settings?.promo_enabled !== false;

  if (!enabled) {
    return {
      active: false,
      secondsRemaining: 0,
      cutoffLabel: `${String(cutH).padStart(2, '0')}h${cutM ? String(cutM).padStart(2, '0') : ''}`,
    };
  }

  const bahia = getBahiaParts(now);
  const nowSec = bahia.hour * 3600 + bahia.minute * 60 + bahia.second;
  const cutSec = cutH * 3600 + cutM * 60;
  const remaining = cutSec - nowSec;

  return {
    active: remaining > 0,
    secondsRemaining: Math.max(remaining, 0),
    cutoffLabel: `${String(cutH).padStart(2, '0')}h${cutM ? String(cutM).padStart(2, '0') : ''}`,
  };
}

export function formatCountdownLong(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
}

export function formatCountdownShort(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function formatTimeBR(isoString) {
  if (!isoString) return '--:--';
  const d = new Date(isoString);
  return d.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Bahia',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTimeBR(isoString) {
  if (!isoString) return '--/-- --:--';
  const d = new Date(isoString);
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Bahia',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getMinutesSince(isoString, now = Date.now()) {
  if (!isoString) return 0;
  const diffMs = now - new Date(isoString).getTime();
  return Math.max(0, Math.floor(diffMs / 60000));
}

export function formatElapsed(isoString, now = Date.now()) {
  const mins = getMinutesSince(isoString, now);
  if (mins < 1) return 'agora';
  if (mins === 1) return 'há 1 min';
  if (mins < 60) return `há ${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `há ${h}h${m > 0 ? `${m}m` : ''}`;
}

export function normalizePhoneBR(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function buildWhatsAppOrderUrl(order, settings) {
  const storeWa = normalizePhoneBR(settings?.whatsapp || '5575983577835');
  const num = formatOrderNumber(order.order_number);
  const hora = formatTimeBR(order.created_at);
  const itemsLines = (order.items || []).map((it) => {
    const flavorTxt = it.flavor ? ` (${it.flavor})` : '';
    return `• ${it.qty}x ${it.name}${flavorTxt} — ${formatBRL(it.line_total ?? it.unit_price * it.qty)}`;
  });

  const trackingUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/pedido/${order.id}?t=${order.client_token}`
      : '';

  const lines = [
    `🏡 *CASINHA DE VÓ*`,
    `🧾 *PEDIDO ${num}*`,
    `👤 Cliente: ${order.customer_name}`,
    order.customer_whatsapp ? `📱 WhatsApp: ${order.customer_whatsapp}` : null,
    `🕐 Horário: ${hora}`,
    `🛍️ Retirada no balcão`,
    `💳 Pagamento: Pix antecipado`,
    `━━━━━━━━━━━━━━━`,
    `*ITENS DO PEDIDO*`,
    ...itemsLines,
    `━━━━━━━━━━━━━━━`,
    `💰 *TOTAL: ${formatBRL(order.total)}*`,
    Number(order.discount_total) > 0
      ? `💛 Economia (preço até ${settings?.promo_cutoff_time || '20:00'}): ${formatBRL(order.discount_total)}`
      : null,
    order.notes ? `📝 Observação: ${order.notes}` : null,
    ``,
    `✅ Já realizei o Pix! Segue o comprovante para conferência.`,
    trackingUrl ? `📍 Acompanhar pedido: ${trackingUrl}` : null,
  ].filter((l) => l !== null);

  return `https://wa.me/${storeWa}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function shortCustomerName(fullName) {
  const parts = String(fullName || 'Cliente')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length <= 1) return parts[0] || 'Cliente';
  // Se o segundo termo for preposição curta ("de", "da", "do", "dos", "das"), pula para o sobrenome real
  const preps = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);
  if (parts.length >= 3 && preps.has(parts[1].toLowerCase())) {
    return `${parts[0]} ${parts[2]}`;
  }
  return `${parts[0]} ${parts[1]}`;
}

export function buildWhatsAppCustomerChatUrl(order, message = '') {
  const phone = normalizePhoneBR(order.customer_whatsapp);
  if (!phone) return '';
  if (!message) return `https://wa.me/${phone}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppReadyText(order) {
  const num = formatOrderNumber(order.order_number);
  return `Olá, ${order.customer_name}! 🏡💛\n\nSeu pedido *${num}* no *Casinha de Vó* já está *PRONTO*! Pode descer e informar o número *${num}* no balcão. 😋`;
}

export function buildWhatsAppAwaitingPixText(order) {
  const num = formatOrderNumber(order.order_number);
  if (order.status === 'expired') {
    return `Olá, ${order.customer_name}! Aqui é da *Casinha de Vó*.\n\nVimos que o tempo de reserva do seu pedido *${num}* (${formatBRL(order.total)}) expirou antes da confirmação do Pix.\n\nSe você já realizou o pagamento, por favor volte na página do seu pedido e clique em *"Já paguei"* ou envie o comprovante por aqui para conferirmos e liberarmos!`;
  }
  return `Olá, ${order.customer_name}! Aqui é da *Casinha de Vó*.\n\nVimos que o seu pedido *${num}* (${formatBRL(order.total)}) ainda está aguardando a confirmação do Pix.\n\nSe já deu tudo certo com o pagamento, por favor volte até a página onde fez o pedido e clique em *"Já paguei"* ou envie o comprovante por aqui para liberarmos o preparo na hora!`;
}

export function buildWhatsAppReadyUrl(order) {
  return buildWhatsAppCustomerChatUrl(order, buildWhatsAppReadyText(order));
}

/**
 * Abre o WhatsApp do cliente SEM acumular dezenas de abas "Compartilhe no WhatsApp":
 * - mode === 'app' (padrão Windows): abre direto no WhatsApp Desktop via protocolo whatsapp:// (ZERO abas novas!)
 * - mode === 'web': reutiliza sempre a MESMA única aba do WhatsApp Web ('casinha_whatsapp_tab')
 */
export function openWhatsAppDirect(phoneRaw, message = '', mode = 'app') {
  const phone = normalizePhoneBR(phoneRaw);
  if (!phone) return false;

  const encoded = message ? `&text=${encodeURIComponent(message)}` : '';

  if (mode === 'app') {
    const appUrl = `whatsapp://send?phone=${phone}${encoded}`;
    // Usa link temporário para acionar o protocolo nativo sem criar nenhuma aba no Chrome
    const a = document.createElement('a');
    a.href = appUrl;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }

  // Modo WhatsApp Web: reutiliza sempre o mesmo nome de janela/aba
  const webUrl = `https://web.whatsapp.com/send?phone=${phone}${encoded}`;
  window.open(webUrl, 'casinha_whatsapp_tab');
  return true;
}
