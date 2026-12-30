import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Zap,
  Clock,
  Plus,
  Trash2,
  Check,
  Search,
  RefreshCw,
} from 'lucide-react';
import {
  clearProductFlashPromo,
  getActiveFlashPromo,
  getProductCode,
  getProductCodesMap,
  setProductFlashPromo,
} from '../lib/store';
import { formatBRL, formatCountdownLong, formatTimeBR } from '../lib/format';
import ProductAvatar from './ProductAvatar';

const DURATION_PRESETS = [
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
  { label: '45 min', minutes: 45 },
  { label: '1 hora', minutes: 60 },
  { label: '2 horas', minutes: 120 },
  { label: '3 horas (turno)', minutes: 180 },
];

export default function FlashPromoModal({ open, onClose, products, onRefresh }) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [search, setSearch] = useState('');
  const [selectedProdId, setSelectedProdId] = useState('');
  const [newFlashPrice, setNewFlashPrice] = useState('');
  const [editPrices, setEditPrices] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [codesMap] = useState(() => getProductCodesMap());

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      document.body.style.overflow = prev;
      clearInterval(t);
    };
  }, [open]);

  const activeFlashItems = useMemo(() => {
    return (products || [])
      .map((p) => {
        const flash = getActiveFlashPromo(p, nowMs);
        if (!flash) return null;
        return { product: p, flash };
      })
      .filter(Boolean)
      .sort((a, b) => a.flash.expiresAt - b.flash.expiresAt);
  }, [products, nowMs]);

  const candidateProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (products || [])
      .filter((p) => p.is_active)
      .filter((p) => {
        if (!q) return true;
        const code = getProductCode(p, codesMap).toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          code.includes(q)
        );
      })
      .slice(0, 20);
  }, [products, search, codesMap]);

  if (!open) return null;

  const selectedProduct = (products || []).find((p) => p.id === selectedProdId) || null;

  async function handleAddFlashItem(e) {
    e.preventDefault();
    if (!selectedProduct || busyId) return;
    const priceNum = Number(String(newFlashPrice).replace(',', '.'));
    if (!Number.isFinite(priceNum) || priceNum <= 0) return;

    // Se já houver uma promoção ativa, usa o maior vencimento ou a duração escolhida
    const existingMaxExp = activeFlashItems.reduce(
      (max, item) => Math.max(max, item.flash.expiresAt),
      0
    );
    const chosenExp = Date.now() + durationMinutes * 60 * 1000;
    const expiresAtMs = existingMaxExp > Date.now() + 60000 ? Math.max(existingMaxExp, chosenExp) : chosenExp;

    setBusyId(selectedProduct.id);
    try {
      await setProductFlashPromo(
        selectedProduct,
        { flashPrice: priceNum, expiresAtMs },
        codesMap
      );
      setSelectedProdId('');
      setNewFlashPrice('');
      setSearch('');
      await onRefresh?.();
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateFlashPrice(item) {
    const raw = editPrices[item.product.id];
    const priceNum = Number(String(raw ?? item.flash.price).replace(',', '.'));
    if (!Number.isFinite(priceNum) || priceNum <= 0 || busyId) return;
    setBusyId(item.product.id);
    try {
      await setProductFlashPromo(
        item.product,
        { flashPrice: priceNum, expiresAtMs: item.flash.expiresAt },
        codesMap
      );
      setEditPrices((prev) => {
        const copy = { ...prev };
        delete copy[item.product.id];
        return copy;
      });
      await onRefresh?.();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveFlashItem(product) {
    if (busyId) return;
    setBusyId(product.id);
    try {
      await clearProductFlashPromo(product, codesMap);
      await onRefresh?.();
    } finally {
      setBusyId(null);
    }
  }

  async function handleExtendAll(extraMinutes) {
    if (!activeFlashItems.length || busyId) return;
    setBusyId('all');
    try {
      const base = Math.max(
        Date.now(),
        ...activeFlashItems.map((i) => i.flash.expiresAt)
      );
      const nextExp = base + extraMinutes * 60 * 1000;
      for (const item of activeFlashItems) {
        await setProductFlashPromo(
          item.product,
          { flashPrice: item.flash.price, expiresAtMs: nextExp },
          codesMap
        );
      }
      await onRefresh?.();
    } finally {
      setBusyId(null);
    }
  }

  async function handleEndAll() {
    if (!activeFlashItems.length || busyId) return;
    if (!window.confirm('Encerrar todas as promoções relâmpago agora?')) return;
    setBusyId('all');
    try {
      for (const item of activeFlashItems) {
        await clearProductFlashPromo(item.product, codesMap);
      }
      await onRefresh?.();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-hidden overscroll-none">
      <div className="bg-white w-full max-w-3xl max-h-[92vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-fade-up">
        {/* Cabeçalho */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/30 flex items-center justify-center text-amber-300">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">
                Promoções Relâmpago (Tempo Limitado)
              </h2>
              <p className="text-[11px] text-slate-400">
                Adicione itens com preço especial durante o turno e ajuste valores ao vivo a qualquer momento.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-5">
          {/* ITENS RELÂMPAGO ATIVOS AGORA */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-500" />
                <span>Itens Relâmpago Ativos Agora ({activeFlashItems.length})</span>
              </h3>
              {activeFlashItems.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === 'all'}
                    onClick={() => handleExtendAll(15)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                  >
                    +15 min
                  </button>
                  <button
                    type="button"
                    disabled={busyId === 'all'}
                    onClick={() => handleExtendAll(30)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                  >
                    +30 min
                  </button>
                  <button
                    type="button"
                    disabled={busyId === 'all'}
                    onClick={handleEndAll}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold cursor-pointer"
                  >
                    Encerrar todas
                  </button>
                </div>
              )}
            </div>

            {activeFlashItems.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
                Nenhum item em promoção relâmpago no momento. Escolha um produto abaixo para lançar uma oferta por tempo limitado!
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeFlashItems.map((item) => {
                  const p = item.product;
                  const draftVal =
                    editPrices[p.id] !== undefined
                      ? editPrices[p.id]
                      : item.flash.price.toFixed(2);
                  const dirty =
                    editPrices[p.id] !== undefined &&
                    Number(String(editPrices[p.id]).replace(',', '.')) !== item.flash.price;
                  return (
                    <div
                      key={p.id}
                      className="rounded-2xl bg-amber-50/75 border border-amber-200 p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-[200px] flex-1">
                        <ProductAvatar product={p} size="sm" />
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-slate-900 truncate">{p.name}</p>
                          <p className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap tabular-nums">
                            <span>Original: {formatBRL(p.normal_price)}</span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1 text-amber-800 font-mono font-bold">
                              <Clock className="w-3 h-3" />
                              {formatCountdownLong(item.flash.secondsRemaining)} (até{' '}
                              {formatTimeBR(new Date(item.flash.expiresAt).toISOString())})
                            </span>
                          </p>
                        </div>
                      </div>

                      {/* Mudar preço durante a promoção */}
                      <div className="flex items-center gap-1.5">
                        <div className="relative">
                          <span className="absolute left-2.5 top-2 text-xs font-bold text-amber-800">
                            R$
                          </span>
                          <input
                            type="number"
                            step="0.50"
                            min="0.50"
                            value={draftVal}
                            onChange={(e) =>
                              setEditPrices((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            className="w-24 pl-8 pr-2 py-1.5 rounded-xl border border-amber-300 bg-white font-mono text-sm font-bold text-slate-900 text-right"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busyId === p.id || !dirty}
                          onClick={() => handleUpdateFlashPrice(item)}
                          className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-35 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          title="Atualizar preço relâmpago agora"
                        >
                          {busyId === p.id ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Atualizar</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handleRemoveFlashItem(p)}
                          className="p-2 rounded-xl bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 cursor-pointer"
                          title="Remover do relâmpago"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ADICIONAR NOVO ITEM RELÂMPAGO */}
          <form
            onSubmit={handleAddFlashItem}
            className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Adicionar Item Relâmpago
              </h3>
              <div className="flex flex-wrap items-center gap-1">
                {DURATION_PRESETS.map((d) => (
                  <button
                    key={d.minutes}
                    type="button"
                    onClick={() => setDurationMinutes(d.minutes)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
                      durationMinutes === d.minutes
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar produto por nome ou código (ex: pastel, beiju, coca, bolo)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
              {candidateProducts.map((p) => {
                const isPicked = selectedProdId === p.id;
                const alreadyFlash = Boolean(getActiveFlashPromo(p, nowMs));
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedProdId(p.id);
                      const suggested = Math.max(
                        1,
                        Number((Number(p.promo_price || p.normal_price) * 0.85).toFixed(2))
                      );
                      setNewFlashPrice(suggested.toFixed(2));
                    }}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left cursor-pointer transition ${
                      isPicked
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white border-slate-200 hover:border-slate-400 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProductAvatar product={p} size="xs" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{p.name}</p>
                        <p
                          className={`text-[10px] font-mono ${
                            isPicked ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          Orig: {formatBRL(p.normal_price)} • Desc: {formatBRL(p.promo_price)}
                        </p>
                      </div>
                    </div>
                    {alreadyFlash && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 shrink-0">
                        Ativo
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedProduct && (
              <div className="p-3.5 rounded-xl bg-white border border-slate-300 flex flex-wrap items-end justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ProductAvatar product={selectedProduct} size="sm" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">{selectedProduct.name}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      Original: {formatBRL(selectedProduct.normal_price)} • Desconto padrão:{' '}
                      {formatBRL(selectedProduct.promo_price)}
                    </p>
                  </div>
                </div>

                <div className="flex items-end gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">
                      Preço Relâmpago (R$)
                    </label>
                    <input
                      type="number"
                      step="0.50"
                      min="0.50"
                      required
                      autoFocus
                      value={newFlashPrice}
                      onChange={(e) => setNewFlashPrice(e.target.value)}
                      className="w-28 px-3 py-2 rounded-xl border-2 border-amber-400 bg-amber-50/40 font-mono text-sm font-bold text-slate-900 text-right"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={Boolean(busyId)}
                    className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Ativar ({durationMinutes} min)</span>
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
