import React, { useMemo, useState } from 'react';
import {
  Copy,
  Check,
  Download,
  Printer,
  RotateCcw,
  Save,
  Settings,
  TrendingUp,
  Wallet,
  ArrowLeftRight,
  Mic,
  MessageCircle,
  Play,
  Square,
  History,
  Banknote,
  QrCode,
  CreditCard,
  CircleDollarSign,
  CheckCircle2,
  Volume2,
  Store,
  Smartphone,
  Info,
} from 'lucide-react';
import {
  resetDailyCounter,
  saveTodayCashSession,
  updateOrderPaymentMethod,
  updateStoreSettings,
} from '../lib/store';
import {
  enqueueVoiceAnnouncement,
  listPortugueseVoices,
  setPreferredVoiceName,
} from '../lib/sound';
import { formatBRL, formatOrderNumber, formatTimeBR, getBahiaParts } from '../lib/format';

const PAYMENT_PILLS = [
  { id: 'dinheiro', label: 'Dinheiro', active: 'bg-amber-600 text-white border-amber-600' },
  { id: 'pix', label: 'Pix', active: 'bg-emerald-600 text-white border-emerald-600' },
  { id: 'debito', label: 'Débito', active: 'bg-sky-600 text-white border-sky-600' },
  { id: 'credito', label: 'Crédito', active: 'bg-indigo-600 text-white border-indigo-600' },
];

