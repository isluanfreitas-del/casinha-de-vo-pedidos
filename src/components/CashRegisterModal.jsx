import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Play,
  Square,
  Wallet,
  ArrowRight,
  Save,
  Plus,
  Trash2,
  ArrowUpCircle,
  ArrowDownCircle,
} from 'lucide-react';
import { formatBRL, formatTimeBR } from '../lib/format';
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
  onGoToClosing,
}) {
  const [openingInput, setOpeningInput] = useState('0.00');
  const [noteInput, setNoteInput] = useState('');
  const [alsoOpenOnline, setAlsoOpenOnline] = useState(true);
  const [includePriorTodaySales, setIncludePriorTodaySales] = useState(true);
  const [busy, setBusy] = useState(false);

  // Sub-formulário de Novo Lançamento (Acréscimo / Sangria / Despesa)
  const [showNewMov, setShowNewMov] = useState(false);
  const [movOpId, setMovOpId] = useState('acrescimo');
  const [movAmount, setMovAmount] = useState('');
  const [movPayment, setMovPayment] = useState('dinheiro');
  const [movNote, setMovNote] = useState('');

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
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, session?.isOpen, session?.openingCash, session?.openingNote]);

  const movements = session?.movements || [];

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

    return {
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
      countedCash: null,
      drawerDiff: null,
    };
  }, [orders, openingInput, movements, session?.openedAt, session?.openingNote]);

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
      await onOpenRegister({
        openingCash: amount,
        openingNote: noteInput.trim(),
        alsoOpenOnline,
        includePriorTodaySales,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveOpenValues() {
    if (busy) return;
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

  async function handleCloseClick() {
    if (busy) return;
    if (
      !window.confirm(
        'Deseja fechar o caixa agora? O resumo será salvo no histórico de fechamentos e o caixa ficará zerado para o próximo expediente.'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await onCloseRegister(summary);
      onClose();
      onGoToClosing?.();
    } finally {
      setBusy(false);
    }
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

  function handleDeleteMovement(id) {
    if (!window.confirm('Excluir este lançamento do caixa?')) return;
    const updated = removeCashMovement(id);
    onSessionChange?.(updated);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-hidden overscroll-none">
      <div className="bg-white w-full max-w-5xl max-h-[94vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-fade-up">
        {/* Barra superior Liquid Glass */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Wallet className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-bold tracking-tight">
              Caixa de {(settings?.store_name || 'CASINHA DE VÓ').toUpperCase()}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                session?.isOpen
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
              }`}
            >
              {session?.isOpen
                ? `Aberto às ${formatTimeBR(session.openedAt)}`
                : 'Caixa Fechado'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Corpo em 3 áreas */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Coluna 1: Status + Saldo Inicial + Observação + Abrir/Fechar */}
          <form
            onSubmit={handleOpenClick}
            className="lg:col-span-4 bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 p-5 space-y-4"
          >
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
                <span className="absolute left-3 top-2.5 text-sm font-semibold text-slate-400">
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
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-right font-mono text-lg font-bold text-slate-900 focus:outline-none focus:border-slate-400"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[0, 50, 100, 150, 200].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setOpeningInput(v.toFixed(2))}
                    className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-slate-400 text-[11px] font-semibold text-slate-600 cursor-pointer"
                  >
                    R$ {v}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#3A2218] mb-1">
                Observação:
              </label>
              <textarea
                rows={2}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Ex: Turno noite — troco inicial..."
                className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] bg-white text-xs resize-none focus:outline-none focus:border-[#9B2B1B]"
              />
            </div>

            {!session?.isOpen ? (
              <div className="space-y-3">
                {priorTodaySummary.count > 0 && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2 text-xs">
                    <p className="font-bold text-amber-900">
                      Regularização de hoje: {priorTodaySummary.count} vendas confirmadas (
                      {formatBRL(priorTodaySummary.total)}) encontradas antes da abertura.
                    </p>
                    <label className="flex items-center gap-2 font-semibold text-amber-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includePriorTodaySales}
                        onChange={(e) => setIncludePriorTodaySales(e.target.checked)}
                        className="w-4 h-4 accent-slate-900"
                      />
                      <span>Incluir essas vendas no fechamento deste caixa</span>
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
                  <span>Também liberar cardápio online para pedidos</span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{busy ? 'Abrindo...' : 'Abrir Caixa'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveOpenValues}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#3A2218] hover:bg-[#24130C] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Atualizar saldo inicial / obs</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCloseClick}
                  className="w-full py-3 px-4 rounded-xl bg-[#D9303E] hover:bg-[#B82430] text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Fechar Caixa e Conferir</span>
                </button>
              </div>
            )}

            {products.length > 0 && (
              <div className="pt-2 border-t border-[#E5D3BE]">
                <JuiceFlavorsPanel
                  products={products}
                  onRefresh={onRefreshProducts}
                  compact
                />
              </div>
            )}
          </form>

          {/* Coluna 2: Movimentação (Acréscimos / Sangrias / Despesas — estilo Consumer) */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#EBDCCB] p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#3A2218]">
                  Movimentação Extra
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNewMov((v) => !v)}
                  className="px-3 py-1.5 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo Lançamento</span>
                </button>
              </div>

              {/* Formulário Adicionar Entrada / Saída no Caixa */}
              {showNewMov && (
                <form
                  onSubmit={handleSaveMovement}
                  className="rounded-2xl bg-[#FFF8EF] border-2 border-[#F28C28] p-3.5 space-y-3 animate-fade-up"
                >
                  <p className="text-xs font-extrabold text-[#3A2218]">
                    Adicionar Entrada / Saída no Caixa
                  </p>

                  <div className="space-y-1.5">
                    {OPERATION_TYPES.map((op) => (
                      <label
                        key={op.id}
                        className={`flex items-start gap-2 p-2 rounded-xl border cursor-pointer text-xs ${
                          movOpId === op.id
                            ? 'bg-white border-[#9B2B1B] font-bold'
                            : 'bg-white/60 border-[#E5D3BE]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="mov_op"
                          checked={movOpId === op.id}
                          onChange={() => setMovOpId(op.id)}
                          className="mt-0.5 accent-[#9B2B1B]"
                        />
                        <div>
                          <div className="text-[#3A2218] font-bold">{op.label}</div>
                          <div className="text-[10px] text-[#7A5948] font-normal">{op.desc}</div>
                        </div>
                      </label>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold mb-1">Valor (R$) *</label>
                      <input
                        type="number"
                        step="0.50"
                        min="0.01"
                        required
                        autoFocus
                        value={movAmount}
                        onChange={(e) => setMovAmount(e.target.value)}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] bg-white font-mono font-bold text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1">Forma</label>
                      <select
                        value={movPayment}
                        onChange={(e) => setMovPayment(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#DFCBB4] bg-white text-xs font-bold"
                      >
                        <option value="dinheiro">Dinheiro</option>
                        <option value="pix">Pix</option>
                        <option value="debito">Débito</option>
                        <option value="credito">Crédito</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold mb-1">Observação</label>
                    <input
                      type="text"
                      value={movNote}
                      onChange={(e) => setMovNote(e.target.value)}
                      placeholder="Ex: Reforço de troco / Compra de gelo"
                      className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] bg-white text-xs"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewMov(false)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#E5D3BE] text-xs font-bold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Salvar Lançamento
                    </button>
                  </div>
                </form>
              )}

              {/* Lista de lançamentos do dia */}
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {session?.isOpen && (
                  <div className="px-3 py-2 rounded-xl bg-[#FBF3E7] border border-[#EBDCCB] flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-[#3A2218]">SALDO INICIAL</p>
                      <p className="text-[10px] text-[#7A5948]">
                        {formatTimeBR(session.openedAt)} • Dinheiro
                      </p>
                    </div>
                    <span className="font-mono font-extrabold text-emerald-700">
                      +{formatBRL(summary.opening)}
                    </span>
                  </div>
                )}

                {movements.length === 0 ? (
                  <p className="text-xs text-[#9C8272] py-6 text-center border border-dashed border-[#E5D3BE] rounded-xl">
                    Nenhum acréscimo ou sangria lançado hoje.
                    <br />
                    Clique em <strong>+ Novo Lançamento</strong> acima para acrescentar ou retirar
                    valores.
                  </p>
                ) : (
                  movements.map((m) => (
                    <div
                      key={m.id}
                      className="px-3 py-2 rounded-xl bg-white border border-[#EBDCCB] flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        {m.type === 'entrada' ? (
                          <ArrowUpCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <ArrowDownCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-[#3A2218] truncate">{m.label}</p>
                          <p className="text-[10px] text-[#7A5948] truncate">
                            {formatTimeBR(m.at)} • {m.paymentMethod.toUpperCase()}
                            {m.note ? ` • ${m.note}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono font-extrabold ${
                            m.type === 'entrada' ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {m.type === 'entrada' ? '+' : '-'}
                          {formatBRL(m.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMovement(m.id)}
                          className="p-1 rounded hover:bg-red-50 text-red-500 cursor-pointer"
                          title="Excluir lançamento"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Coluna 3: Resumo estilo Consumer */}
          <div className="lg:col-span-4 p-5 flex flex-col justify-between space-y-4 bg-[#FFFDF9]">
            <div className="space-y-3">
              <h3 className="font-display text-base font-bold text-[#3A2218]">
                Resumo do Caixa ({summary.count} pedidos)
              </h3>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between py-1 border-b border-[#F3E9DC]">
                  <span className="font-bold text-[#5C3D2E]">(+) SALDO INICIAL</span>
                  <span className="font-mono font-bold">{formatBRL(summary.opening)}</span>
                </div>

                <div className="pt-1">
                  <p className="text-[10px] font-extrabold uppercase text-[#7A5948] mb-1">
                    (+) VENDAS CONFIRMADAS
                  </p>
                  <div className="flex justify-between py-0.5">
                    <span>💵 Dinheiro</span>
                    <span className="font-mono font-bold">{formatBRL(summary.byPayment.dinheiro)}</span>
                  </div>
                  <div className="flex justify-between py-0.5">
                    <span>💠 Pix</span>
                    <span className="font-mono font-bold">{formatBRL(summary.byPayment.pix)}</span>
                  </div>
                  <div className="flex justify-between py-0.5">
                    <span>💳 Débito</span>
                    <span className="font-mono font-bold">{formatBRL(summary.byPayment.debito)}</span>
                  </div>
                  <div className="flex justify-between py-0.5">
                    <span>💳 Crédito</span>
                    <span className="font-mono font-bold">{formatBRL(summary.byPayment.credito)}</span>
                  </div>
                </div>

                <div className="pt-1 border-t border-[#F3E9DC] space-y-1">
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>(+) ACRÉSCIMOS / ENTRADAS</span>
                    <span className="font-mono">{formatBRL(summary.extraInAll)}</span>
                  </div>
                  <div className="flex justify-between text-red-600 font-bold">
                    <span>(-) SANGRIAS / SAÍDAS</span>
                    <span className="font-mono">{formatBRL(summary.extraOutAll)}</span>
                  </div>
                </div>

                <div className="pt-2 border-t-2 border-[#EBDCCB] space-y-1.5">
                  <div className="flex justify-between rounded-xl bg-[#FFF8EF] border border-[#F0DCC3] px-3 py-2 text-xs font-extrabold text-[#3A2218]">
                    <span>(=) SOMENTE DINHEIRO</span>
                    <span className="font-mono text-sm">{formatBRL(summary.cashDrawerFinal)}</span>
                  </div>
                  <div className="flex justify-between rounded-xl bg-[#3A2218] text-[#FFF8EF] px-3 py-2 text-xs font-extrabold">
                    <span>(=) SALDO FINAL (TUDO)</span>
                    <span className="font-mono text-sm text-[#F4B942]">
                      {formatBRL(summary.grandTotalFinal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#EFE2D2] flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToClosing?.();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Conferir / Corrigir Pagamentos (F2)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 rounded-xl bg-[#FBF3E7] text-[#5C3D2E] text-xs font-bold cursor-pointer"
              >
                Voltar ao Caixa
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
