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
  Trash2,
  X,
  Search,
  Ban,
  Calendar,
  HelpCircle,
  ChevronLeft,
} from 'lucide-react';
import {
  cancelOrderAtomic,
  fetchOrdersByDateRange,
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
import {
  formatBRL,
  formatDateTimeBR,
  formatOrderNumber,
  formatTimeBR,
  getBahiaParts,
} from '../lib/format';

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
  onReprintOrder,
}) {
  const [form, setForm] = useState(() => ({ ...settings }));
  const [openingCashInput, setOpeningCashInput] = useState(() =>
    String(cashSession?.openingCash ?? 0)
  );
  const [countedCashInput, setCountedCashInput] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [reportPeriod, setReportPeriod] = useState('today'); // today | yesterday | 7d | month
  const [reportOrders, setReportOrders] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportSearch, setReportSearch] = useState('');
  const [inspectOrder, setInspectOrder] = useState(null);
  const [historySearch, setHistorySearch] = useState('');
  const [inspectRegister, setInspectRegister] = useState(null);
  const [closeStep, setCloseStep] = useState(null); // null | 'open_orders_warn' | 'confirm_values'
  const [closingBusy, setClosingBusy] = useState(false);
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
      registerId: cashSession?.registerId || null,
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
  }, [orders, openingCash, countedCash, cashSession?.registerId, cashSession?.movements, cashSession?.openedAt, cashSession?.openingNote]);

  const openOrdersCount = useMemo(() => {
    return (allTodayOrders || []).filter((o) =>
      ['awaiting_pix', 'pix_reported', 'preparing', 'ready'].includes(o.status)
    ).length;
  }, [allTodayOrders]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return closedRegisters;
    return closedRegisters.filter((reg) => {
      const idStr = reg.registerId ? `#${reg.registerId}` : '';
      const dateStr = reg.closedAt ? formatDateTimeBR(reg.closedAt).toLowerCase() : '';
      const noteStr = (reg.openingNote || '').toLowerCase();
      return idStr.includes(q) || dateStr.includes(q) || noteStr.includes(q);
    });
  }, [closedRegisters, historySearch]);

  function handleStartCloseFlow() {
    if (openOrdersCount > 0) {
      setCloseStep('open_orders_warn');
    } else {
      setCloseStep('confirm_values');
    }
  }

  async function handleFinalizeClose(andPrint = false) {
    if (closingBusy) return;
    setClosingBusy(true);
    try {
      const closedAt = new Date().toISOString();
      const snapshot = {
        ...stats,
        closedAt,
        grandTotalFinal: stats.grandTotalWithMovements,
      };
      await onCloseRegister?.(snapshot);
      setCloseStep(null);
      if (andPrint) {
        onPrintClosing?.({ ...snapshot, detailed: false });
      }
    } finally {
      setClosingBusy(false);
    }
  }

  function handleOpeningCashChange(val) {
    setOpeningCashInput(val);
    const num = Math.max(0, Number(String(val).replace(',', '.')) || 0);
    const updated = saveTodayCashSession({ openingCash: num });
    onCashSessionChange?.(updated);
  }

  async function loadReportPeriod(periodId) {
    setReportPeriod(periodId);
    if (periodId === 'today') {
      setReportOrders(null);
      return;
    }
    setReportLoading(true);
    try {
      const { dateStr } = getBahiaParts();
      const [y, m, d] = dateStr.split('-').map(Number);
      const base = new Date(Date.UTC(y, m - 1, d));
      const fmt = (dt) => dt.toISOString().slice(0, 10);
      let start = dateStr;
      let end = dateStr;
      if (periodId === 'yesterday') {
        const yest = new Date(base.getTime() - 86400000);
        start = fmt(yest);
        end = fmt(yest);
      } else if (periodId === '7d') {
        const past = new Date(base.getTime() - 6 * 86400000);
        start = fmt(past);
        end = dateStr;
      } else if (periodId === 'month') {
        start = `${String(y)}-${String(m).padStart(2, '0')}-01`;
        end = dateStr;
      }
      const list = await fetchOrdersByDateRange(start, end);
      setReportOrders(list);
    } catch (err) {
      console.error('Erro ao buscar relatório por período:', err);
    } finally {
      setReportLoading(false);
    }
  }

  const confirmedOrdersList = useMemo(() => {
    const source = reportPeriod === 'today' ? orders : reportOrders || [];
    const q = reportSearch.trim().toLowerCase();
    return source
      .filter((o) => ['preparing', 'ready', 'delivered'].includes(o.status))
      .filter((o) => paymentFilter === 'all' || o.payment_method === paymentFilter)
      .filter((o) => {
        if (!q) return true;
        return (
          (o.customer_name || '').toLowerCase().includes(q) ||
          String(o.order_number).includes(q.replace('#', '')) ||
          formatOrderNumber(o.order_number).includes(q)
        );
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [orders, reportOrders, reportPeriod, paymentFilter, reportSearch]);

  const PAYMENT_LABELS = {
    dinheiro: 'Dinheiro',
    pix: 'Pix',
    debito: 'Débito',
    credito: 'Crédito',
  };

  async function handleFixPayment(order, newMethod) {
    if (order.payment_method === newMethod || updatingOrderId) return;
    const oldLabel = PAYMENT_LABELS[order.payment_method] || order.payment_method;
    const newLabel = PAYMENT_LABELS[newMethod] || newMethod;
    if (
      !window.confirm(
        `Deseja realmente alterar a forma de pagamento do pedido ${formatOrderNumber(
          order.order_number
        )} (${formatBRL(order.total)}) de ${oldLabel.toUpperCase()} para ${newLabel.toUpperCase()}?`
      )
    ) {
      return;
    }
    setUpdatingOrderId(order.id);
    try {
      const updated = await updateOrderPaymentMethod(order.id, newMethod);
      if (inspectOrder?.id === order.id && updated) {
        setInspectOrder(updated);
      }
      if (reportPeriod !== 'today') {
        await loadReportPeriod(reportPeriod);
      }
      await onRefresh();
    } catch (err) {
      alert(err.message || 'Erro ao alterar forma de pagamento.');
    } finally {
      setUpdatingOrderId(null);
    }
  }

  async function handleCancelReportOrder(order, restock) {
    if (!order || updatingOrderId) return;
    const msg = restock
      ? `Deseja realmente CANCELAR o pedido ${formatOrderNumber(order.order_number)} (${formatBRL(
          order.total
        )}) e DEVOLVER os itens ao estoque?`
      : `Deseja realmente CANCELAR o pedido ${formatOrderNumber(order.order_number)} (${formatBRL(
          order.total
        )}) SEM devolver ao estoque?`;
    if (!window.confirm(msg)) return;
    setUpdatingOrderId(order.id);
    try {
      await cancelOrderAtomic(order.id, restock, 'Cancelado via Relatório de Recebimentos');
      setInspectOrder(null);
      if (reportPeriod !== 'today') {
        await loadReportPeriod(reportPeriod);
      }
      await onRefresh();
    } catch (err) {
      alert(err.message || 'Erro ao cancelar pedido.');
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
    if (
      !window.confirm(
        'Deseja realmente salvar as alterações nas configurações da loja, Pix, PIN e impressora?'
      )
    ) {
      return;
    }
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
              onClick={onOpenCashModal}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Wallet className="w-4 h-4" />
              <span>Movimentação / Acréscimos</span>
            </button>
            <button
              type="button"
              onClick={handleStartCloseFlow}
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

        {/* RELATÓRIO DE RECEBIMENTOS — ALTERAÇÃO RESTRITA VIA ÍCONE (i) */}
        <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <ArrowLeftRight className="w-4 h-4 text-slate-600" />
                <span>Relatório de Recebimentos — Alteração e Cancelamento Restritos</span>
              </h4>
              <p className="text-xs text-slate-500">
                Para alterar forma de pagamento (Débito/Crédito/Pix/Dinheiro) ou cancelar um lançamento errado, clique no ícone <strong>(i)</strong> da linha desejada.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'today', label: 'Hoje (Caixa)' },
                { id: 'yesterday', label: 'Ontem' },
                { id: '7d', label: '7 dias' },
                { id: 'month', label: 'Mês Atual' },
              ].map((per) => (
                <button
                  key={per.id}
                  type="button"
                  onClick={() => loadReportPeriod(per.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition ${
                    reportPeriod === per.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  <span>{per.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                placeholder="Pesquisar por cliente ou nº do pedido..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'dinheiro', label: 'Dinheiro' },
                { id: 'pix', label: 'Pix' },
                { id: 'debito', label: 'Débito' },
                { id: 'credito', label: 'Crédito' },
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

          {reportLoading ? (
            <p className="text-xs text-slate-400 py-6 text-center">Carregando recebimentos...</p>
          ) : confirmedOrdersList.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Nenhuma venda confirmada neste filtro/período.
            </p>
          ) : (
            <div className="overflow-x-auto bg-white rounded-xl border border-slate-200 max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                  <tr>
                    <th className="py-2 px-3">Origem</th>
                    <th className="py-2 px-3">Cliente</th>
                    <th className="py-2 px-3">Cód. Pedido</th>
                    <th className="py-2 px-3">Recebido Em</th>
                    <th className="py-2 px-3">Forma Pagto</th>
                    <th className="py-2 px-3 text-right">Total Recebido</th>
                    <th className="py-2 px-3 text-center">Abrir</th>
                    <th className="py-2 px-3 text-center">Cancelar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {confirmedOrdersList.map((o) => (
                    <tr key={o.id} className="hover:bg-sky-50/50 transition">
                      <td className="py-2 px-3 whitespace-nowrap text-slate-600 font-medium">
                        <span className="inline-flex items-center gap-1">
                          {o.origin === 'balcao' ? (
                            <><Store className="w-3.5 h-3.5 text-slate-400" /> Balcão</>
                          ) : (
                            <><Smartphone className="w-3.5 h-3.5 text-slate-400" /> Online</>
                          )}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-semibold text-slate-900 max-w-[180px] truncate">
                        {o.customer_name || 'Não informado'}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-[#9B2B1B] whitespace-nowrap">
                        {formatOrderNumber(o.order_number)}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {reportPeriod === 'today'
                          ? formatTimeBR(o.created_at)
                          : formatDateTimeBR(o.created_at)}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[11px]">
                          {PAYMENT_LABELS[o.payment_method] || o.payment_method}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatBRL(o.total)}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => setInspectOrder(o)}
                          className="p-1.5 rounded-full bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 cursor-pointer"
                          title="Abrir pedido para alterar pagamento ou cancelar"
                        >
                          <Info className="w-4 h-4" />
                        </button>
                      </td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          disabled={updatingOrderId === o.id}
                          onClick={() => handleCancelReportOrder(o, true)}
                          className="p-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer disabled:opacity-40"
                          title="Cancelar pedido e devolver itens ao estoque"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="sticky bottom-0 bg-slate-100 border-t border-slate-200 font-bold text-xs text-slate-900">
                  <tr>
                    <td colSpan={5} className="py-2 px-3">
                      {confirmedOrdersList.length} recebimento(s) no filtro
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatBRL(
                        confirmedOrdersList.reduce((s, o) => s + (Number(o.total) || 0), 0)
                      )}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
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

      {/* HISTÓRICO DEDICADO DE CAIXAS FECHADOS (SEMPRE VISÍVEL — 2ª VIA DE IMPRESSÃO) */}
      <section className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Histórico de Caixas (2ª Via de Impressão)
              </h3>
              <p className="text-xs text-slate-500">
                Todos os caixas fechados ficam arquivados aqui. Esqueceu de imprimir ao fechar? Clique em <strong>2ª Via Cupom</strong> ou <strong>Detalhado</strong> a qualquer momento.
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Buscar por #Id, data ou obs..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-slate-400"
            />
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 py-8 px-4 text-center text-xs text-slate-500">
            {closedRegisters.length === 0
              ? 'Nenhum caixa fechado registrado ainda. Assim que você encerrar um caixa, ele aparecerá automaticamente aqui com opção de 2ª via.'
              : 'Nenhum caixa encontrado para essa busca.'}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-96 rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 text-slate-600 border-b border-slate-200 text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3 font-bold">Id Caixa</th>
                  <th className="py-2.5 px-3 font-bold">Abertura</th>
                  <th className="py-2.5 px-3 font-bold">Fechamento</th>
                  <th className="py-2.5 px-3 font-bold text-center">Pedidos</th>
                  <th className="py-2.5 px-3 font-bold text-right">Somente Dinheiro</th>
                  <th className="py-2.5 px-3 font-bold text-right">Saldo Final (Tudo)</th>
                  <th className="py-2.5 px-3 font-bold text-right">2ª Via / Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.map((reg) => {
                  const totalFinal =
                    reg.grandTotalFinal ??
                    (Number(reg.openingCash) || 0) +
                      (Number(reg.totalRevenue) || 0) +
                      (Number(reg.extraInAll) || 0) -
                      (Number(reg.extraOutAll) || 0);
                  return (
                    <tr key={reg.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {reg.registerId ? `#${reg.registerId}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {reg.openedAt ? formatDateTimeBR(reg.openedAt) : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                        {reg.closedAt ? formatDateTimeBR(reg.closedAt) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                        {reg.confirmedCount ?? 0}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-sky-700 tabular-nums whitespace-nowrap">
                        {formatBRL(reg.expectedDrawer ?? reg.cashDrawerFinal ?? 0)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatBRL(totalFinal)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setInspectRegister(reg)}
                            className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 cursor-pointer"
                            title="Ver detalhes completos deste caixa"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onPrintClosing?.({ ...reg, detailed: false, isReprint: true })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="Imprimir 2ª via resumida em cupom 80mm"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>2ª Via Cupom</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onPrintClosing?.({ ...reg, detailed: true, isReprint: true })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="Imprimir 2ª via detalhada (com pedidos e itens)"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Detalhado</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => copyWhatsAppReport(reg)}
                            className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                            title="Copiar resumo deste caixa para WhatsApp"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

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

      {/* Modal Restrito de Auditoria / Alteração / Cancelamento do Recebimento (ícone i) */}
      {inspectOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-3 overflow-hidden overscroll-none">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto overscroll-contain shadow-2xl border border-slate-200 animate-fade-up">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-mono text-2xl font-bold text-amber-400">
                  {formatOrderNumber(inspectOrder.order_number)}
                </span>
                <div>
                  <h3 className="font-bold text-sm">{inspectOrder.customer_name}</h3>
                  <p className="text-[11px] text-slate-400">
                    {inspectOrder.origin === 'balcao' ? 'Venda Balcão' : 'Pedido Online'} •{' '}
                    {formatDateTimeBR(inspectOrder.created_at)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Itens do pedido */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="divide-y divide-slate-100 p-3 space-y-1.5">
                  {(inspectOrder.items || []).map((it, idx) => (
                    <div key={idx} className="flex justify-between text-xs font-semibold pt-1 first:pt-0 text-slate-800">
                      <span>
                        {it.qty}x {it.name}
                        {it.flavor ? ` (${it.flavor})` : ''}
                      </span>
                      <span className="font-mono">
                        {formatBRL(it.line_total ?? it.unit_price * it.qty)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">Total Recebido</span>
                  <span className="font-mono text-lg font-bold text-slate-900">
                    {formatBRL(inspectOrder.total)}
                  </span>
                </div>
              </div>

              {/* Alteração restrita da forma de pagamento */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <ArrowLeftRight className="w-4 h-4 text-slate-600" />
                  <span>Alterar Forma de Pagamento (exige confirmação)</span>
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {PAYMENT_PILLS.map((pill) => {
                    const selected = inspectOrder.payment_method === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        disabled={updatingOrderId === inspectOrder.id || selected}
                        onClick={() => handleFixPayment(inspectOrder, pill.id)}
                        className={`py-2 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:cursor-default ${
                          selected
                            ? pill.active
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reimprimir e Cancelar */}
              <div className="space-y-2">
                {onReprintOrder && (
                  <button
                    type="button"
                    onClick={() => onReprintOrder(inspectOrder)}
                    className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Reimprimir Comanda</span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={updatingOrderId === inspectOrder.id}
                    onClick={() => handleCancelReportOrder(inspectOrder, true)}
                    className="py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Cancelar + Devolver estoque</span>
                  </button>
                  <button
                    type="button"
                    disabled={updatingOrderId === inspectOrder.id}
                    onClick={() => handleCancelReportOrder(inspectOrder, false)}
                    className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Cancelar (sem devolver)
                  </button>
                </div>
              </div>

              {inspectOrder.events?.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Histórico de Auditoria
                  </p>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {inspectOrder.events.map((ev, i) => (
                      <div key={i} className="text-[11px] text-slate-600 flex items-start gap-2">
                        <span className="font-mono text-slate-400 shrink-0">
                          {formatTimeBR(ev.at)}
                        </span>
                        <span>{ev.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Detalhes de um Caixa Fechado (Histórico — 2ª Via) */}
      {inspectRegister && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-3 overflow-hidden overscroll-none">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto overscroll-contain shadow-2xl border border-slate-200 animate-fade-up">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">
                  Caixa Fechado {inspectRegister.registerId ? `#${inspectRegister.registerId}` : ''}
                </h3>
                <p className="text-[11px] text-slate-400 font-mono">
                  Fechado em {inspectRegister.closedAt ? formatDateTimeBR(inspectRegister.closedAt) : '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectRegister(null)}
                className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">Abertura</p>
                  <p className="font-mono font-bold text-slate-800 mt-0.5">
                    {inspectRegister.openedAt ? formatDateTimeBR(inspectRegister.openedAt) : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase">Saldo Inicial</p>
                  <p className="font-mono font-bold text-slate-800 mt-0.5">
                    {formatBRL(inspectRegister.openingCash || 0)}
                  </p>
                </div>
              </div>

              {inspectRegister.openingNote && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-amber-950">
                  <strong>Observação:</strong> {inspectRegister.openingNote}
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 p-3.5 space-y-1.5">
                <p className="font-bold text-slate-800 pb-1 border-b border-slate-100">
                  Resumo por Forma de Pagamento ({inspectRegister.confirmedCount ?? 0} pedidos)
                </p>
                <div className="flex justify-between">
                  <span>Dinheiro ({inspectRegister.countsByPayment?.dinheiro ?? 0}x)</span>
                  <span className="font-mono font-bold">{formatBRL(inspectRegister.byPayment?.dinheiro)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Pix ({inspectRegister.countsByPayment?.pix ?? 0}x)</span>
                  <span className="font-mono font-bold">{formatBRL(inspectRegister.byPayment?.pix)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Débito ({inspectRegister.countsByPayment?.debito ?? 0}x)</span>
                  <span className="font-mono font-bold">{formatBRL(inspectRegister.byPayment?.debito)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Crédito ({inspectRegister.countsByPayment?.credito ?? 0}x)</span>
                  <span className="font-mono font-bold">{formatBRL(inspectRegister.byPayment?.credito)}</span>
                </div>
                {(inspectRegister.extraInAll > 0 || inspectRegister.extraOutAll > 0) && (
                  <div className="pt-1.5 mt-1.5 border-t border-slate-100 space-y-1">
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>(+) Acréscimos / Entradas</span>
                      <span className="font-mono">{formatBRL(inspectRegister.extraInAll)}</span>
                    </div>
                    <div className="flex justify-between text-rose-600 font-semibold">
                      <span>(-) Sangrias / Saídas</span>
                      <span className="font-mono">{formatBRL(inspectRegister.extraOutAll)}</span>
                    </div>
                  </div>
                )}
                <div className="pt-2 mt-2 border-t border-slate-200 flex justify-between font-bold text-sky-700">
                  <span>Somente Dinheiro (Gaveta):</span>
                  <span className="font-mono">
                    {formatBRL(inspectRegister.expectedDrawer ?? inspectRegister.cashDrawerFinal ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-sm text-emerald-700">
                  <span>Saldo Final (TUDO):</span>
                  <span className="font-mono">
                    {formatBRL(
                      inspectRegister.grandTotalFinal ??
                        (Number(inspectRegister.openingCash) || 0) +
                          (Number(inspectRegister.totalRevenue) || 0) +
                          (Number(inspectRegister.extraInAll) || 0) -
                          (Number(inspectRegister.extraOutAll) || 0)
                    )}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onPrintClosing?.({ ...inspectRegister, detailed: false, isReprint: true })
                  }
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir 2ª Via (Cupom)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onPrintClosing?.({ ...inspectRegister, detailed: true, isReprint: true })
                  }
                  className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>2ª Via Detalhada</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-modal 1: Alerta de Pedidos Abertos ao Fechar Caixa */}
      {closeStep === 'open_orders_warn' && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden animate-fade-up">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <span className="text-xs font-bold">Atenção</span>
              <button
                type="button"
                onClick={() => setCloseStep(null)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                  <HelpCircle className="w-6 h-6" />
                </div>
                <p className="text-sm font-medium text-slate-800">
                  Existem <strong>{openOrdersCount} pedido(s) aberto(s)</strong> nas colunas do
                  painel. Deseja fechar o caixa mesmo assim?
                </p>
              </div>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setCloseStep('confirm_values')}
                  className="px-6 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Sim
                </button>
                <button
                  type="button"
                  onClick={() => setCloseStep(null)}
                  className="px-6 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Não
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-modal 2: Confirmação Final de Fechamento de Caixa */}
      {closeStep === 'confirm_values' && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden animate-fade-up">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <span className="text-sm font-bold">Fechamento do Caixa</span>
              <button
                type="button"
                onClick={() => setCloseStep(null)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-center">
              <div>
                <h4 className="text-lg font-bold text-slate-900">
                  Confirma o fechamento do seu caixa?
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  Faça a conferência dos seguintes valores na gaveta do seu caixa:
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                  <p className="text-xs font-semibold text-slate-600">Apenas Dinheiro</p>
                  <p className="font-mono text-2xl font-extrabold text-sky-600 mt-1 tabular-nums">
                    {formatBRL(stats.expectedDrawer)}
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                  <p className="text-xs font-semibold text-slate-600">Saldo Final</p>
                  <p className="font-mono text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">
                    {formatBRL(stats.grandTotalWithMovements)}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Saldo final: Dinheiro + Pix + Cartões + Acréscimos - Saídas.
                <br />O fechamento ficará salvo no <strong>Histórico de Caixas</strong> para 2ª via.
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setCloseStep(null)}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Voltar</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={closingBusy}
                  onClick={() => handleFinalizeClose(true)}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Finalizar e Imprimir</span>
                </button>
                <button
                  type="button"
                  disabled={closingBusy}
                  onClick={() => handleFinalizeClose(false)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Finalizar</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
