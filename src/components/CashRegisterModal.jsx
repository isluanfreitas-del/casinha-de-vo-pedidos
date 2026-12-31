import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Play,
  Wallet,
  Save,
  Plus,
  Trash2,
  Printer,
  Check,
  ChevronLeft,
  HelpCircle,
  ArrowRight,
  FileText,
} from 'lucide-react';
import {
  formatBRL,
  formatDateTimeBR,
  formatOrderNumber,
  formatTimeBR,
} from '../lib/format';
import { addCashMovement, removeCashMovement } from '../lib/store';
import JuiceFlavorsPanel from './JuiceFlavorsPanel';

const OPERATION_TYPES = [
  {
    id: 'acrescimo',
    type: 'entrada',
    label: 'Entrada - Acréscimo',
    desc: 'Acrescenta valor no caixa (troco extra, reforço, avulso)',
  },
  {
    id: 'sangria',
    type: 'saida',
    label: 'Saída - Sangria',
    desc: 'Retirada de dinheiro da gaveta',
  },
  {
    id: 'despesa',
    type: 'saida',
    label: 'Saída - Despesa',
    desc: 'Pagamento de compra/insumo com dinheiro do caixa',
  },
];

const PAYMENT_LABEL = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  debito: 'Débito',
  credito: 'Crédito',
};

