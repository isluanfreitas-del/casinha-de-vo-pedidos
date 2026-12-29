import React, { useEffect, useMemo, useState } from 'react';
import { X, Play, Square, Wallet, ArrowRight, Save } from 'lucide-react';
import { formatBRL, formatTimeBR } from '../lib/format';

export default function CashRegisterModal({
  open,
  onClose,
  session,
  orders,
  settings,
  onOpenRegister,
  onUpdateRegister,
  onCloseRegister,
  onGoToClosing,
}) {
  const [openingInput, setOpeningInput] = useState('0.00');
  const [noteInput, setNoteInput] = useState('');
  const [alsoOpenOnline, setAlsoOpenOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOpeningInput(
      session?.openingCash !== undefined
        ? Number(session.openingCash).toFixed(2)
        : '0.00'
    );
    setNoteInput(session?.openingNote || '');
    setAlsoOpenOnline(true);
  }, [open, session]);

  const summary = useMemo(() => {
    const confirmed = orders.filter((o) =>
      ['preparing', 'ready', 'delivered'].includes(o.status)
    );
    const byPayment = { dinheiro: 0, pix: 0, debito: 0, credito: 0 };
    let total = 0;
    for (const o of confirmed) {
      const v = Number(o.total) || 0;
      total += v;
      byPayment[o.payment_method] = (byPayment[o.payment_method] || 0) + v;
    }
    const opening = Math.max(0, Number(String(openingInput).replace(',', '.')) || 0);
    return {
      count: confirmed.length,
      byPayment,
      total,
      opening,
      expectedDrawer: opening + byPayment.dinheiro,
    };
  }, [orders, openingInput]);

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
      });
      onClose();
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
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseClick() {
    if (busy) return;
    if (
      !window.confirm(
        'Deseja fechar o caixa agora e ir para a tela de conferência/fechamento?'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await onCloseRegister();
      onClose();
      onGoToClosing?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl border border-[#E5D3BE] overflow-hidden animate-fade-up">
        {/* Barra superior estilo Consumer */}
        <div className="px-5 py-3.5 bg-[#3A2218] text-[#FFF8EF] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Wallet className="w-5 h-5 text-[#F4B942]" />
            <h2 className="font-display text-lg font-bold">
              Caixa de {(settings?.store_name || 'CASINHA DE VÓ').toUpperCase()}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${
                session?.isOpen
                  ? 'bg-emerald-500/25 text-emerald-200'
                  : 'bg-red-500/25 text-red-200'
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

        {/* Corpo em 2 colunas (idêntico à lógica do Consumer) */}
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Coluna Esquerda: Status + Saldo Inicial + Observação + Abrir/Fechar */}
          <form
            onSubmit={handleOpenClick}
            className="md:col-span-5 bg-[#FBF3E7] border-b md:border-b-0 md:border-r border-[#EBDCCB] p-5 space-y-4"
          >
            <div
              className={`w-full py-2.5 px-4 rounded-xl text-center font-extrabold text-sm tracking-wide text-white shadow-xs ${
                session?.isOpen ? 'bg-emerald-600' : 'bg-[#D9303E]'
              }`}
            >
              {session?.isOpen ? 'Caixa Aberto' : 'Caixa Fechado'}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#3A2218] mb-1">
                Saldo inicial (dinheiro na gaveta):
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-sm font-bold text-[#7A5948]">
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
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#DFCBB4] bg-white text-right font-mono text-lg font-extrabold text-[#3A2218] focus:outline-none focus:border-[#9B2B1B]"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[0, 50, 100, 150, 200].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setOpeningInput(v.toFixed(2))}
                    className="px-2 py-1 rounded-lg bg-white border border-[#E5D3BE] hover:border-[#9B2B1B] text-[11px] font-bold text-[#5C3D2E] cursor-pointer"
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
                rows={3}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Ex: Turno noite — troco em notas miúdas..."
                className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] bg-white text-xs resize-none focus:outline-none focus:border-[#9B2B1B]"
              />
            </div>

            {!session?.isOpen ? (
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#5C3D2E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alsoOpenOnline}
                    onChange={(e) => setAlsoOpenOnline(e.target.checked)}
                    className="w-4 h-4 accent-[#9B2B1B]"
                  />
                  <span>Também abrir cardápio online para pedidos</span>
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
          </form>

          {/* Coluna Direita: Resumo ao vivo da sessão */}
          <div className="md:col-span-7 p-5 flex flex-col justify-between space-y-4">
            {!session?.isOpen && summary.count === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 space-y-2 text-[#7A5948]">
                <Wallet className="w-12 h-12 text-[#D8C2A8]" />
                <p className="font-bold text-sm text-[#3A2218]">
                  Não há entradas ou saídas registradas hoje.
                </p>
                <p className="text-xs">
                  Informe o <strong>Saldo inicial (dinheiro)</strong> à esquerda e clique em{' '}
                  <strong>Abrir Caixa</strong> para iniciar o expediente.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h3 className="font-display text-base font-bold text-[#3A2218]">
                    Movimentação do Dia ({summary.count} pedidos confirmados)
                  </h3>
                  <p className="text-xs text-[#7A5948]">
                    Se precisar corrigir algum lançamento (ex: Débito ↔ Crédito), clique em
                    Conferir / Corrigir Pagamentos abaixo.
                  </p>
                </div>

                <div className="space-y-2 text-sm">
                  <div className="flex justify-between py-1.5 border-b border-[#F3E9DC]">
                    <span className="text-[#5C3D2E] font-semibold">Saldo inicial (dinheiro)</span>
                    <span className="font-mono font-bold">{formatBRL(summary.opening)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#F3E9DC]">
                    <span className="text-[#5C3D2E] font-semibold">💵 Vendas em Dinheiro</span>
                    <span className="font-mono font-bold text-amber-900">
                      {formatBRL(summary.byPayment.dinheiro)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#F3E9DC]">
                    <span className="text-[#5C3D2E] font-semibold">💠 Vendas no Pix</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {formatBRL(summary.byPayment.pix)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#F3E9DC]">
                    <span className="text-[#5C3D2E] font-semibold">💳 Cartão de Débito</span>
                    <span className="font-mono font-bold text-sky-900">
                      {formatBRL(summary.byPayment.debito)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#F3E9DC]">
                    <span className="text-[#5C3D2E] font-semibold">💳 Cartão de Crédito</span>
                    <span className="font-mono font-bold text-indigo-900">
                      {formatBRL(summary.byPayment.credito)}
                    </span>
                  </div>

                  <div className="flex justify-between pt-2 text-base font-extrabold text-[#9B2B1B]">
                    <span>Total de Vendas</span>
                    <span className="font-mono">{formatBRL(summary.total)}</span>
                  </div>
                  <div className="flex justify-between rounded-xl bg-[#FFF8EF] border border-[#F0DCC3] px-3 py-2 text-sm font-extrabold text-[#3A2218]">
                    <span>🗄️ Esperado na Gaveta (Inicial + Dinheiro)</span>
                    <span className="font-mono">{formatBRL(summary.expectedDrawer)}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[#EFE2D2] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#FBF3E7] text-[#5C3D2E] text-xs font-bold cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToClosing?.();
                }}
                className="px-4 py-2 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <span>Conferir / Corrigir Pagamentos (F2)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
