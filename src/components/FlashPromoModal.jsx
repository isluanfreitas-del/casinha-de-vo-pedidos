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
  CalendarClock,
  Play,
  CheckSquare,
  Square,
  Layers,
} from 'lucide-react';
import {
  clearProductFlashPromo,
  getActiveFlashPromo,
  getFlashPromoQueue,
  getProductCode,
  getProductCodesMap,
  saveFlashPromoQueue,
  setProductFlashPromo,
} from '../lib/store';
import { formatBRL, formatCountdownLong, formatTimeBR, getBahiaParts } from '../lib/format';
import ProductAvatar from './ProductAvatar';

const DURATION_PRESETS = [
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
  { label: '45 min', minutes: 45 },
  { label: '1 hora', minutes: 60 },
  { label: '2 horas', minutes: 120 },
  { label: '3 horas', minutes: 180 },
];

const DISCOUNT_PRESETS = [10, 15, 20, 25, 30];

export default function FlashPromoModal({ open, onClose, products, onRefresh }) {
  const [tab, setTab] = useState('now'); // 'now' | 'queue'
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [search, setSearch] = useState('');

  // Seleção múltipla (Ctrl+clique ou checkbox) + preço individual por item selecionado
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectedPrices, setSelectedPrices] = useState({});
  const [batchFixedPrice, setBatchFixedPrice] = useState('');

  // Campos para adicionar na Fila / Agendamento do dia
  const [queueTitle, setQueueTitle] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [autoActivate, setAutoActivate] = useState(true);
  const [queue, setQueue] = useState(() => getFlashPromoQueue());

  // Edição ao vivo dos itens ativos
  const [editPrices, setEditPrices] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [codesMap] = useState(() => getProductCodesMap());

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setQueue(getFlashPromoQueue());
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      document.body.style.overflow = prev;
      clearInterval(t);
    };
  }, [open]);

  const prodMap = useMemo(() => {
    const m = {};
    for (const p of products || []) m[p.id] = p;
    return m;
  }, [products]);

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
      });
  }, [products, search, codesMap]);

  if (!open) return null;

  function suggestPriceFor(prod) {
    const base = Number(prod.promo_price || prod.normal_price) || 0;
    return Math.max(0.5, Number((base * 0.85).toFixed(2))).toFixed(2);
  }

  function handleProductClick(prod, event) {
    const isMulti = Boolean(event?.ctrlKey || event?.metaKey);
    const already = selectedIds.includes(prod.id);

    if (isMulti) {
      if (already) {
        setSelectedIds((prev) => prev.filter((id) => id !== prod.id));
      } else {
        setSelectedIds((prev) => [...prev, prod.id]);
        setSelectedPrices((prev) => ({
          ...prev,
          [prod.id]: prev[prod.id] ?? suggestPriceFor(prod),
        }));
      }
      return;
    }

    // Clique simples alterna seleção sem perder os outros se já houver seleção múltipla,
    // ou substitui se só havia 1 item selecionado diferente
    if (already) {
      setSelectedIds((prev) => prev.filter((id) => id !== prod.id));
    } else if (selectedIds.length <= 1) {
      setSelectedIds([prod.id]);
      setSelectedPrices((prev) => ({
        ...prev,
        [prod.id]: prev[prod.id] ?? suggestPriceFor(prod),
      }));
    } else {
      // Quando já está selecionando vários, clique simples também soma na lista
      setSelectedIds((prev) => [...prev, prod.id]);
      setSelectedPrices((prev) => ({
        ...prev,
        [prod.id]: prev[prod.id] ?? suggestPriceFor(prod),
      }));
    }
  }

  function toggleCheckboxOnly(prod, e) {
    e.stopPropagation();
    const already = selectedIds.includes(prod.id);
    if (already) {
      setSelectedIds((prev) => prev.filter((id) => id !== prod.id));
    } else {
      setSelectedIds((prev) => [...prev, prod.id]);
      setSelectedPrices((prev) => ({
        ...prev,
        [prod.id]: prev[prod.id] ?? suggestPriceFor(prod),
      }));
    }
  }

  function applyDiscountPresetToSelected(pct) {
    const next = { ...selectedPrices };
    for (const id of selectedIds) {
      const p = prodMap[id];
      if (!p) continue;
      const base = Number(p.normal_price || p.promo_price) || 0;
      const val = Math.max(0.5, Number((base * (1 - pct / 100)).toFixed(2)));
      next[id] = val.toFixed(2);
    }
    setSelectedPrices(next);
  }

  function applyFixedPriceToSelected() {
    const val = Number(String(batchFixedPrice).replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) return;
    const next = { ...selectedPrices };
    for (const id of selectedIds) {
      next[id] = val.toFixed(2);
    }
    setSelectedPrices(next);
    setBatchFixedPrice('');
  }

  function clearSelection() {
    setSelectedIds([]);
    setBatchFixedPrice('');
  }

  async function handleActivateSelectedNow(e) {
    e?.preventDefault?.();
    if (!selectedIds.length || busyId) return;

    const existingMaxExp = activeFlashItems.reduce(
      (max, item) => Math.max(max, item.flash.expiresAt),
      0
    );
    const chosenExp = Date.now() + durationMinutes * 60 * 1000;
    const expiresAtMs =
      existingMaxExp > Date.now() + 60000 ? Math.max(existingMaxExp, chosenExp) : chosenExp;

    setBusyId('batch-now');
    try {
      for (const id of selectedIds) {
        const prod = prodMap[id];
        if (!prod) continue;
        const priceNum = Number(String(selectedPrices[id] ?? suggestPriceFor(prod)).replace(',', '.'));
        if (!Number.isFinite(priceNum) || priceNum <= 0) continue;
        await setProductFlashPromo(prod, { flashPrice: priceNum, expiresAtMs }, codesMap);
      }
      setSelectedIds([]);
      setSearch('');
      await onRefresh?.();
    } finally {
      setBusyId(null);
    }
  }

  function handleAddSelectedToQueue(e) {
    e?.preventDefault?.();
    if (!selectedIds.length) return;

    const items = selectedIds
      .map((id) => {
        const p = prodMap[id];
        if (!p) return null;
        const priceNum = Number(String(selectedPrices[id] ?? suggestPriceFor(p)).replace(',', '.'));
        if (!Number.isFinite(priceNum) || priceNum <= 0) return null;
        return {
          productId: p.id,
          name: p.name,
          flashPrice: Number(priceNum.toFixed(2)),
        };
      })
      .filter(Boolean);

    if (!items.length) return;

    const entry = {
      id: `fq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title:
        queueTitle.trim() ||
        (scheduledTime ? `Relâmpago ${scheduledTime}` : `Oferta Relâmpago (${items.length} itens)`),
      scheduledTime: scheduledTime.trim(), // ex: "07:30", "19:30" ou "" (manual)
      autoActivate: Boolean(scheduledTime.trim() && autoActivate),
      durationMinutes,
      items,
      createdAt: new Date().toISOString(),
      launchedDate: null,
      launchedAt: null,
    };

    const next = [...queue, entry];
    saveFlashPromoQueue(next);
    setQueue(next);
    setSelectedIds([]);
    setQueueTitle('');
    setScheduledTime('');
    setTab('queue');
  }

  async function handleLaunchQueuedOffer(entry) {
    if (!entry || busyId) return;
    setBusyId(entry.id);
    try {
      const expiresAtMs = Date.now() + (Number(entry.durationMinutes) || 30) * 60 * 1000;
      for (const it of entry.items || []) {
        const prod = prodMap[it.productId];
        if (!prod) continue;
        await setProductFlashPromo(
          prod,
          { flashPrice: Number(it.flashPrice), expiresAtMs },
          codesMap
        );
      }
      const { dateStr } = getBahiaParts();
      const next = queue.map((q) =>
        q.id === entry.id
          ? { ...q, launchedDate: dateStr, launchedAt: new Date().toISOString() }
          : q
      );
      saveFlashPromoQueue(next);
      setQueue(next);
      await onRefresh?.();
      setTab('now');
    } finally {
      setBusyId(null);
    }
  }

  function handleUpdateQueuedItemPrice(entryId, productId, rawVal) {
    const num = Number(String(rawVal).replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) return;
    const next = queue.map((q) => {
      if (q.id !== entryId) return q;
      return {
        ...q,
        items: q.items.map((it) =>
          it.productId === productId ? { ...it, flashPrice: Number(num.toFixed(2)) } : it
        ),
      };
    });
    saveFlashPromoQueue(next);
    setQueue(next);
  }

  function handleToggleQueueAuto(entryId) {
    const next = queue.map((q) =>
      q.id === entryId ? { ...q, autoActivate: !q.autoActivate } : q
    );
    saveFlashPromoQueue(next);
    setQueue(next);
  }

  function handleDeleteQueuedOffer(entryId) {
    const next = queue.filter((q) => q.id !== entryId);
    saveFlashPromoQueue(next);
    setQueue(next);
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
      const base = Math.max(Date.now(), ...activeFlashItems.map((i) => i.flash.expiresAt));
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
    if (!window.confirm('Encerrar todas as promoções relâmpago ativas agora?')) return;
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

  const todayStr = getBahiaParts().dateStr;
  const pendingQueueCount = queue.filter((q) => q.launchedDate !== todayStr).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-hidden overscroll-none">
      <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-fade-up">
        {/* Cabeçalho */}
        <div className="px-5 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/30 flex items-center justify-center text-amber-300">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">
                Ofertas Relâmpago — Ao Vivo & Fila do Dia
              </h2>
              <p className="text-[11px] text-slate-400">
                Segure <strong>Ctrl</strong> para selecionar vários produtos de uma vez • Ative agora ou deixe agendado na fila.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex bg-white/10 p-1 rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => setTab('now')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                  tab === 'now' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Ativas & Lançar ({activeFlashItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('queue')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                  tab === 'queue' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Fila do Dia ({pendingQueueCount})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-5">
          {/* =============================================================== */}
          {/* ABA 2: FILA E AGENDAMENTO DE OFERTAS DO DIA                     */}
          {/* =============================================================== */}
          {tab === 'queue' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <CalendarClock className="w-4 h-4 text-slate-600" />
                    <span>Fila de Ofertas Relâmpago Programadas ({queue.length})</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Deixe todas as ofertas do dia prontas aqui: ative automaticamente no horário configurado ou clique em <strong>Liberar Agora</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('now')}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Montar Nova Oferta p/ Fila</span>
                </button>
              </div>

              {queue.length === 0 ? (
                <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-300 p-8 text-center space-y-2">
                  <CalendarClock className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">
                    Nenhuma oferta na fila do dia ainda.
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Na aba <strong>Ativas & Lançar</strong>, marque os produtos (segurando <strong>Ctrl</strong>), informe o horário opcional (ex: 19:30 ou 07:30) e clique em <strong>Salvar na Fila do Dia</strong>.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {queue.map((entry) => {
                    const launchedToday = entry.launchedDate === todayStr;
                    return (
                      <div
                        key={entry.id}
                        className={`rounded-2xl border p-4 space-y-3 ${
                          launchedToday
                            ? 'bg-emerald-50/50 border-emerald-200'
                            : 'bg-white border-slate-200 shadow-2xs'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-bold text-sm text-slate-900">{entry.title}</h4>
                              <span className="text-[11px] font-mono font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md">
                                Duração: {entry.durationMinutes} min
                              </span>
                              {entry.scheduledTime ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-md">
                                  <Clock className="w-3 h-3" />
                                  Horário: {entry.scheduledTime}
                                </span>
                              ) : (
                                <span className="text-[11px] font-semibold bg-slate-100 text-slate-500 px-2 py-0.5 rounded-md">
                                  Liberação manual
                                </span>
                              )}
                              {launchedToday && (
                                <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                                  Liberada hoje às {formatTimeBR(entry.launchedAt)}
                                </span>
                              )}
                            </div>

                            {entry.scheduledTime && !launchedToday && (
                              <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(entry.autoActivate)}
                                  onChange={() => handleToggleQueueAuto(entry.id)}
                                  className="w-3.5 h-3.5 accent-slate-900"
                                />
                                <span>Ativar automaticamente às {entry.scheduledTime} (horário Bahia)</span>
                              </label>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === entry.id}
                              onClick={() => handleLaunchQueuedOffer(entry)}
                              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>{launchedToday ? 'Reativar Agora' : 'Liberar Agora'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteQueuedOffer(entry.id)}
                              className="p-2 rounded-xl bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 cursor-pointer"
                              title="Remover da fila"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {(entry.items || []).map((it) => {
                            const prod = prodMap[it.productId];
                            return (
                              <div
                                key={it.productId}
                                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200/80"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <ProductAvatar product={prod || { name: it.name }} size="xs" />
                                  <span className="text-xs font-semibold text-slate-800 truncate">
                                    {prod?.name || it.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <span className="text-[10px] font-bold text-slate-400">R$</span>
                                  <input
                                    type="number"
                                    step="0.50"
                                    min="0.50"
                                    defaultValue={Number(it.flashPrice).toFixed(2)}
                                    onBlur={(e) =>
                                      handleUpdateQueuedItemPrice(entry.id, it.productId, e.target.value)
                                    }
                                    className="w-20 px-2 py-1 rounded-lg border border-slate-200 bg-white font-mono text-xs font-bold text-right"
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* =============================================================== */}
          {/* ABA 1: ITENS ATIVOS AGORA + CRIAR / ADICIONAR COM CTRL-SELECT   */}
          {/* =============================================================== */}
          {tab === 'now' && (
            <>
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
                  <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                    Nenhum item em promoção relâmpago no momento. Selecione 1 ou vários produtos abaixo (segure <strong>Ctrl</strong>) para ativar agora ou agendar na fila do dia.
                  </div>
                ) : (
                  <div className="space-y-2">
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
                          className="rounded-2xl bg-amber-50/75 border border-amber-200 p-3 flex flex-wrap items-center justify-between gap-3"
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

              {/* MONTAR OFERTA RELÂMPAGO (SELEÇÃO MÚLTIPLA COM CTRL) */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-slate-600" />
                      <span>Selecionar Itens Relâmpago</span>
                      {selectedIds.length > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-900 text-amber-300 text-[11px] font-mono font-bold">
                          {selectedIds.length} selecionado(s)
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Segure <strong>Ctrl</strong> e clique (ou marque a caixinha) para selecionar vários itens de uma só vez.
                    </p>
                  </div>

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

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar produto por nome ou código (ex: pastel, beiju, coca, bolo)..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                    />
                  </div>
                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Limpar ({selectedIds.length})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1 select-none">
                  {candidateProducts.map((p) => {
                    const isPicked = selectedIds.includes(p.id);
                    const alreadyFlash = Boolean(getActiveFlashPromo(p, nowMs));
                    return (
                      <div
                        key={p.id}
                        onClick={(e) => handleProductClick(p, e)}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left cursor-pointer transition ${
                          isPicked
                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                            : 'bg-white border-slate-200 hover:border-slate-400 text-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={(e) => toggleCheckboxOnly(p, e)}
                            className="shrink-0 cursor-pointer"
                            title="Marcar/desmarcar este item"
                          >
                            {isPicked ? (
                              <CheckSquare className="w-4 h-4 text-amber-400" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-300" />
                            )}
                          </button>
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
                      </div>
                    );
                  })}
                </div>

                {/* Painel de Preços dos Selecionados + Ativar Agora OU Agendar na Fila */}
                {selectedIds.length > 0 && (
                  <div className="p-4 rounded-2xl bg-white border border-slate-300 space-y-4 shadow-xs">
                    {/* Ações rápidas em lote para os itens selecionados */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-600">
                          Aplicar desconto em lote:
                        </span>
                        {DISCOUNT_PRESETS.map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => applyDiscountPresetToSelected(pct)}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-mono font-bold cursor-pointer"
                          >
                            -{pct}%
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="0.50"
                          min="0.50"
                          value={batchFixedPrice}
                          onChange={(e) => setBatchFixedPrice(e.target.value)}
                          placeholder="Preço fixo"
                          className="w-24 px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono font-bold text-right"
                        />
                        <button
                          type="button"
                          onClick={applyFixedPriceToSelected}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Aplicar a todos
                        </button>
                      </div>
                    </div>

                    {/* Lista editável de cada item selecionado */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                      {selectedIds.map((id) => {
                        const p = prodMap[id];
                        if (!p) return null;
                        return (
                          <div
                            key={id}
                            className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{p.name}</p>
                              <p className="text-[10px] font-mono text-slate-500">
                                Orig {formatBRL(p.normal_price)} • Desc {formatBRL(p.promo_price)}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[10px] font-bold text-amber-800">R$</span>
                              <input
                                type="number"
                                step="0.50"
                                min="0.50"
                                value={selectedPrices[id] ?? suggestPriceFor(p)}
                                onChange={(e) =>
                                  setSelectedPrices((prev) => ({
                                    ...prev,
                                    [id]: e.target.value,
                                  }))
                                }
                                className="w-20 px-2 py-1 rounded-lg border-2 border-amber-400 bg-amber-50/40 font-mono text-xs font-bold text-right"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Agendamento opcional p/ Fila do Dia + Botões de Ação */}
                    <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                      <div className="md:col-span-4">
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                          Nome da oferta (opcional p/ fila)
                        </label>
                        <input
                          type="text"
                          value={queueTitle}
                          onChange={(e) => setQueueTitle(e.target.value)}
                          placeholder="Ex: Relâmpago Pastéis 19h30"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                          Horário na fila (ex: 07:30 / 19:30)
                        </label>
                        <input
                          type="time"
                          value={scheduledTime}
                          onChange={(e) => setScheduledTime(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                        />
                      </div>
                      <div className="md:col-span-5 flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={handleAddSelectedToQueue}
                          className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <CalendarClock className="w-4 h-4" />
                          <span>Salvar na Fila do Dia</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyId)}
                          onClick={handleActivateSelectedNow}
                          className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Zap className="w-4 h-4 fill-current" />
                          <span>
                            Ativar {selectedIds.length}{' '}
                            {selectedIds.length === 1 ? 'item' : 'itens'} ({durationMinutes}m)
                          </span>
                        </button>
                      </div>
                    </div>

                    {scheduledTime && (
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoActivate}
                          onChange={(e) => setAutoActivate(e.target.checked)}
                          className="w-4 h-4 accent-slate-900"
                        />
                        <span>
                          Ativar automaticamente às <strong>{scheduledTime}</strong> (quando salvar na fila)
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