export default function CashRegisterModal({
  open,
  onClose,
  session,
  onSessionChange,
  orders,
  allTodayOrders = [],
  products = [],
  onRefreshProducts,
  settings,
  onOpenRegister,
  onUpdateRegister,
  onCloseRegister,
  onPrintClosing,
  onGoToClosing,
}) {
  const [openingInput, setOpeningInput] = useState('0.00');
  const [noteInput, setNoteInput] = useState('');
  const [alsoOpenOnline, setAlsoOpenOnline] = useState(true);
  const [includePriorTodaySales, setIncludePriorTodaySales] = useState(true);
  const [busy, setBusy] = useState(false);

  // Tabela de Movimentação
  const [showReversedAndDiscounts, setShowReversedAndDiscounts] = useState(false);
  const [selectedMovId, setSelectedMovId] = useState(null);

  // Sub-formulário de Novo Lançamento (Acréscimo / Sangria / Despesa)
  const [showNewMov, setShowNewMov] = useState(false);
  const [movOpId, setMovOpId] = useState('acrescimo');
  const [movAmount, setMovAmount] = useState('');
  const [movPayment, setMovPayment] = useState('dinheiro');
  const [movNote, setMovNote] = useState('');

  // Sub-modais de Impressão e Fechamento Seguro (2 etapas)
  const [printChoiceOpen, setPrintChoiceOpen] = useState(false);
  const [closeStep, setCloseStep] = useState(null); // null | 'open_orders_warn' | 'confirm_values'
  const [countedCashInput, setCountedCashInput] = useState('');

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setOpeningInput(
      session?.openingCash !== undefined
        ? Number(session.openingCash).toFixed(2)
        : '0.00'
    );
    setNoteInput(session?.openingNote || '');
    setAlsoOpenOnline(true);
    setShowNewMov(false);
    setSelectedMovId(null);
    setPrintChoiceOpen(false);
    setCloseStep(null);
    setCountedCashInput('');
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, session?.isOpen, session?.openingCash, session?.openingNote]);

  // Atalhos rápidos dentro do popup de impressão (F1, F2, ESC)
  useEffect(() => {
    if (!open || !printChoiceOpen) return;
    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPrintChoiceOpen(false);
      } else if (e.key === 'F2') {
        e.preventDefault();
        handlePrintNow(false);
      } else if (e.key === 'F1') {
        e.preventDefault();
        handlePrintNow(true);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const movements = session?.movements || [];

  // Pedidos abertos/em andamento (para alerta antes de fechar o caixa)
  const openOrdersCount = useMemo(() => {
    return (allTodayOrders || []).filter((o) =>
      ['awaiting_pix', 'pix_reported', 'preparing', 'ready'].includes(o.status)
    ).length;
  }, [allTodayOrders]);

  const summary = useMemo(() => {
    const confirmed = orders.filter((o) =>
      ['preparing', 'ready', 'delivered'].includes(o.status)
    );
    const byPayment = { dinheiro: 0, pix: 0, debito: 0, credito: 0 };
    const countsByPayment = { dinheiro: 0, pix: 0, debito: 0, credito: 0 };
    let pixOnline = 0;
    let pixBalcao = 0;
    let totalSales = 0;
    const productCounts = {};

    for (const o of confirmed) {
      const v = Number(o.total) || 0;
      totalSales += v;
      byPayment[o.payment_method] = (byPayment[o.payment_method] || 0) + v;
      countsByPayment[o.payment_method] = (countsByPayment[o.payment_method] || 0) + 1;
      if (o.payment_method === 'pix') {
        if (o.origin === 'online') pixOnline += v;
        else pixBalcao += v;
      }
      for (const it of o.items || []) {
        const label = it.flavor ? `${it.name} (${it.flavor})` : it.name;
        if (!productCounts[label]) productCounts[label] = { name: label, qty: 0, revenue: 0 };
        productCounts[label].qty += Number(it.qty) || 0;
        productCounts[label].revenue += Number(it.line_total ?? it.unit_price * it.qty) || 0;
      }
    }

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

    const opening = Math.max(0, Number(String(openingInput).replace(',', '.')) || 0);
    const cashDrawerFinal = opening + byPayment.dinheiro + extraInCash - extraOutCash;
    const grandTotalFinal = opening + totalSales + extraInAll - extraOutAll;
    const countedVal =
      String(countedCashInput).trim() === ''
        ? null
        : Number(String(countedCashInput).replace(',', '.'));
    const drawerDiff =
      countedVal !== null && Number.isFinite(countedVal)
        ? countedVal - cashDrawerFinal
        : null;

    return {
      registerId: session?.registerId || null,
      count: confirmed.length,
      confirmedCount: confirmed.length,
      onlineCount: confirmed.filter((o) => o.origin === 'online').length,
      balcaoCount: confirmed.filter((o) => o.origin === 'balcao').length,
      cancelledCount: orders.filter((o) => o.status === 'cancelled').length,
      expiredCount: orders.filter((o) => o.status === 'expired').length,
      byPayment,
      countsByPayment,
      pixOnline,
      pixBalcao,
      totalSales,
      totalRevenue: totalSales,
      avgTicket: confirmed.length > 0 ? totalSales / confirmed.length : 0,
      topProducts: Object.values(productCounts).sort((a, b) => b.qty - a.qty),
      confirmedOrders: [...confirmed].sort((a, b) => a.order_number - b.order_number),
      opening,
      openingCash: opening,
      openedAt: session?.openedAt || null,
      openingNote: session?.openingNote || '',
      movements,
      extraInCash,
      extraInAll,
      extraOutCash,
      extraOutAll,
      expectedDrawer: cashDrawerFinal,
      cashDrawerFinal,
      grandTotalFinal,
      countedCash: countedVal !== null && Number.isFinite(countedVal) ? countedVal : null,
      drawerDiff,
    };
  }, [
    orders,
    openingInput,
    movements,
    session?.registerId,
    session?.openedAt,
    session?.openingNote,
    countedCashInput,
  ]);

  // Linhas da tabela de Movimentação (Saldo Inicial + Pedidos + Lançamentos Manuais + Estornos/Descontos opcionais)
  const ledgerRows = useMemo(() => {
    const rows = [];
    if (session?.isOpen) {
      rows.push({
        id: 'saldo-inicial',
        at: session.openedAt || new Date().toISOString(),
        desc: 'SALDO INICIAL',
        entrada: summary.opening,
        saida: 0,
        payment: 'Dinheiro',
        removable: false,
        muted: false,
      });
    }

    for (const o of orders) {
      const isConfirmed = ['preparing', 'ready', 'delivered'].includes(o.status);
      const isCancelled = o.status === 'cancelled';

      if (isConfirmed) {
        rows.push({
          id: `order-${o.id}`,
          at: o.created_at,
          desc: `Pedido ${formatOrderNumber(o.order_number)} — ${o.customer_name || 'Balcão'}`,
          entrada: Number(o.total) || 0,
          saida: 0,
          payment: PAYMENT_LABEL[o.payment_method] || o.payment_method,
          removable: false,
          muted: false,
        });
        if (showReversedAndDiscounts && Number(o.discount_total) > 0) {
          rows.push({
            id: `disc-${o.id}`,
            at: o.created_at,
            desc: `Desconto aplicado — Pedido ${formatOrderNumber(o.order_number)}`,
            entrada: 0,
            saida: Number(o.discount_total) || 0,
            payment: 'Desconto',
            removable: false,
            muted: true,
          });
        }
      } else if (showReversedAndDiscounts && isCancelled) {
        rows.push({
          id: `cancel-${o.id}`,
          at: o.updated_at || o.created_at,
          desc: `ESTORNADO / CANCELADO — Pedido ${formatOrderNumber(o.order_number)}`,
          entrada: 0,
          saida: Number(o.total) || 0,
          payment: PAYMENT_LABEL[o.payment_method] || o.payment_method,
          removable: false,
          muted: true,
        });
      }
    }

    for (const m of movements) {
      rows.push({
        id: m.id,
        at: m.at,
        desc: `${m.label}${m.note ? ` — ${m.note}` : ''}`,
        entrada: m.type === 'entrada' ? Number(m.amount) || 0 : 0,
        saida: m.type === 'saida' ? Number(m.amount) || 0 : 0,
        payment: PAYMENT_LABEL[m.paymentMethod] || m.paymentMethod,
        removable: true,
        muted: false,
      });
    }

    return rows.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  }, [session?.isOpen, session?.openedAt, summary.opening, orders, movements, showReversedAndDiscounts]);

  const ledgerTotals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    for (const r of ledgerRows) {
      if (r.muted) continue;
      totalIn += Number(r.entrada) || 0;
      totalOut += Number(r.saida) || 0;
    }
    return { totalIn, totalOut };
  }, [ledgerRows]);

  const priorTodaySummary = useMemo(() => {
    const confirmed = (allTodayOrders || []).filter((o) =>
      ['preparing', 'ready', 'delivered'].includes(o.status)
    );
    return {
      count: confirmed.length,
      total: confirmed.reduce((s, o) => s + (Number(o.total) || 0), 0),
    };
  }, [allTodayOrders]);

  if (!open) return null;

  async function handleOpenClick(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const amount = Math.max(0, Number(String(openingInput).replace(',', '.')) || 0);
      const defaultNote = `Aberto às ${formatTimeBR(new Date().toISOString())} por ${(
        settings?.store_name || 'CASINHA DE VÓ'
      ).toUpperCase()} RESTAURANTE`;
      await onOpenRegister({
        openingCash: amount,
        openingNote: noteInput.trim() || defaultNote,
        alsoOpenOnline,
        includePriorTodaySales,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveOpenValues() {
    if (busy) return;
    if (!window.confirm('Deseja atualizar o saldo inicial / observação deste caixa aberto?')) return;
    setBusy(true);
    try {
      const amount = Math.max(0, Number(String(openingInput).replace(',', '.')) || 0);
      await onUpdateRegister({
        openingCash: amount,
        openingNote: noteInput.trim(),
      });
    } finally {
      setBusy(false);
    }
  }

  function handleStartCloseFlow() {
    if (busy) return;
    if (openOrdersCount > 0) {
      setCloseStep('open_orders_warn');
    } else {
      setCloseStep('confirm_values');
    }
  }

  async function handleFinalizeClose(andPrint = false) {
    if (busy) return;
    setBusy(true);
    try {
      const closedAt = new Date().toISOString();
      const snapshot = { ...summary, closedAt };
      await onCloseRegister(snapshot);
      setCloseStep(null);
      onClose();
      onGoToClosing?.();
      if (andPrint) {
        onPrintClosing?.({ ...snapshot, detailed: false });
      }
    } finally {
      setBusy(false);
    }
  }

  function handlePrintNow(detailed = false) {
    setPrintChoiceOpen(false);
    onPrintClosing?.({ ...summary, detailed });
  }

  function handleSaveMovement(e) {
    e.preventDefault();
    const val = Number(String(movAmount).replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) return;
    const op = OPERATION_TYPES.find((o) => o.id === movOpId) || OPERATION_TYPES[0];
    const updated = addCashMovement({
      type: op.type,
      label: op.label,
      amount: val,
      paymentMethod: movPayment,
      note: movNote,
    });
    onSessionChange?.(updated);
    setMovAmount('');
    setMovNote('');
    setShowNewMov(false);
  }

  function handleDeleteSelectedMovement() {
    if (!selectedMovId) return;
    const row = ledgerRows.find((r) => r.id === selectedMovId);
    if (!row?.removable) return;
    if (!window.confirm(`Deseja realmente excluir o lançamento "${row.desc}"?`)) return;
    const updated = removeCashMovement(selectedMovId);
    onSessionChange?.(updated);
    setSelectedMovId(null);
  }

  const fmtNum = (v) =>
    (Number(v) || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const hasEntries = summary.totalRevenue > 0 || summary.extraInAll > 0;
  const outflows = movements.filter((m) => m.type === 'saida');

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-hidden overscroll-none">
      <div className="bg-white w-full max-w-6xl max-h-[94vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-fade-up relative">
        {/* Barra Superior */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wallet className="w-5 h-5 text-amber-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold tracking-tight truncate">
              Caixa de {(settings?.store_name || 'CASINHA DE VÓ').toUpperCase()} RESTAURANTE
            </h2>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {session?.isOpen && session?.registerId && (
              <span className="text-xs sm:text-sm font-mono font-bold text-emerald-300">
                Id do Caixa: #{session.registerId}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-white/10 cursor-pointer"
              title="Fechar janela"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Corpo em 3 Colunas */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* COLUNA 1: Status + Saldo Inicial + Observação + Data/Hora */}
          <form
            onSubmit={handleOpenClick}
            className="lg:col-span-3 bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 p-4 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-3.5">
              <div
                className={`w-full py-2.5 px-4 rounded-xl text-center font-bold text-sm tracking-wide text-white shadow-xs ${
                  session?.isOpen ? 'bg-emerald-600' : 'bg-rose-600'
                }`}
              >
                {session?.isOpen ? 'Caixa Aberto' : 'Caixa Fechado'}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Saldo inicial (dinheiro):
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-semibold text-slate-400">
                    R$
                  </span>
                  <input
                    type="number"
                    step="0.50"
                    min="0"
                    autoFocus={!session?.isOpen}
                    onFocus={(e) => e.target.select()}
                    value={openingInput}
                    onChange={(e) => setOpeningInput(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-right font-mono text-base font-bold text-slate-900 focus:outline-none focus:border-slate-400"
                  />
                </div>
                {!session?.isOpen && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {[0, 50, 100, 150, 200].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setOpeningInput(v.toFixed(2))}
                        className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 hover:border-slate-400 text-[11px] font-semibold text-slate-600 cursor-pointer"
                      >
                        R$ {v}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observação:
                </label>
                <textarea
                  rows={3}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Ex: Aberto às 18:50 — Turno noite"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 resize-none focus:outline-none focus:border-slate-400"
                />
              </div>

              {session?.isOpen && session?.openedAt && (
                <div className="rounded-xl bg-white border border-slate-200 px-3 py-2">
                  <p className="text-[11px] font-bold text-slate-700">Data / Hora de abertura:</p>
                  <p className="text-xs font-mono font-semibold text-slate-600 mt-0.5">
                    {formatDateTimeBR(session.openedAt)}
                  </p>
                </div>
              )}

              {!session?.isOpen ? (
                <div className="space-y-2.5 pt-1">
                  {priorTodaySummary.count > 0 && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 space-y-1.5 text-[11px]">
                      <p className="font-bold text-amber-900">
                        {priorTodaySummary.count} vendas confirmadas hoje (
                        {formatBRL(priorTodaySummary.total)}) encontradas antes da abertura.
                      </p>
                      <label className="flex items-center gap-2 font-semibold text-amber-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includePriorTodaySales}
                          onChange={(e) => setIncludePriorTodaySales(e.target.checked)}
                          className="w-3.5 h-3.5 accent-slate-900"
                        />
                        <span>Incluir no fechamento deste caixa</span>
                      </label>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoOpenOnline}
                      onChange={(e) => setAlsoOpenOnline(e.target.checked)}
                      className="w-4 h-4 accent-slate-900"
                    />
                    <span>Liberar cardápio online também</span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>{busy ? 'Abrindo...' : 'Abrir Caixa'}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveOpenValues}
                  className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Atualizar saldo / obs</span>
                </button>
              )}
            </div>

            {products.length > 0 && (
              <div className="pt-3 border-t border-slate-200">
                <JuiceFlavorsPanel products={products} onRefresh={onRefreshProducts} compact />
              </div>
            )}
          </form>

          {/* COLUNA 2: Movimentação (Tabela cronológica completa + Novo Lançamento) */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 p-4 flex flex-col justify-between min-h-[380px] bg-white">
            <div className="flex flex-col flex-1 min-h-0 space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Movimentação
                </h3>
                <span className="text-[11px] font-mono text-slate-500">
                  {ledgerRows.length} registro(s)
                </span>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showReversedAndDiscounts}
                  onChange={(e) => setShowReversedAndDiscounts(e.target.checked)}
                  className="w-3.5 h-3.5 accent-slate-900 rounded"
                />
                <span>Exibir pagamentos estornados e descontos de pedidos</span>
              </label>

              {/* Formulário inline Novo Lançamento */}
              {showNewMov && (
                <form
                  onSubmit={handleSaveMovement}
                  className="rounded-2xl bg-amber-50/70 border border-amber-300 p-3 space-y-2.5 animate-fade-up"
                >
                  <p className="text-xs font-bold text-slate-900">
                    Novo Lançamento no Caixa (Acréscimo / Sangria / Despesa)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {OPERATION_TYPES.map((op) => (
                      <label
                        key={op.id}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer text-[11px] ${
                          movOpId === op.id
                            ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        <input
                          type="radio"
                          name="mov_op"
                          checked={movOpId === op.id}
                          onChange={() => setMovOpId(op.id)}
                          className="sr-only"
                        />
                        <span className="truncate">{op.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        Valor (R$) *
                      </label>
                      <input
                        type="number"
                        step="0.50"
                        min="0.01"
                        required
                        autoFocus
                        value={movAmount}
                        onChange={(e) => setMovAmount(e.target.value)}
                        placeholder="0,00"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono font-bold text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                        Forma Pagto.
                      </label>
                      <select
                        value={movPayment}
                        onChange={(e) => setMovPayment(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                      >
                        <option value="dinheiro">Dinheiro</option>
                        <option value="pix">Pix</option>
                        <option value="debito">Débito</option>
                        <option value="credito">Crédito</option>
                      </select>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={movNote}
                    onChange={(e) => setMovNote(e.target.value)}
                    placeholder="Observação (ex: Reforço de troco / Compra de gelo)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewMov(false)}
                      className="px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Salvar Lançamento
                    </button>
                  </div>
                </form>
              )}

              {/* Tabela de Movimentação */}
              <div className="flex-1 overflow-auto rounded-xl border border-slate-200 max-h-[340px]">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600 border-b border-slate-200 z-10">
                    <tr>
                      <th className="px-2.5 py-2 font-bold whitespace-nowrap">Data / Hora</th>
                      <th className="px-2.5 py-2 font-bold">Descrição</th>
                      <th className="px-2.5 py-2 font-bold text-right">Entrada</th>
                      <th className="px-2.5 py-2 font-bold text-right">Saída</th>
                      <th className="px-2.5 py-2 font-bold whitespace-nowrap">Forma Pagto.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledgerRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                          Abra o caixa para visualizar e registrar a movimentação do turno.
                        </td>
                      </tr>
                    ) : (
                      ledgerRows.map((row) => {
                        const isSelected = selectedMovId === row.id;
                        return (
                          <tr
                            key={row.id}
                            onClick={() => setSelectedMovId(isSelected ? null : row.id)}
                            className={`cursor-pointer transition ${
                              isSelected
                                ? 'bg-sky-50 ring-1 ring-inset ring-sky-300'
                                : row.muted
                                ? 'bg-rose-50/40 text-rose-700'
                                : 'hover:bg-slate-50 text-slate-800'
                            }`}
                          >
                            <td className="px-2.5 py-1.5 font-mono text-[10px] text-slate-500 whitespace-nowrap">
                              {formatDateTimeBR(row.at)}
                            </td>
                            <td
                              className={`px-2.5 py-1.5 font-medium truncate max-w-[175px] ${
                                row.muted ? 'line-through' : ''
                              }`}
                              title={row.desc}
                            >
                              {row.desc}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono font-semibold text-right text-sky-700 tabular-nums">
                              {row.entrada > 0 ? fmtNum(row.entrada) : ''}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono font-semibold text-right text-rose-600 tabular-nums">
                              {row.saida > 0 ? fmtNum(row.saida) : ''}
                            </td>
                            <td className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap">
                              {row.payment}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Rodapé Totalizador */}
              <div className="flex items-center justify-end gap-6 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs font-bold tabular-nums">
                <span className="text-sky-700">Entradas: {fmtNum(ledgerTotals.totalIn)}</span>
                <span className="text-rose-600">Saídas: {fmtNum(ledgerTotals.totalOut)}</span>
              </div>
            </div>

            {/* Botões inferiores da Movimentação */}
            <div className="pt-3 mt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={
                  !selectedMovId || !ledgerRows.find((r) => r.id === selectedMovId)?.removable
                }
                onClick={handleDeleteSelectedMovement}
                className="px-3 py-2 rounded-xl bg-white hover:bg-rose-50 disabled:opacity-40 text-rose-600 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                title="Selecione um lançamento manual (acréscimo/sangria) na tabela acima para excluir"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir Lançamento</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!session?.isOpen}
                  onClick={() => setPrintChoiceOpen(true)}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  disabled={!session?.isOpen}
                  onClick={() => setShowNewMov((v) => !v)}
                  className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo Lançamento</span>
                </button>
              </div>
            </div>
          </div>

          {/* COLUNA 3: Resumo + Imprimir + Fechar Caixa */}
          <div className="lg:col-span-4 p-4 flex flex-col justify-between bg-slate-50/60 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Resumo
                </h3>
                <span className="text-[11px] font-mono text-slate-500">
                  {summary.count} pedido(s)
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between font-bold text-slate-900 pb-2 border-b border-slate-200/80">
                  <span>(+) SALDO INICIAL:</span>
                  <span className="font-mono tabular-nums">{fmtNum(summary.opening)}</span>
                </div>

                {/* (+) ENTRADAS NO CAIXA */}
                <div className="space-y-1">
                  <p className="font-bold text-slate-800">(+) ENTRADAS NO CAIXA</p>
                  {!hasEntries ? (
                    <p className="text-slate-400 text-[11px] pl-2">Não há registros de entrada</p>
                  ) : (
                    <div className="pl-2 space-y-1 text-slate-700">
                      <div className="flex justify-between">
                        <span>Dinheiro ({summary.countsByPayment.dinheiro}x)</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {fmtNum(summary.byPayment.dinheiro)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Pix ({summary.countsByPayment.pix}x)</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {fmtNum(summary.byPayment.pix)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Cartão de Débito ({summary.countsByPayment.debito}x)</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {fmtNum(summary.byPayment.debito)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Cartão de Crédito ({summary.countsByPayment.credito}x)</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {fmtNum(summary.byPayment.credito)}
                        </span>
                      </div>
                      {summary.extraInAll > 0 && (
                        <div className="flex justify-between text-emerald-700 font-semibold">
                          <span>Acréscimos / Suprimentos</span>
                          <span className="font-mono tabular-nums">
                            {fmtNum(summary.extraInAll)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* (-) SAÍDAS DO CAIXA */}
                <div className="space-y-1 pt-2 border-t border-slate-200/80">
                  <p className="font-bold text-slate-800">(-) SAÍDAS DO CAIXA</p>
                  {outflows.length === 0 ? (
                    <p className="text-slate-400 text-[11px] pl-2">Não há registros de saída</p>
                  ) : (
                    <div className="pl-2 space-y-1 text-rose-700">
                      {outflows.map((m) => (
                        <div key={m.id} className="flex justify-between">
                          <span className="truncate pr-2">
                            {m.label}
                            {m.note ? ` (${m.note})` : ''}
                          </span>
                          <span className="font-mono font-semibold tabular-nums">
                            -{fmtNum(m.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* (=) SALDO FINAL */}
                <div className="space-y-1.5 pt-2.5 border-t-2 border-slate-200">
                  <p className="font-bold text-slate-900">(=) SALDO FINAL</p>
                  <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200 px-3 py-2">
                    <span className="font-semibold text-slate-700">Somente Dinheiro:</span>
                    <span className="font-mono text-sm font-bold text-sky-700 tabular-nums">
                      {fmtNum(summary.cashDrawerFinal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-900 text-white px-3 py-2.5">
                    <span className="font-bold tracking-wide">TUDO:</span>
                    <span className="font-mono text-base font-bold text-emerald-300 tabular-nums">
                      {fmtNum(summary.grandTotalFinal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Ações Inferiores do Resumo */}
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!session?.isOpen}
                  onClick={() => setPrintChoiceOpen(true)}
                  className="py-2.5 px-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  disabled={!session?.isOpen || busy}
                  onClick={handleStartCloseFlow}
                  className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Fechar Caixa</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToClosing?.();
                }}
                className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Ver Histórico de Caixas & Relatório (F2)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* SUB-MODAL 1: OPÇÕES DE IMPRESSÃO */}
        {printChoiceOpen && (
          <div className="absolute inset-0 z-30 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl w-full max-w-xs shadow-2xl border border-slate-200 overflow-hidden animate-fade-up">
              <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                <span className="text-xs font-bold">Imprimir Fechamento</span>
                <button
                  type="button"
                  onClick={() => setPrintChoiceOpen(false)}
                  className="p-1 rounded hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-2">
                <button
                  type="button"
                  onClick={() => handlePrintNow(false)}
                  className="w-full py-3 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir no formato cupom (Resumo) [F2]</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintNow(true)}
                  className="w-full py-3 px-3 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir detalhado (Pedidos + Itens) [F1]</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintChoiceOpen(false)}
                  className="w-full py-2.5 px-3 rounded-xl text-slate-500 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                >
                  Cancelar [ESC]
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SUB-MODAL 2A: ALERTA DE PEDIDOS ABERTOS ANTES DE FECHAR */}
        {closeStep === 'open_orders_warn' && (
          <div className="absolute inset-0 z-30 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4">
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

        {/* SUB-MODAL 2B: CONFIRMAÇÃO FINAL DO FECHAMENTO DO CAIXA */}
        {closeStep === 'confirm_values' && (
          <div className="absolute inset-0 z-30 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4">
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
                      {fmtNum(summary.cashDrawerFinal)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                    <p className="text-xs font-semibold text-slate-600">Saldo Final</p>
                    <p className="font-mono text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">
                      {fmtNum(summary.grandTotalFinal)}
                    </p>
                  </div>
                </div>

                <div className="max-w-xs mx-auto text-left">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Contado em dinheiro na gaveta (opcional):
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.50"
                      min="0"
                      value={countedCashInput}
                      onChange={(e) => setCountedCashInput(e.target.value)}
                      placeholder="Ex: 150,00"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-mono text-sm font-bold text-right"
                    />
                    {summary.drawerDiff !== null && (
                      <span
                        className={`text-xs font-mono font-bold whitespace-nowrap ${
                          Math.abs(summary.drawerDiff) < 0.01
                            ? 'text-emerald-600'
                            : summary.drawerDiff > 0
                            ? 'text-sky-600'
                            : 'text-rose-600'
                        }`}
                      >
                        {Math.abs(summary.drawerDiff) < 0.01
                          ? 'Bateu!'
                          : `${summary.drawerDiff > 0 ? '+' : ''}${fmtNum(summary.drawerDiff)}`}
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  Saldo final: Dinheiro + Pix + Cartões + Acréscimos - Saídas.
                  <br />
                  O fechamento ficará salvo no <strong>Histórico de Caixas</strong> para 2ª via.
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
                    disabled={busy}
                    onClick={() => handleFinalizeClose(true)}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Finalizar e Imprimir</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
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
    </div>
  );
}