export default function CashClosingTab({
  orders,
  allTodayOrders = [],
  settings,
  cashSession,
  closedRegisters = [],
  onCashSessionChange,
  onOpenCashModal,
  onCloseRegister,
  onIncludeAllTodaySales,
  caixaPrefs,
  onCaixaPrefsChange,
  onRefresh,
  onTestPrint,
  onPrintClosing,
}) {
  const [form, setForm] = useState(() => ({ ...settings }));
  const [openingCashInput, setOpeningCashInput] = useState(() =>
    String(cashSession?.openingCash ?? 0)
  );
  const [countedCashInput, setCountedCashInput] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const [availableVoices, setAvailableVoices] = useState(() => listPortugueseVoices());

  React.useEffect(() => {
    const refreshVoices = () => setAvailableVoices(listPortugueseVoices());
    refreshVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
      return () =>
        window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
    }
  }, []);

  // Sincroniza quando o saldo inicial for alterado pelo modal Abrir/Fechar Caixa
  React.useEffect(() => {
    if (cashSession?.openingCash !== undefined) {
      setOpeningCashInput(String(cashSession.openingCash));
    }
  }, [cashSession?.openingCash]);

  const openingCash = Math.max(0, Number(String(openingCashInput).replace(',', '.')) || 0);
  const countedCash =
    String(countedCashInput).trim() === ''
      ? null
      : Number(String(countedCashInput).replace(',', '.'));

  const stats = useMemo(() => {
    const confirmed = orders.filter((o) =>
      ['preparing', 'ready', 'delivered'].includes(o.status)
    );
    const online = confirmed.filter((o) => o.origin === 'online');
    const balcao = confirmed.filter((o) => o.origin === 'balcao');
    const cancelled = orders.filter((o) => o.status === 'cancelled');
    const expired = orders.filter((o) => o.status === 'expired');

    const byPayment = { pix: 0, debito: 0, credito: 0, dinheiro: 0 };
    const countsByPayment = { pix: 0, debito: 0, credito: 0, dinheiro: 0 };
    let pixOnline = 0;
    let pixBalcao = 0;
    const productCounts = {};

    let totalRevenue = 0;
    for (const o of confirmed) {
      const val = Number(o.total) || 0;
      totalRevenue += val;
      byPayment[o.payment_method] = (byPayment[o.payment_method] || 0) + val;
      countsByPayment[o.payment_method] = (countsByPayment[o.payment_method] || 0) + 1;
      if (o.payment_method === 'pix') {
        if (o.origin === 'online') pixOnline += val;
        else pixBalcao += val;
      }
      for (const it of o.items || []) {
        const label = it.flavor ? `${it.name} (${it.flavor})` : it.name;
        if (!productCounts[label]) productCounts[label] = { name: label, qty: 0, revenue: 0 };
        productCounts[label].qty += Number(it.qty) || 0;
        productCounts[label].revenue += Number(it.line_total ?? it.unit_price * it.qty) || 0;
      }
    }

    const topProducts = Object.values(productCounts).sort((a, b) => b.qty - a.qty);

    const movements = cashSession?.movements || [];
    let extraInCash = 0;
    let extraInAll = 0;
    let extraOutCash = 0;
    let extraOutAll = 0;
    for (const m of movements) {
      const val = Number(m.amount) || 0;
      if (m.type === 'entrada') {
        extraInAll += val;
        if (m.paymentMethod === 'dinheiro') extraInCash += val;
      } else {
        extraOutAll += val;
        if (m.paymentMethod === 'dinheiro') extraOutCash += val;
      }
    }

    const expectedDrawer = openingCash + byPayment.dinheiro + extraInCash - extraOutCash;
    const grandTotalWithMovements = openingCash + totalRevenue + extraInAll - extraOutAll;
    const drawerDiff = countedCash !== null && Number.isFinite(countedCash)
      ? countedCash - expectedDrawer
      : null;

    return {
      confirmedCount: confirmed.length,
      onlineCount: online.length,
      balcaoCount: balcao.length,
      cancelledCount: cancelled.length,
      expiredCount: expired.length,
      byPayment,
      countsByPayment,
      pixOnline,
      pixBalcao,
      totalRevenue,
      avgTicket: confirmed.length > 0 ? totalRevenue / confirmed.length : 0,
      topProducts,
      confirmedOrders: [...confirmed].sort((a, b) => a.order_number - b.order_number),
      openingCash,
      openedAt: cashSession?.openedAt || null,
      openingNote: cashSession?.openingNote || '',
      movements,
      extraInCash,
      extraInAll,
      extraOutCash,
      extraOutAll,
      expectedDrawer,
      grandTotalWithMovements,
      countedCash: countedCash !== null && Number.isFinite(countedCash) ? countedCash : null,
      drawerDiff,
    };
  }, [orders, openingCash, countedCash, cashSession?.movements, cashSession?.openedAt, cashSession?.openingNote]);

  function handleOpeningCashChange(val) {
    setOpeningCashInput(val);
    const num = Math.max(0, Number(String(val).replace(',', '.')) || 0);
    const updated = saveTodayCashSession({ openingCash: num });
    onCashSessionChange?.(updated);
  }

  const confirmedOrdersList = useMemo(() => {
    return orders
      .filter((o) => ['preparing', 'ready', 'delivered'].includes(o.status))
      .filter((o) => paymentFilter === 'all' || o.payment_method === paymentFilter)
      .sort((a, b) => b.order_number - a.order_number);
  }, [orders, paymentFilter]);

  async function handleFixPayment(order, newMethod) {
    if (order.payment_method === newMethod || updatingOrderId) return;
    setUpdatingOrderId(order.id);
    try {
      await updateOrderPaymentMethod(order.id, newMethod);
      await onRefresh();
    } catch (err) {
      alert(err.message || 'Erro ao alterar forma de pagamento.');
    } finally {
      setUpdatingOrderId(null);
    }
  }

  function copyWhatsAppReport(reportData = stats) {
    const { dateStr } = getBahiaParts();
    const lines = [
      `🏡 *FECHAMENTO DE CAIXA — ${settings?.store_name || 'CASINHA DE VÓ'}*`,
      `📅 Data: ${dateStr.split('-').reverse().join('/')}`,
      `━━━━━━━━━━━━━━━`,
      `✅ Pedidos confirmados: *${reportData.confirmedCount}* (📱 ${reportData.onlineCount} online | 🏪 ${reportData.balcaoCount} balcão)`,
      `━━━━━━━━━━━━━━━`,
      `*RESUMO POR PAGAMENTO*`,
      `💵 Dinheiro (${reportData.countsByPayment.dinheiro}x): *${formatBRL(reportData.byPayment.dinheiro)}*`,
      `💠 Pix (${reportData.countsByPayment.pix}x): *${formatBRL(reportData.byPayment.pix)}* (Online: ${formatBRL(reportData.pixOnline)} | Balcão: ${formatBRL(reportData.pixBalcao)})`,
      `💳 Débito (${reportData.countsByPayment.debito}x): *${formatBRL(reportData.byPayment.debito)}*`,
      `💳 Crédito (${reportData.countsByPayment.credito}x): *${formatBRL(reportData.byPayment.credito)}*`,
      `━━━━━━━━━━━━━━━`,
      `💰 *TOTAL VENDIDO: ${formatBRL(reportData.totalRevenue)}*`,
      `🧾 Ticket médio: ${formatBRL(reportData.avgTicket)}`,
      `━━━━━━━━━━━━━━━`,
      `🗄️ *GAVETA (DINHEIRO)*`,
      `Fundo inicial: ${formatBRL(reportData.openingCash)}`,
      reportData.extraInAll > 0 ? `(+) Acréscimos / Entradas: ${formatBRL(reportData.extraInAll)}` : null,
      reportData.extraOutAll > 0 ? `(-) Sangrias / Saídas: ${formatBRL(reportData.extraOutAll)}` : null,
      `Esperado na gaveta: *${formatBRL(reportData.expectedDrawer)}*`,
      reportData.countedCash !== null && reportData.countedCash !== undefined
        ? `Contado na gaveta: ${formatBRL(reportData.countedCash)} (Diferença: ${reportData.drawerDiff > 0 ? '+' : ''}${formatBRL(reportData.drawerDiff)})`
        : null,
      ``,
      `*ITENS VENDIDOS:*`,
      ...(reportData.topProducts || []).map((p) => `• ${p.qty}x ${p.name} (${formatBRL(p.revenue)})`),
    ].filter((l) => l !== null);

    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2500);
  }

  function exportCsv() {
    const header = ['Pedido', 'Horario', 'Origem', 'Cliente', 'Status', 'Pagamento', 'Total', 'Itens'];
    const rows = orders.map((o) => [
      `#${String(o.order_number).padStart(3, '0')}`,
      new Date(o.created_at).toLocaleString('pt-BR', { timeZone: 'America/Bahia' }),
      o.origin,
      `"${(o.customer_name || '').replace(/"/g, '""')}"`,
      o.status,
      o.payment_method,
      Number(o.total).toFixed(2).replace('.', ','),
      `"${(o.items || []).map((i) => `${i.qty}x ${i.name}`).join('; ')}"`,
    ]);
    const csv = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fechamento-casinha-de-vo-${getBahiaParts().dateStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateStoreSettings({
        store_name: form.store_name,
        whatsapp: form.whatsapp.replace(/\D/g, ''),
        pix_key: form.pix_key.trim(),
        pix_key_display: form.pix_key_display.trim(),
        pix_merchant_name: form.pix_merchant_name.trim(),
        pix_merchant_city: form.pix_merchant_city.trim(),
        pix_bank_name: form.pix_bank_name.trim(),
        promo_enabled: Boolean(form.promo_enabled),
        promo_cutoff_time: form.promo_cutoff_time || '20:00',
        reservation_minutes: Math.max(1, Number(form.reservation_minutes) || 6),
        pause_message: form.pause_message,
        printer_width: form.printer_width,
        print_prices: Boolean(form.print_prices),
        print_copies: Number(form.print_copies) || 1,
        caixa_pin: form.caixa_pin || '7788',
      });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
      onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleResetCounter() {
    if (!window.confirm('Deseja reiniciar o contador para o próximo pedido sair como #001?')) return;
    await resetDailyCounter();
    onRefresh();
  }

  const allTodayConfirmed = useMemo(() => {
    const list = (allTodayOrders || []).filter((o) =>
      ['preparing', 'ready', 'delivered'].includes(o.status)
    );
    return {
      count: list.length,
      total: list.reduce((s, o) => s + (Number(o.total) || 0), 0),
    };
  }, [allTodayOrders]);

  return (
    <div className="space-y-5">
      {/* FECHAMENTO DE CAIXA */}
      {!cashSession?.isOpen ? (
        <section className="glass-card rounded-2xl p-6 space-y-5">
          <div className="text-center py-6 space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-600 flex items-center justify-center mx-auto">
              <Wallet className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-900">Caixa Fechado</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Clique abaixo para informar o saldo inicial e abrir o caixa. A loja online só pode receber novos pedidos com o caixa aberto.
              </p>
            </div>

            {allTodayConfirmed.count > 0 && (
              <div className="max-w-lg mx-auto rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 font-semibold">
                Existem <strong>{allTodayConfirmed.count} vendas confirmadas hoje</strong> (
                <strong className="font-mono">{formatBRL(allTodayConfirmed.total)}</strong>) registradas antes da abertura. Ao clicar em <strong>Abrir Novo Caixa</strong>, elas entram automaticamente neste fechamento mantendo todos os pedidos ativos intactos.
              </div>
            )}

            <button
              type="button"
              onClick={onOpenCashModal}
              className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm cursor-pointer transition"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Abrir Novo Caixa</span>
            </button>
          </div>

          {closedRegisters.length > 0 && (
            <div className="pt-4 border-t border-slate-200/80 space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <History className="w-4 h-4 text-slate-400" />
                <span>Caixas Fechados Recentemente (reimpressão e relatório)</span>
              </h4>
              <div className="space-y-2">
                {closedRegisters.slice(0, 5).map((reg) => (
                  <div
                    key={reg.id}
                    className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 tabular-nums">
                        Fechado em{' '}
                        {new Date(reg.closedAt).toLocaleString('pt-BR', {
                          timeZone: 'America/Bahia',
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        • <span className="font-mono font-bold text-[#9B2B1B]">{formatBRL(reg.totalRevenue)}</span>
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {reg.confirmedCount} pedidos • Dinheiro {formatBRL(reg.byPayment?.dinheiro)} • Pix{' '}
                        {formatBRL(reg.byPayment?.pix)} • Déb {formatBRL(reg.byPayment?.debito)} • Créd{' '}
                        {formatBRL(reg.byPayment?.credito)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onPrintClosing?.({ ...reg, detailed: false })}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Imprimir Resumo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintClosing?.({ ...reg, detailed: true })}
                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Detalhado</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyWhatsAppReport(reg)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      ) : (
      <section className="glass-card rounded-2xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-700">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Fechamento de Caixa</h3>
              <p className="text-xs text-slate-500">
                Totais confirmados em Dinheiro, Pix, Débito e Crédito + conferência de gaveta
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {allTodayConfirmed.count > stats.confirmedCount && onIncludeAllTodaySales && (
              <button
                type="button"
                onClick={onIncludeAllTodaySales}
                className="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  Incluir todas as vendas de hoje ({allTodayConfirmed.count} •{' '}
                  {formatBRL(allTodayConfirmed.total)})
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onPrintClosing?.({ ...stats, detailed: false })}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Resumo</span>
            </button>
            <button
              type="button"
              onClick={() => onPrintClosing?.({ ...stats, detailed: true })}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Detalhado</span>
            </button>
            <button
              type="button"
              onClick={() => copyWhatsAppReport(stats)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
            >
              {copiedReport ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copiedReport ? 'Copiado!' : 'Copiar p/ WhatsApp'}</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-4 h-4" />
              <span>Excel (CSV)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    'Encerrar e fechar o caixa agora? O resumo ficará salvo no histórico de fechamentos e o painel será zerado para o próximo expediente.'
                  )
                ) {
                  onCloseRegister?.(stats);
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Fechar Caixa</span>
            </button>
          </div>
        </div>

        {/* 4 Formas de Pagamento separadas + Total */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-2xl bg-amber-50/75 border border-amber-200/80 p-4">
            <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
              <Banknote className="w-3.5 h-3.5" />
              <span>Dinheiro</span>
            </p>
            <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {formatBRL(stats.byPayment.dinheiro)}
            </p>
            <p className="text-[11px] text-amber-800/80 mt-0.5 tabular-nums">
              {stats.countsByPayment.dinheiro} venda(s)
            </p>
          </div>

          <div className="rounded-2xl bg-emerald-50/75 border border-emerald-200/80 p-4">
            <p className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5" />
              <span>Pix</span>
            </p>
            <p className="font-mono text-2xl font-bold text-emerald-800 mt-1 tabular-nums">
              {formatBRL(stats.byPayment.pix)}
            </p>
            <p className="text-[11px] text-emerald-800/80 mt-0.5 tabular-nums">
              Online: {formatBRL(stats.pixOnline)} • Balcão: {formatBRL(stats.pixBalcao)}
            </p>
          </div>

          <div className="rounded-2xl bg-sky-50/75 border border-sky-200/80 p-4">
            <p className="text-[11px] font-semibold text-sky-800 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              <span>Débito</span>
            </p>
            <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {formatBRL(stats.byPayment.debito)}
            </p>
            <p className="text-[11px] text-sky-800/80 mt-0.5 tabular-nums">
              {stats.countsByPayment.debito} venda(s)
            </p>
          </div>

          <div className="rounded-2xl bg-indigo-50/75 border border-indigo-200/80 p-4">
            <p className="text-[11px] font-semibold text-indigo-800 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              <span>Crédito</span>
            </p>
            <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {formatBRL(stats.byPayment.credito)}
            </p>
            <p className="text-[11px] text-indigo-800/80 mt-0.5 tabular-nums">
              {stats.countsByPayment.credito} venda(s)
            </p>
          </div>

          <div className="col-span-2 lg:col-span-1 rounded-2xl glass-dark-card text-white p-4">
            <p className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
              <CircleDollarSign className="w-3.5 h-3.5" />
              <span>Total Geral</span>
            </p>
            <p className="font-mono text-2xl font-bold mt-1 tabular-nums">
              {formatBRL(stats.totalRevenue)}
            </p>
            <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
              {stats.confirmedCount} pedidos • Médio {formatBRL(stats.avgTicket)}
            </p>
          </div>
        </div>

        {/* Conferência da Gaveta em Dinheiro */}
        <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Wallet className="w-4 h-4 text-slate-600" />
            <span>Conferência de Gaveta (Dinheiro)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Fundo de caixa / Troco inicial (R$)
              </label>
              <input
                type="number"
                step="0.50"
                min="0"
                value={openingCashInput}
                onChange={(e) => handleOpeningCashChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono font-bold text-slate-900"
              />
            </div>

            <div className="rounded-xl bg-white border border-slate-200 px-3 py-2">
              <p className="text-[11px] font-semibold text-slate-500">
                Esperado na gaveta
                {(stats.extraInCash > 0 || stats.extraOutCash > 0) && (
                  <span className="ml-1 text-[10px] text-emerald-700 font-mono">
                    (+{formatBRL(stats.extraInCash)} / -{formatBRL(stats.extraOutCash)})
                  </span>
                )}
              </p>
              <p className="text-base font-bold text-slate-900 font-mono tabular-nums">
                {formatBRL(stats.expectedDrawer)}
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Valor contado na gaveta (R$)
              </label>
              <input
                type="number"
                step="0.50"
                min="0"
                value={countedCashInput}
                onChange={(e) => setCountedCashInput(e.target.value)}
                placeholder="Opcional p/ conferir"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono font-bold text-slate-900"
              />
            </div>

            <div
              className={`rounded-xl px-3 py-2 border font-bold text-sm ${
                stats.drawerDiff === null
                  ? 'bg-white border-slate-200 text-slate-400'
                  : Math.abs(stats.drawerDiff) < 0.01
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : stats.drawerDiff > 0
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <p className="text-[10px] uppercase tracking-wide opacity-80">Status da Gaveta</p>
              <p className="font-mono flex items-center gap-1">
                {stats.drawerDiff === null ? (
                  'Informe a contagem'
                ) : Math.abs(stats.drawerDiff) < 0.01 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Bateu certinho!</span>
                  </>
                ) : stats.drawerDiff > 0 ? (
                  `Sobra: +${formatBRL(stats.drawerDiff)}`
                ) : (
                  `Falta: ${formatBRL(stats.drawerDiff)}`
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Conferência e correção de pagamentos */}
        <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <ArrowLeftRight className="w-4 h-4 text-slate-600" />
                <span>Lançamentos de Hoje — Corrigir Pagamento</span>
              </h4>
              <p className="text-xs text-slate-500">
                Lançou algum pedido na forma errada? Clique na opção correta abaixo — os totais
                recalculam na hora.
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {[
                { id: 'all', label: `Todos (${stats.confirmedCount})` },
                { id: 'dinheiro', label: `Dinheiro (${stats.countsByPayment.dinheiro})` },
                { id: 'pix', label: `Pix (${stats.countsByPayment.pix})` },
                { id: 'debito', label: `Débito (${stats.countsByPayment.debito})` },
                { id: 'credito', label: `Crédito (${stats.countsByPayment.credito})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPaymentFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    paymentFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {confirmedOrdersList.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Nenhuma venda confirmada neste filtro hoje.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto bg-white rounded-xl border border-slate-200">
              {confirmedOrdersList.map((o) => {
                const isUpdating = updatingOrderId === o.id;
                return (
                  <div
                    key={o.id}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-[190px]">
                      <span className="font-mono font-bold text-sm text-[#9B2B1B]">
                        {formatOrderNumber(o.order_number)}
                      </span>
                      <div>
                        <p className="font-semibold text-slate-900 leading-tight">
                          {o.customer_name}
                        </p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1">
                          {o.origin === 'balcao' ? (
                            <><Store className="w-3 h-3" /> Balcão</>
                          ) : (
                            <><Smartphone className="w-3 h-3" /> Online</>
                          )}{' '}
                          • {formatTimeBR(o.created_at)} •{' '}
                          <strong className="font-mono text-slate-900">{formatBRL(o.total)}</strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 flex-wrap">
                      {PAYMENT_PILLS.map((pill) => {
                        const selected = o.payment_method === pill.id;
                        return (
                          <button
                            key={pill.id}
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleFixPayment(o, pill.id)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
                              selected
                                ? pill.active
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {pill.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Ranking de produtos */}
        {stats.topProducts.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Itens vendidos hoje ({stats.onlineCount} online • {stats.balcaoCount} balcão • {stats.cancelledCount} cancelados)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {stats.topProducts.map((p) => (
                <div
                  key={p.name}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
                >
                  <span className="font-semibold text-slate-800 truncate pr-2">
                    {p.qty}x {p.name}
                  </span>
                  <span className="font-mono font-bold text-slate-900 shrink-0">
                    {formatBRL(p.revenue)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      )}

      {/* Preferências deste Computador */}
      <section className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-slate-900/5 border border-slate-200/80 flex items-center justify-center text-slate-700">
            <Mic className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Anúncio por Voz em Fila & WhatsApp (deste computador)
            </h3>
            <p className="text-xs text-slate-500">
              100% gratuito usando a voz do navegador — fala um pedido de cada vez em ordem, sem atropelar.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-4 space-y-2.5">
            <label className="block text-xs font-bold text-slate-800">
              Quando falar o pedido em voz alta no caixa?
            </label>
            <select
              value={caixaPrefs?.voiceMode || 'off'}
              onChange={(e) => onCaixaPrefsChange?.({ voiceMode: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800"
            >
              <option value="off">Desligado (somente bipes)</option>
              <option value="ready_only">Somente quando ficar PRONTO p/ retirada</option>
              <option value="pix_only">Somente quando chegar Pix p/ conferir</option>
              <option value="all">Todos (Conferir Pix + Prontos p/ retirada)</option>
            </select>

            {availableVoices.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Voz instalada (no Microsoft Edge libera Francisca / Antonio Neural):
                </label>
                <select
                  value={caixaPrefs?.voiceName || ''}
                  onChange={(e) => {
                    setPreferredVoiceName(e.target.value);
                    onCaixaPrefsChange?.({ voiceName: e.target.value });
                  }}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800"
                >
                  <option value="">Automática (prioriza voz Neural / Natural)</option>
                  {availableVoices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setPreferredVoiceName(caixaPrefs?.voiceName || '');
                enqueueVoiceAnnouncement('Pedido 10, Maria Eduarda, pronto para retirada.');
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Testar exemplo de voz</span>
            </button>
          </div>

          <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-4 space-y-2.5">
            <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              <span>Como abrir o WhatsApp ao avisar cliente?</span>
            </label>
            <select
              value={caixaPrefs?.whatsappMode || 'app'}
              onChange={(e) => onCaixaPrefsChange?.({ whatsappMode: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800"
            >
              <option value="app">
                App WhatsApp do Windows (RECOMENDADO — não abre abas extras)
              </option>
              <option value="web">
                WhatsApp Web no navegador (reutiliza sempre 1 única aba)
              </option>
            </select>
            <p className="text-[11px] text-slate-500">
              Evita o acúmulo de abas abertas ao avisar os clientes.
            </p>
          </div>

          {/* Impressão opcional ao Conferir Pix */}
          <div className="md:col-span-2 rounded-2xl bg-slate-50/90 border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 shrink-0 mt-0.5">
                <Printer className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Impressão automática ao clicar em Confirmar (Conferir Pix)
                </p>
                <p className="text-[11px] text-slate-500">
                  Quando desativado, clicar em Confirmar libera o pedido para a cozinha sem disparar impressão automática (você ainda pode imprimir manualmente quando quiser).
                </p>
              </div>
            </div>
            <div className="inline-flex items-center bg-slate-200/70 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => onCaixaPrefsChange?.({ autoPrintOnPixConfirm: true })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  caixaPrefs?.autoPrintOnPixConfirm !== false
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Imprimir automático
              </button>
              <button
                type="button"
                onClick={() => onCaixaPrefsChange?.({ autoPrintOnPixConfirm: false })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  caixaPrefs?.autoPrintOnPixConfirm === false
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Não imprimir (só confirmar)
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Configurações Gerais e Impressora */}
      <form
        onSubmit={handleSaveSettings}
        className="glass-card rounded-2xl p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-900/5 border border-slate-200/80 flex items-center justify-center text-slate-700">
              <Settings className="w-4 h-4" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              Configurações da Loja, Pix e Impressora Térmica
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTestPrint}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Testar Impressão</span>
            </button>
            <button
              type="button"
              onClick={handleResetCounter}
              className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold border border-red-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Zerar nº (#001)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nome do restaurante</label>
            <input
              type="text"
              value={form.store_name || ''}
              onChange={(e) => setForm({ ...form, store_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp dos pedidos (com 55+DDD)</label>
            <input
              type="text"
              value={form.whatsapp || ''}
              onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">PIN de acesso ao /caixa</label>
            <input
              type="password"
              value={form.caixa_pin || ''}
              onChange={(e) => setForm({ ...form, caixa_pin: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Chave Pix (para QR Code EMV)</label>
            <input
              type="text"
              value={form.pix_key || ''}
              onChange={(e) => setForm({ ...form, pix_key: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Chave Pix exibida (com máscara)</label>
            <input
              type="text"
              value={form.pix_key_display || ''}
              onChange={(e) => setForm({ ...form, pix_key_display: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Banco / Instituição</label>
            <input
              type="text"
              value={form.pix_bank_name || ''}
              onChange={(e) => setForm({ ...form, pix_bank_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Preço especial até (horário Bahia)</label>
            <input
              type="time"
              value={form.promo_cutoff_time || '20:00'}
              onChange={(e) => setForm({ ...form, promo_cutoff_time: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tempo de reserva do Pix (minutos)</label>
            <input
              type="number"
              min={1}
              max={60}
              value={form.reservation_minutes || 6}
              onChange={(e) => setForm({ ...form, reservation_minutes: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
            />
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input
              id="promo_enabled_chk"
              type="checkbox"
              checked={Boolean(form.promo_enabled)}
              onChange={(e) => setForm({ ...form, promo_enabled: e.target.checked })}
              className="w-4 h-4 accent-slate-900"
            />
            <label htmlFor="promo_enabled_chk" className="text-xs font-semibold text-slate-700">
              Ativar tabela de preço promocional até o horário
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Largura da bobina térmica</label>
            <select
              value={form.printer_width || '80mm'}
              onChange={(e) => setForm({ ...form, printer_width: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="80mm">80 mm (Bobina padrão)</option>
              <option value="58mm">58 mm (Bobina estreita)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Quantidade de vias por comanda</label>
            <select
              value={form.print_copies || 1}
              onChange={(e) => setForm({ ...form, print_copies: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value={1}>1 via</option>
              <option value={2}>2 vias (ex: Cozinha + Balcão)</option>
            </select>
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input
              id="print_prices_chk"
              type="checkbox"
              checked={form.print_prices !== false}
              onChange={(e) => setForm({ ...form, print_prices: e.target.checked })}
              className="w-4 h-4 accent-slate-900"
            />
            <label htmlFor="print_prices_chk" className="text-xs font-semibold text-slate-700">
              Imprimir valores na comanda da cozinha
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Mensagem exibida quando pausar pedidos</label>
          <input
            type="text"
            value={form.pause_message || ''}
            onChange={(e) => setForm({ ...form, pause_message: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Impressão direta sem janela: abra o navegador com{' '}
              <code className="bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded font-mono text-slate-800">
                --kiosk-printing
              </code>
            </span>
          </p>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            {savedToast ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Salvando...' : savedToast ? 'Salvo!' : 'Salvar Configurações'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
