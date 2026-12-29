import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Plus, Minus, Printer, Store, AlertCircle, Search, Banknote } from 'lucide-react';
import { createOrderAtomic } from '../lib/store';
import { formatBRL, getPromoStatus } from '../lib/format';

const PAYMENT_OPTIONS = [
  { id: 'pix', label: 'Pix' },
  { id: 'dinheiro', label: 'Dinheiro' },
  { id: 'debito', label: 'Débito' },
  { id: 'credito', label: 'Crédito' },
];

export default function PosSaleModal({
  open,
  onClose,
  products,
  pools,
  settings,
  onCreatedAndPrint,
}) {
  const [selectedCat, setSelectedCat] = useState('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState({});
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('dinheiro');
  const [cashReceived, setCashReceived] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [flavorPickProd, setFlavorPickProd] = useState(null);

  const searchInputRef = useRef(null);
  const cashInputRef = useRef(null);

  const promo = useMemo(() => getPromoStatus(settings), [settings, open]);
  const activeProducts = useMemo(() => products.filter((p) => p.is_active), [products]);
  const categories = useMemo(() => {
    const cats = [];
    for (const p of activeProducts) {
      if (!cats.includes(p.category)) cats.push(p.category);
    }
    return ['Todos', ...cats];
  }, [activeProducts]);

  const poolMap = useMemo(() => {
    const m = {};
    for (const pl of pools) m[pl.id] = pl;
    return m;
  }, [pools]);

  const prodMap = useMemo(() => {
    const m = {};
    for (const p of products) m[p.id] = p;
    return m;
  }, [products]);

  const poolUsed = useMemo(() => {
    const m = {};
    for (const entry of Object.values(cart)) {
      const p = prodMap[entry.productId];
      if (p?.stock_mode === 'shared' && p.stock_pool_id) {
        m[p.stock_pool_id] = (m[p.stock_pool_id] || 0) + entry.qty;
      }
    }
    return m;
  }, [cart, prodMap]);

  const prodUsed = useMemo(() => {
    const m = {};
    for (const entry of Object.values(cart)) {
      m[entry.productId] = (m[entry.productId] || 0) + entry.qty;
    }
    return m;
  }, [cart]);

  const cartItems = useMemo(
    () =>
      Object.entries(cart)
        .map(([key, entry]) => {
          const p = prodMap[entry.productId];
          if (!p) return null;
          const unitPrice = promo.active ? Number(p.promo_price) : Number(p.normal_price);
          return { key, ...entry, product: p, unitPrice, lineTotal: unitPrice * entry.qty };
        })
        .filter(Boolean),
    [cart, prodMap, promo.active]
  );

  const total = useMemo(
    () => cartItems.reduce((s, i) => s + i.lineTotal, 0),
    [cartItems]
  );

  const numericCashReceived = useMemo(() => {
    const normalized = String(cashReceived || '').replace(',', '.').trim();
    if (!normalized) return null;
    const val = Number(normalized);
    return Number.isFinite(val) ? val : null;
  }, [cashReceived]);

  const changeDue = useMemo(() => {
    if (paymentMethod !== 'dinheiro' || numericCashReceived === null) return null;
    return numericCashReceived - total;
  }, [paymentMethod, numericCashReceived, total]);

  const handleFinishRef = useRef(null);

  async function handleFinish(shouldPrint) {
    if (submitting || cartItems.length === 0) return;
    if (paymentMethod === 'dinheiro' && numericCashReceived !== null && numericCashReceived < total) {
      setError(`Valor recebido (${formatBRL(numericCashReceived)}) é menor que o total (${formatBRL(total)}).`);
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      let finalNotes = notes.trim();
      if (paymentMethod === 'dinheiro' && numericCashReceived !== null && numericCashReceived > 0) {
        const cashTag = `Dinheiro recebido: ${formatBRL(numericCashReceived)} | Troco: ${formatBRL(Math.max(0, numericCashReceived - total))}`;
        finalNotes = finalNotes ? `${finalNotes} — ${cashTag}` : cashTag;
      }

      const order = await createOrderAtomic({
        idempotencyKey: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        customerName: customerName.trim() || 'Cliente Balcão',
        customerWhatsapp: '',
        notes: finalNotes,
        origin: 'balcao',
        paymentMethod,
        items: cartItems.map((i) => ({
          product_id: i.productId,
          flavor: i.flavor,
          qty: i.qty,
        })),
      });
      setCart({});
      setCustomerName('');
      setCashReceived('');
      setNotes('');
      setSearchQuery('');
      onClose();
      onCreatedAndPrint?.(order, shouldPrint);
    } catch (err) {
      setError(err.message || 'Erro ao registrar venda no balcão.');
    } finally {
      setSubmitting(false);
    }
  }

  handleFinishRef.current = handleFinish;

  // Atalhos padrão Consumer dentro do PDV (F3 busca, F4 alterna pagamento, F5 dinheiro/troco, F6 finalizar e imprimir, F7 salvar s/ imprimir, Esc fechar)
  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'F3') {
        e.preventDefault();
        e.stopPropagation();
        searchInputRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        e.stopPropagation();
        setPaymentMethod((cur) => {
          const idx = PAYMENT_OPTIONS.findIndex((o) => o.id === cur);
          return PAYMENT_OPTIONS[(idx + 1) % PAYMENT_OPTIONS.length].id;
        });
      } else if (e.key === 'F5') {
        e.preventDefault();
        e.stopPropagation();
        setPaymentMethod('dinheiro');
        setTimeout(() => cashInputRef.current?.focus(), 40);
      } else if (e.key === 'F6') {
        e.preventDefault();
        e.stopPropagation();
        handleFinishRef.current?.(true);
      } else if (e.key === 'F7') {
        e.preventDefault();
        e.stopPropagation();
        handleFinishRef.current?.(false);
      }
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  function getStock(p) {
    if (!p.is_available) return 0;
    if (p.stock_mode === 'manual') return 999;
    if (p.stock_mode === 'shared' && p.stock_pool_id) {
      return Number(poolMap[p.stock_pool_id]?.stock_qty) || 0;
    }
    return Number(p.stock_qty) || 0;
  }

  function canAdd(p) {
    if (!p.is_available) return false;
    if (p.stock_mode === 'manual') return true;
    if (p.stock_mode === 'shared' && p.stock_pool_id) {
      return (poolUsed[p.stock_pool_id] || 0) < (Number(poolMap[p.stock_pool_id]?.stock_qty) || 0);
    }
    return (prodUsed[p.id] || 0) < (Number(p.stock_qty) || 0);
  }

  function addItem(p, delta, flavor = '') {
    if (delta > 0 && !canAdd(p)) return;
    const key = `${p.id}::${flavor}`;
    setCart((prev) => {
      const next = (prev[key]?.qty || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return { ...prev, [key]: { productId: p.id, flavor, qty: next } };
    });
  }

  const filtered = activeProducts.filter((p) => {
    const matchCat = selectedCat === 'Todos' || p.category === selectedCat;
    const q = searchQuery.trim().toLowerCase();
    const matchSearch = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-[#FFFDF9] w-full max-w-5xl max-h-[94vh] rounded-3xl shadow-2xl border border-[#E5D3BE] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 bg-[#3A2218] text-[#FFF8EF] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Store className="w-5 h-5 text-[#F4B942]" />
            <div>
              <h2 className="font-display text-lg font-bold leading-tight">
                PDV — Venda Presencial (Balcão)
              </h2>
              <p className="text-[11px] text-[#FCE4C4]/80">
                Atalhos: <strong>F3</strong> Buscar • <strong>F4</strong> Trocar Pagamento •{' '}
                <strong>F5</strong> Dinheiro/Troco • <strong>F6</strong> Imprimir •{' '}
                <strong>F7</strong> Salvar s/ imprimir
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo em 2 colunas */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Esquerda: Busca + Categorias + Produtos */}
          <div className="lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-r border-[#EBDCCB] overflow-hidden">
            <div className="p-3 border-b border-[#F1E4D5] space-y-2 bg-[#FBF3E7]">
              <div className="relative">
                <Search className="w-4 h-4 text-[#9C8272] absolute left-3 top-2.5" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar produto rápido (F3)..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#DFCBB4] bg-white text-xs font-semibold focus:outline-none focus:border-[#9B2B1B]"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCat(cat)}
                    className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer ${
                      selectedCat === cat
                        ? 'bg-[#9B2B1B] text-white'
                        : 'bg-white text-[#5C3D2E] border border-[#E5D3BE]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {filtered.map((p) => {
                const stock = getStock(p);
                const disabled = stock <= 0 || !canAdd(p);
                const price = promo.active ? Number(p.promo_price) : Number(p.normal_price);
                const inCart = prodUsed[p.id] || 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (p.flavors?.length > 0) setFlavorPickProd(p);
                      else addItem(p, 1, '');
                    }}
                    className={`relative text-left p-3 rounded-2xl border transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      inCart > 0
                        ? 'bg-[#FFF4E4] border-[#F28C28] ring-1 ring-[#F28C28]'
                        : 'bg-white border-[#EBDCCB] hover:border-[#9B2B1B]'
                    }`}
                  >
                    {inCart > 0 && (
                      <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#9B2B1B] text-white text-xs font-extrabold flex items-center justify-center shadow">
                        {inCart}
                      </span>
                    )}
                    <div className="text-xl mb-1">{p.emoji}</div>
                    <div className="font-bold text-xs text-[#3A2218] leading-snug line-clamp-2">
                      {p.name}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="font-extrabold text-xs text-[#9B2B1B]">
                        {formatBRL(price)}
                      </span>
                      <span className="text-[10px] font-bold text-[#7A5948]">
                        {p.stock_mode === 'manual' ? 'Livre' : `${stock} un.`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direita: Resumo + Pagamento + Calculadora de Troco */}
          <div className="lg:col-span-5 flex flex-col bg-[#FFFBF5] overflow-y-auto p-4 space-y-3.5">
            <div className="grid grid-cols-1 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-[#5C3D2E] mb-1">
                  Nome do cliente (opcional)
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ex: Pedro (ou deixe em branco)"
                  className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] bg-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#5C3D2E] mb-1">
                  Forma de pagamento (F5 Dinheiro • F4 Alternar)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {PAYMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(opt.id);
                        if (opt.id === 'dinheiro') {
                          setTimeout(() => cashInputRef.current?.focus(), 40);
                        }
                      }}
                      className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                        paymentMethod === opt.id
                          ? 'bg-[#9B2B1B] text-white border-[#9B2B1B]'
                          : 'bg-white text-[#5C3D2E] border-[#DFCBB4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* CALCULADORA DE TROCO (QUANDO PAGAR EM DINHEIRO) */}
              {paymentMethod === 'dinheiro' && (
                <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                      <Banknote className="w-4 h-4 text-emerald-700" />
                      <span>Valor recebido (R$)</span>
                    </label>
                    <input
                      ref={cashInputRef}
                      type="number"
                      step="0.50"
                      min="0"
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      placeholder={total > 0 ? total.toFixed(2) : '0,00'}
                      className="w-28 px-3 py-1.5 rounded-xl border border-emerald-400 bg-white text-right font-mono font-extrabold text-base text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  {/* Botões rápidos de cédula */}
                  <div className="flex flex-wrap gap-1.5">
                    {total > 0 && (
                      <button
                        type="button"
                        onClick={() => setCashReceived(total.toFixed(2))}
                        className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                      >
                        Exato
                      </button>
                    )}
                    {[10, 20, 50, 100].map((bill) => (
                      <button
                        key={bill}
                        type="button"
                        onClick={() => setCashReceived(String(bill))}
                        className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                      >
                        R$ {bill}
                      </button>
                    ))}
                    {cashReceived && (
                      <button
                        type="button"
                        onClick={() => setCashReceived('')}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold text-emerald-800 underline cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </div>

                  {/* Resultado do troco */}
                  {changeDue !== null && total > 0 && (
                    <div
                      className={`rounded-xl px-3 py-2 flex items-center justify-between font-extrabold ${
                        changeDue < 0
                          ? 'bg-red-100 text-red-800'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      <span className="text-xs uppercase tracking-wide">
                        {changeDue < 0 ? 'Falta receber:' : 'Troco a devolver:'}
                      </span>
                      <span className="text-lg font-mono">
                        {formatBRL(Math.abs(changeDue))}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#5C3D2E] mb-1">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Sem milho, para viagem..."
                  className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] bg-white text-sm"
                />
              </div>
            </div>

            {/* Itens selecionados */}
            <div className="flex-1 space-y-1.5 min-h-[100px]">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#7A5948]">
                Itens da venda ({cartItems.reduce((s, i) => s + i.qty, 0)})
              </p>
              {cartItems.length === 0 ? (
                <p className="text-xs text-[#9C8272] py-5 text-center border border-dashed border-[#E5D3BE] rounded-xl">
                  Clique nos produtos à esquerda para adicionar
                </p>
              ) : (
                cartItems.map((i) => (
                  <div
                    key={i.key}
                    className="flex items-center justify-between gap-2 bg-white border border-[#EBDCCB] rounded-xl px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#3A2218] truncate">
                        {i.product.name}
                        {i.flavor ? ` (${i.flavor})` : ''}
                      </p>
                      <p className="text-[11px] font-bold text-[#9B2B1B]">
                        {formatBRL(i.lineTotal)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => addItem(i.product, -1, i.flavor)}
                        className="w-7 h-7 rounded-lg bg-[#FBF3E7] text-[#9B2B1B] flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-5 text-center font-extrabold text-xs">{i.qty}</span>
                      <button
                        type="button"
                        onClick={() => addItem(i.product, 1, i.flavor)}
                        disabled={!canAdd(i.product)}
                        className="w-7 h-7 rounded-lg bg-[#9B2B1B] disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="pt-3 border-t border-[#EBDCCB] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[#5C3D2E]">Total</span>
                <span className="font-display text-2xl font-extrabold text-[#9B2B1B]">
                  {formatBRL(total)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting || cartItems.length === 0}
                  onClick={() => handleFinish(true)}
                  className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{submitting ? 'Salvando...' : 'Finalizar e Imprimir (F6)'}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || cartItems.length === 0}
                  onClick={() => handleFinish(false)}
                  className="py-3 px-4 rounded-xl bg-[#3A2218] hover:bg-[#27150E] disabled:opacity-45 text-white font-bold text-xs cursor-pointer"
                >
                  Salvar s/ imprimir (F7)
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Submodal rápido de sabor */}
      {flavorPickProd && (
        <div className="fixed inset-0 z-60 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-4 max-w-xs w-full space-y-3 shadow-2xl">
            <h3 className="font-bold text-sm text-[#3A2218]">
              Sabor — {flavorPickProd.name}
            </h3>
            <div className="grid grid-cols-1 gap-2">
              {flavorPickProd.flavors.map((flv) => (
                <button
                  key={flv}
                  type="button"
                  onClick={() => {
                    addItem(flavorPickProd, 1, flv);
                    setFlavorPickProd(null);
                  }}
                  className="py-2.5 px-3 rounded-xl border border-[#E5D3BE] hover:bg-[#FFF4E4] hover:border-[#F28C28] text-left font-bold text-sm cursor-pointer"
                >
                  {flv}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setFlavorPickProd(null)}
              className="w-full py-2 text-xs font-bold text-[#7A5948] cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
