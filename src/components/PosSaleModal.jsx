import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Plus,
  Minus,
  Printer,
  AlertCircle,
  Search,
  Banknote,
  User,
  Clock,
  Trash2,
  ArrowLeft,
  LayoutGrid,
  Check,
  Percent,
} from 'lucide-react';
import {
  applyOrderAdjustment,
  createOrderAtomic,
  getProductCode,
  getProductCodesMap,
} from '../lib/store';
import { formatBRL, formatTimeBR, getPromoStatus } from '../lib/format';

const PAYMENT_OPTIONS = [
  { id: 'dinheiro', key: 'A', label: 'A - Dinheiro' },
  { id: 'pix', key: 'P', label: 'P - Pix' },
  { id: 'credito', key: 'C', label: 'C - Crédito' },
  { id: 'debito', key: 'B', label: 'B - Débito' },
];

export default function PosSaleModal({
  open,
  onClose,
  products,
  pools,
  settings,
  onCreatedAndPrint,
}) {
  // Modo de visualização: 'consumer' (tela Pedido no Caixa limpa + busca por código) ou 'browse' (grade visual + Produtos)
  const [viewMode, setViewMode] = useState('consumer'); // consumer | browse | payment
  const [selectedCat, setSelectedCat] = useState('Todos');
  const [codeQuery, setCodeQuery] = useState('');
  const [quickQty, setQuickQty] = useState(1);
  const [quickFlavor, setQuickFlavor] = useState('');

  const [cart, setCart] = useState({});
  const [customerName, setCustomerName] = useState('');
  const [showCustomerInput, setShowCustomerInput] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('dinheiro');
  const [cashReceived, setCashReceived] = useState('');
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [discountReais, setDiscountReais] = useState('');
  const [discountPercent, setDiscountPercent] = useState('');
  const [extraFeeReais, setExtraFeeReais] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [flavorPickProd, setFlavorPickProd] = useState(null);
  const [openedAt] = useState(() => new Date().toISOString());
  const [codesMap, setCodesMap] = useState(() => getProductCodesMap());

  const codeInputRef = useRef(null);
  const cashInputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    // Trava o scroll da página de trás enquanto o modal PDV estiver aberto
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    setCodesMap(getProductCodesMap());
    setViewMode('consumer');
    setCodeQuery('');
    setQuickQty(1);
    setQuickFlavor('');
    setShowDiscountModal(false);
    setDiscountReais('');
    setDiscountPercent('');
    setExtraFeeReais('');
    setError('');
    setTimeout(() => codeInputRef.current?.focus(), 60);

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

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
          return {
            key,
            ...entry,
            code: getProductCode(p, codesMap),
            product: p,
            unitPrice,
            lineTotal: unitPrice * entry.qty,
          };
        })
        .filter(Boolean),
    [cart, prodMap, promo.active, codesMap]
  );

  const itemsSubtotal = useMemo(
    () => cartItems.reduce((s, i) => s + i.lineTotal, 0),
    [cartItems]
  );

  const appliedDiscount = useMemo(() => {
    const r = Math.max(0, Number(String(discountReais).replace(',', '.')) || 0);
    const p = Math.max(0, Number(String(discountPercent).replace(',', '.')) || 0);
    const byPct = p > 0 ? (itemsSubtotal * p) / 100 : 0;
    return Math.min(itemsSubtotal, r + byPct);
  }, [discountReais, discountPercent, itemsSubtotal]);

  const appliedFee = useMemo(
    () => Math.max(0, Number(String(extraFeeReais).replace(',', '.')) || 0),
    [extraFeeReais]
  );

  const total = useMemo(
    () => Math.max(0, itemsSubtotal - appliedDiscount + appliedFee),
    [itemsSubtotal, appliedDiscount, appliedFee]
  );

  // Busca inteligente por código personalizado (ex: "3", "11z", "22") OU nome do produto
  const searchResult = useMemo(() => {
    const q = codeQuery.trim().toLowerCase();
    if (!q) return { exact: null, matches: [] };

    // 1. Correspondência exata de código (prioridade máxima — igual ao Consumer!)
    const exactCode = activeProducts.find(
      (p) => getProductCode(p, codesMap).toLowerCase() === q
    );
    if (exactCode) {
      return { exact: exactCode, matches: [exactCode] };
    }

    // 2. Correspondência parcial por código ou nome
    const matches = activeProducts.filter((p) => {
      const code = getProductCode(p, codesMap).toLowerCase();
      return code.startsWith(q) || p.name.toLowerCase().includes(q);
    });

    return {
      exact: matches.length === 1 ? matches[0] : null,
      matches: matches.slice(0, 8),
    };
  }, [codeQuery, activeProducts, codesMap]);

  // Sempre reseta quantidade/sabor ao mudar o item encontrado
  useEffect(() => {
    setQuickQty(1);
    if (searchResult.exact?.flavors?.length > 0) {
      setQuickFlavor(searchResult.exact.flavors[0]);
    } else {
      setQuickFlavor('');
    }
  }, [searchResult.exact?.id]);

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

  function getStock(p) {
    if (!p.is_available) return 0;
    if (p.stock_mode === 'manual') return 999;
    if (p.stock_mode === 'shared' && p.stock_pool_id) {
      return Number(poolMap[p.stock_pool_id]?.stock_qty) || 0;
    }
    return Number(p.stock_qty) || 0;
  }

  function getRemainingForCart(p) {
    if (!p.is_available) return 0;
    if (p.stock_mode === 'manual') return 999;
    if (p.stock_mode === 'shared' && p.stock_pool_id) {
      const totalPool = Number(poolMap[p.stock_pool_id]?.stock_qty) || 0;
      return Math.max(0, totalPool - (poolUsed[p.stock_pool_id] || 0));
    }
    return Math.max(0, (Number(p.stock_qty) || 0) - (prodUsed[p.id] || 0));
  }

  function canAdd(p, qtyToAdd = 1) {
    return getRemainingForCart(p) >= qtyToAdd;
  }

  function addItem(p, delta, flavor = '') {
    if (delta > 0 && !canAdd(p, delta)) {
      setError(`Estoque insuficiente para ${p.name} (disponível: ${getRemainingForCart(p)}).`);
      return false;
    }
    setError('');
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
    return true;
  }

  function handleQuickAdd(prod, qty = quickQty, flavor = quickFlavor) {
    if (!prod) return;
    const chosenFlavor = prod.flavors?.length > 0 ? flavor || prod.flavors[0] : '';
    const ok = addItem(prod, qty, chosenFlavor);
    if (ok) {
      setCodeQuery('');
      setQuickQty(1);
      setTimeout(() => codeInputRef.current?.focus(), 30);
    }
  }

  const handleFinishRef = useRef(null);

  async function handleFinish(shouldPrint) {
    if (submitting || cartItems.length === 0) return;
    if (paymentMethod === 'dinheiro' && numericCashReceived !== null && numericCashReceived < total) {
      setError(
        `Valor recebido (${formatBRL(numericCashReceived)}) é menor que o total (${formatBRL(total)}).`
      );
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      let finalNotes = notes.trim();
      if (paymentMethod === 'dinheiro' && numericCashReceived !== null && numericCashReceived > 0) {
        const cashTag = `Dinheiro recebido: ${formatBRL(numericCashReceived)} | Troco: ${formatBRL(
          Math.max(0, numericCashReceived - total)
        )}`;
        finalNotes = finalNotes ? `${finalNotes} — ${cashTag}` : cashTag;
      }

      let order = await createOrderAtomic({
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

      if (appliedDiscount > 0 || appliedFee > 0) {
        const adjParts = [];
        if (appliedDiscount > 0) adjParts.push(`Desconto: -${formatBRL(appliedDiscount)}`);
        if (appliedFee > 0) adjParts.push(`Taxa: +${formatBRL(appliedFee)}`);
        const adjusted = await applyOrderAdjustment(order.id, {
          discount: appliedDiscount,
          fee: appliedFee,
          note: adjParts.join(' • '),
        });
        if (adjusted) order = adjusted;
      }

      setCart({});
      setCustomerName('');
      setShowCustomerInput(false);
      setCashReceived('');
      setDiscountReais('');
      setDiscountPercent('');
      setExtraFeeReais('');
      setShowDiscountModal(false);
      setNotes('');
      setCodeQuery('');
      onClose();
      onCreatedAndPrint?.(order, shouldPrint);
    } catch (err) {
      setError(err.message || 'Erro ao registrar venda no balcão.');
    } finally {
      setSubmitting(false);
    }
  }

  handleFinishRef.current = handleFinish;

  // Atalhos padrão Consumer dentro do PDV (incluindo A/P/C/B e F10 na tela de pagamento!)
  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      const tag = e.target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (showDiscountModal) {
          setShowDiscountModal(false);
          return;
        }
        if (codeQuery) {
          setCodeQuery('');
          return;
        }
        if (viewMode !== 'consumer') {
          setViewMode('consumer');
          setTimeout(() => codeInputRef.current?.focus(), 40);
          return;
        }
        onClose();
        return;
      }

      if (e.key === 'F10' && cartItems.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        setShowDiscountModal((v) => !v);
        return;
      }

      // Na tela de pagamento: atalhos de letra igual Consumer (A=Dinheiro, P=Pix, C=Crédito, B=Débito)
      if (viewMode === 'payment' && !typing && !showDiscountModal) {
        const lower = e.key.toLowerCase();
        if (lower === 'a') {
          e.preventDefault();
          setPaymentMethod('dinheiro');
          setTimeout(() => cashInputRef.current?.focus(), 40);
          return;
        }
        if (lower === 'p') {
          e.preventDefault();
          setPaymentMethod('pix');
          return;
        }
        if (lower === 'c') {
          e.preventDefault();
          setPaymentMethod('credito');
          return;
        }
        if (lower === 'b') {
          e.preventDefault();
          setPaymentMethod('debito');
          return;
        }
      }

      if (e.key === 'F3') {
        e.preventDefault();
        e.stopPropagation();
        setViewMode((v) => (v === 'browse' ? 'consumer' : 'browse'));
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
        if (cartItems.length > 0) {
          setViewMode('payment');
          setPaymentMethod('dinheiro');
          setTimeout(() => cashInputRef.current?.focus(), 50);
        }
      } else if (e.key === 'F6') {
        e.preventDefault();
        e.stopPropagation();
        if (cartItems.length > 0) {
          handleFinishRef.current?.(true);
        }
      } else if (e.key === 'F7') {
        e.preventDefault();
        e.stopPropagation();
        if (cartItems.length > 0) {
          handleFinishRef.current?.(false);
        }
      }
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose, codeQuery, viewMode, cartItems.length, showDiscountModal]);

  if (!open) return null;

  const filteredBrowse = activeProducts.filter((p) => {
    const matchCat = selectedCat === 'Todos' || p.category === selectedCat;
    const q = codeQuery.trim().toLowerCase();
    const code = getProductCode(p, codesMap).toLowerCase();
    const matchSearch =
      !q || code.includes(q) || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3 overflow-hidden overscroll-none">
      <div className="bg-white w-full max-w-4xl h-[92vh] max-h-[760px] rounded-2xl shadow-2xl border border-[#D8C5B0] flex flex-col overflow-hidden animate-fade-up">
        {/* Barra de título estilo Consumer ("Pedido no Caixa") */}
        <div className="px-4 py-2.5 bg-[#2B2B2B] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-sm font-bold">
            <span>Pedido no Caixa</span>
            <span className="text-[11px] font-normal text-stone-300 hidden sm:inline">
              • {promo.active ? 'Preço promocional ativo' : 'Preço normal'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-barra superior (Badge Em Aberto | Campo Lupa Código | + Produtos) — IGUAL FOTO 2/3 */}
        <div className="px-4 py-3 bg-[#F7F7F7] border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 shrink-0 relative">
          <div className="flex items-center gap-3">
            <span className="px-4 py-1.5 rounded bg-[#1E8E4E] text-white font-extrabold text-xs tracking-wide">
              Em Aberto
            </span>
            <span className="font-bold text-base text-stone-800">
              Venda Balcão
            </span>
          </div>

          {/* Campo de Código / Busca + Botão "+ Produtos" */}
          <div className="flex items-center gap-2 flex-1 justify-end max-w-md relative">
            <div className="relative flex-1 max-w-[230px]">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                ref={codeInputRef}
                type="text"
                value={codeQuery}
                onChange={(e) => {
                  setCodeQuery(e.target.value);
                  if (viewMode === 'payment') setViewMode('consumer');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && viewMode === 'consumer') {
                    e.preventDefault();
                    if (searchResult.exact) {
                      handleQuickAdd(searchResult.exact, quickQty, quickFlavor);
                    } else if (searchResult.matches.length > 0) {
                      handleQuickAdd(searchResult.matches[0], 1, '');
                    }
                  }
                }}
                placeholder="Código (ex: 3, 11z) ou nome"
                className="w-full pl-9 pr-7 py-2 rounded-lg border border-stone-300 bg-white text-sm font-bold text-stone-900 focus:outline-none focus:border-[#1E8E4E] focus:ring-2 focus:ring-[#1E8E4E]/20"
              />
              {codeQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setCodeQuery('');
                    codeInputRef.current?.focus();
                  }}
                  className="absolute right-2 top-2.5 text-stone-400 hover:text-stone-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {/* POPUP FLUTUANTE DE PRODUTO ENCONTRADO POR CÓDIGO — IGUAL FOTO 3 DO CONSUMER! */}
              {viewMode === 'consumer' && codeQuery.trim() && (
                <div className="absolute right-0 top-12 z-40 w-80 bg-white rounded-xl shadow-2xl border border-stone-300 p-4 animate-fade-up">
                  <div className="flex justify-end -mt-1 -mr-1 mb-1">
                    <button
                      type="button"
                      onClick={() => setCodeQuery('')}
                      className="w-6 h-6 rounded bg-[#D9303E] text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {searchResult.exact ? (
                    (() => {
                      const prod = searchResult.exact;
                      const price = promo.active
                        ? Number(prod.promo_price)
                        : Number(prod.normal_price);
                      const rem = getRemainingForCart(prod);
                      const code = getProductCode(prod, codesMap);
                      return (
                        <div className="text-center space-y-3">
                          <div>
                            {code && (
                              <span className="inline-block font-mono text-xs font-extrabold bg-stone-800 text-[#F4B942] px-2 py-0.5 rounded mb-1">
                                Cód {code}
                              </span>
                            )}
                            <p className="font-extrabold text-sm text-stone-900 uppercase">
                              {prod.name} — {formatBRL(price)}
                            </p>
                            <p className="text-[11px] text-stone-500 mt-0.5">
                              {prod.stock_mode === 'manual'
                                ? 'Disponível'
                                : rem > 0
                                ? `${rem} unidade(s) no estoque`
                                : '🔴 ESGOTADO'}
                            </p>
                          </div>

                          {/* Controle - 1 + igual Consumer */}
                          <div className="flex items-center justify-center gap-3">
                            <button
                              type="button"
                              onClick={() => setQuickQty((q) => Math.max(1, q - 1))}
                              className="w-9 h-9 rounded-full bg-sky-100 hover:bg-sky-200 text-sky-700 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={Math.max(1, rem)}
                              value={quickQty}
                              onChange={(e) =>
                                setQuickQty(Math.max(1, parseInt(e.target.value, 10) || 1))
                              }
                              className="w-16 text-center py-1.5 border border-stone-300 rounded-lg font-extrabold text-base"
                            />
                            <button
                              type="button"
                              onClick={() => setQuickQty((q) => Math.min(Math.max(1, rem), q + 1))}
                              className="w-9 h-9 rounded-full bg-sky-100 hover:bg-sky-200 text-sky-700 flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Sabores se houver (ex: Suco Natural código 6) */}
                          {prod.flavors?.length > 0 && (
                            <div className="flex flex-wrap justify-center gap-1.5">
                              {prod.flavors.map((flv) => (
                                <button
                                  key={flv}
                                  type="button"
                                  onClick={() => setQuickFlavor(flv)}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                                    quickFlavor === flv
                                      ? 'bg-[#9B2B1B] text-white border-[#9B2B1B]'
                                      : 'bg-stone-50 text-stone-700 border-stone-300'
                                  }`}
                                >
                                  {flv}
                                </button>
                              ))}
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={rem <= 0}
                            onClick={() => handleQuickAdd(prod, quickQty, quickFlavor)}
                            className="w-full py-2.5 rounded-lg border-2 border-stone-300 hover:border-[#1E8E4E] hover:bg-emerald-50 disabled:opacity-45 font-extrabold text-sm text-stone-800 flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Adicionar (Enter)</span>
                          </button>
                        </div>
                      );
                    })()
                  ) : searchResult.matches.length > 0 ? (
                    <div className="divide-y divide-stone-100 max-h-64 overflow-y-auto">
                      {searchResult.matches.map((prod) => {
                        const price = promo.active
                          ? Number(prod.promo_price)
                          : Number(prod.normal_price);
                        const code = getProductCode(prod, codesMap);
                        return (
                          <button
                            key={prod.id}
                            type="button"
                            onClick={() => handleQuickAdd(prod, 1, '')}
                            className="w-full py-2 px-2 hover:bg-emerald-50 text-left flex items-center justify-between gap-2 text-xs cursor-pointer rounded"
                          >
                            <span className="font-bold text-stone-800 truncate">
                              {code && (
                                <strong className="font-mono text-[#9B2B1B] mr-1.5">
                                  [{code}]
                                </strong>
                              )}
                              {prod.name}
                            </span>
                            <span className="font-extrabold text-emerald-700 shrink-0">
                              {formatBRL(price)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-stone-500 text-center py-3">
                      Nenhum produto encontrado para "{codeQuery}".
                    </p>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'browse' ? 'consumer' : 'browse'))}
              className={`px-3.5 py-2 rounded-lg text-xs font-extrabold flex items-center gap-1.5 border cursor-pointer transition ${
                viewMode === 'browse'
                  ? 'bg-[#9B2B1B] text-white border-[#9B2B1B]'
                  : 'bg-white hover:bg-stone-100 text-stone-800 border-stone-300'
              }`}
              title="Abrir/fechar grade visual de produtos (F3)"
            >
              {viewMode === 'browse' ? (
                <>
                  <ArrowLeft className="w-4 h-4" />
                  <span>Voltar à Comanda</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Produtos (F3)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* CORPO PRINCIPAL (min-h-0 impede que o rodapé seja empurrado para fora da tela!) */}
        <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Coluna Esquerda (scroll interno independente + overscroll-contain) */}
          <aside className="md:col-span-4 lg:col-span-3 min-h-0 overflow-y-auto overscroll-contain bg-[#F4F4F4] border-b md:border-b-0 md:border-r border-stone-200 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <div className="text-xs text-stone-600 space-y-1">
                <p className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-stone-500" />
                  <span>
                    Iniciado às <strong>{formatTimeBR(openedAt)}</strong>
                  </span>
                </p>
                <p className="text-[11px] font-bold text-stone-700 uppercase">
                  {settings?.store_name || 'CASINHA DE VÓ'}
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">
                  Observação do pedido:
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Anotar observação..."
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs resize-none focus:outline-none focus:border-[#1E8E4E]"
                />
              </div>

              <div>
                {showCustomerInput || customerName ? (
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      Cliente vinculado:
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Nome do cliente..."
                      className="w-full px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-bold focus:outline-none focus:border-[#1E8E4E]"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowCustomerInput(true)}
                    className="w-full py-2 px-3 rounded-lg hover:bg-stone-200/70 text-stone-700 text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <User className="w-4 h-4 text-stone-500" />
                    <span>Vincular Cliente</span>
                  </button>
                )}
              </div>

              {/* Atalho rápido de códigos mais usados (cola discreta) */}
              <div className="hidden md:block pt-2 border-t border-stone-200">
                <p className="text-[10px] font-extrabold uppercase text-stone-500 mb-1.5">
                  Códigos rápidos cadastrados
                </p>
                <div className="space-y-0.5 max-h-44 overflow-y-auto text-[11px] text-stone-600">
                  {activeProducts
                    .filter((p) => getProductCode(p, codesMap))
                    .map((p) => {
                      const c = getProductCode(p, codesMap);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleQuickAdd(p, 1, '')}
                          className="w-full text-left px-1.5 py-0.5 rounded hover:bg-stone-200/80 flex items-center gap-1.5 truncate cursor-pointer"
                        >
                          <span className="font-mono font-extrabold text-[#9B2B1B] min-w-[28px]">
                            {c}-
                          </span>
                          <span className="truncate">{p.name}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="py-2 px-3 rounded-lg hover:bg-stone-200 text-stone-700 text-xs font-extrabold flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Cancelar (ESC)</span>
            </button>
          </aside>

          {/* Área Direita (min-h-0 garante scroll interno sem cortar o rodapé) */}
          <div className="md:col-span-8 lg:col-span-9 min-h-0 flex flex-col overflow-hidden bg-white">
            {/* MODO 1: COMANDA LIMPA DO CONSUMER */}
            {viewMode === 'consumer' && (
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4">
                {cartItems.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-stone-400 py-10 space-y-2">
                    <p className="text-sm font-bold text-stone-500">Nenhum item lançado.</p>
                    <p className="text-xs max-w-sm">
                      Digite o <strong>código</strong> lá em cima (ex.:{' '}
                      <code className="bg-stone-100 px-1.5 py-0.5 rounded font-mono text-stone-700">
                        3
                      </code>
                      ,{' '}
                      <code className="bg-stone-100 px-1.5 py-0.5 rounded font-mono text-stone-700">
                        11
                      </code>
                      ,{' '}
                      <code className="bg-stone-100 px-1.5 py-0.5 rounded font-mono text-stone-700">
                        11z
                      </code>
                      ) e aperte <strong>Enter</strong>, ou clique em <strong>+ Produtos (F3)</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-stone-200">
                    {cartItems.map((item) => (
                      <div
                        key={item.key}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            {item.code && (
                              <span className="font-mono text-[11px] font-extrabold bg-stone-800 text-[#F4B942] px-1.5 py-0.5 rounded">
                                {item.code}
                              </span>
                            )}
                            <span className="font-bold text-sm text-stone-900 truncate">
                              {item.product.name}
                              {item.flavor ? ` (${item.flavor})` : ''}
                            </span>
                          </div>
                          <p className="text-xs text-stone-500 mt-0.5">
                            {formatBRL(item.unitPrice)} un.
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => addItem(item.product, -1, item.flavor)}
                            className="w-7 h-7 rounded bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center font-extrabold text-sm">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => addItem(item.product, 1, item.flavor)}
                            disabled={!canAdd(item.product, 1)}
                            className="w-7 h-7 rounded bg-[#1E8E4E] disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-20 text-right font-extrabold text-sm text-stone-900 font-mono">
                            {formatBRL(item.lineTotal)}
                          </span>
                          <button
                            type="button"
                            onClick={() => addItem(item.product, -item.qty, item.flavor)}
                            className="p-1.5 text-stone-400 hover:text-red-600 cursor-pointer"
                            title="Remover item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* MODO 2: GRADE VISUAL DE PRODUTOS (AO CLICAR EM "+ PRODUTOS / F3") */}
            {viewMode === 'browse' && (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="p-3 border-b border-stone-200 flex gap-1.5 overflow-x-auto no-scrollbar bg-[#FBF3E7] shrink-0">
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

                <div className="flex-1 min-h-0 p-3 overflow-y-auto overscroll-contain grid grid-cols-2 sm:grid-cols-3 gap-2.5 content-start">
                  {filteredBrowse.map((p) => {
                    const stock = getStock(p);
                    const disabled = stock <= 0 || !canAdd(p, 1);
                    const price = promo.active ? Number(p.promo_price) : Number(p.normal_price);
                    const inCart = prodUsed[p.id] || 0;
                    const code = getProductCode(p, codesMap);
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
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xl">{p.emoji}</span>
                          {code && (
                            <span className="font-mono text-[10px] font-extrabold bg-stone-800 text-[#F4B942] px-1.5 py-0.5 rounded">
                              {code}
                            </span>
                          )}
                        </div>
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
            )}

            {/* MODO 3: TELA DE PAGAMENTO & TROCO (AO CLICAR EM PAGAMENTO OU APERTAR F5) */}
            {viewMode === 'payment' && (
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-stone-900">
                      Pagamento do Pedido
                    </h3>
                    <p className="text-xs text-stone-500">
                      Teclas: <strong>A</strong> Dinheiro • <strong>P</strong> Pix •{' '}
                      <strong>C</strong> Crédito • <strong>B</strong> Débito •{' '}
                      <strong>F10</strong> Desconto/Taxa
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDiscountModal(true)}
                      className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-300 text-xs font-extrabold text-sky-900 flex items-center gap-1 cursor-pointer"
                    >
                      <Percent className="w-3.5 h-3.5" />
                      <span>Taxas e Descontos (F10)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('consumer')}
                      className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-700 cursor-pointer"
                    >
                      ← Voltar
                    </button>
                  </div>
                </div>

                {(appliedDiscount > 0 || appliedFee > 0) && (
                  <div className="rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-sky-950">
                    <span>
                      Subtotal: {formatBRL(itemsSubtotal)}
                      {appliedDiscount > 0 && ` • Desconto: -${formatBRL(appliedDiscount)}`}
                      {appliedFee > 0 && ` • Taxa: +${formatBRL(appliedFee)}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountReais('');
                        setDiscountPercent('');
                        setExtraFeeReais('');
                      }}
                      className="text-red-600 underline cursor-pointer"
                    >
                      Remover ajuste
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                      className={`py-3.5 rounded-xl text-sm font-extrabold border-2 cursor-pointer transition ${
                        paymentMethod === opt.id
                          ? 'bg-[#1E8E4E] text-white border-[#1E8E4E] shadow'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Calculadora de Troco (Dinheiro) */}
                {paymentMethod === 'dinheiro' && (
                  <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-sm font-extrabold text-emerald-950 flex items-center gap-2">
                        <Banknote className="w-5 h-5 text-emerald-700" />
                        <span>Valor recebido em dinheiro (R$)</span>
                      </label>
                      <input
                        ref={cashInputRef}
                        type="number"
                        step="0.50"
                        min="0"
                        value={cashReceived}
                        onChange={(e) => setCashReceived(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleFinish(true);
                          }
                        }}
                        placeholder={total > 0 ? total.toFixed(2) : '0,00'}
                        className="w-36 px-3 py-2 rounded-xl border-2 border-emerald-400 bg-white text-right font-mono font-extrabold text-xl text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setCashReceived(total.toFixed(2))}
                        className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                      >
                        Exato ({formatBRL(total)})
                      </button>
                      {[10, 20, 50, 100].map((bill) => (
                        <button
                          key={bill}
                          type="button"
                          onClick={() => setCashReceived(String(bill))}
                          className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                        >
                          R$ {bill}
                        </button>
                      ))}
                    </div>

                    {changeDue !== null && total > 0 && (
                      <div
                        className={`rounded-xl px-4 py-3 flex items-center justify-between font-extrabold ${
                          changeDue < 0
                            ? 'bg-red-100 text-red-800'
                            : 'bg-emerald-600 text-white'
                        }`}
                      >
                        <span className="text-sm uppercase tracking-wide">
                          {changeDue < 0 ? 'Falta receber:' : 'TROCO A DEVOLVER:'}
                        </span>
                        <span className="text-2xl font-mono">
                          {formatBRL(Math.abs(changeDue))}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <button
                    type="button"
                    disabled={submitting || cartItems.length === 0}
                    onClick={() => handleFinish(true)}
                    className="py-4 px-4 rounded-xl bg-[#1E8E4E] hover:bg-[#17743F] disabled:opacity-45 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow cursor-pointer"
                  >
                    <Printer className="w-5 h-5" />
                    <span>{submitting ? 'Salvando...' : 'Finalizar e Imprimir (F6)'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting || cartItems.length === 0}
                    onClick={() => handleFinish(false)}
                    className="py-4 px-4 rounded-xl bg-stone-800 hover:bg-stone-900 disabled:opacity-45 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Check className="w-5 h-5" />
                    <span>Salvar sem imprimir (F7)</span>
                  </button>
                </div>
              </div>
            )}

            {/* Aviso de erro se houver */}
            {error && (
              <div className="mx-4 mb-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* RODAPÉ ESTILO CONSUMER: [ Imprimir (F6) ]   Total R$ XX,XX   [ PAGAMENTO (F5) ] */}
            <div className="px-4 py-3 bg-[#F7F7F7] border-t border-stone-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting || cartItems.length === 0}
                  onClick={() => handleFinish(true)}
                  className="px-4 py-2.5 rounded-lg bg-white hover:bg-stone-100 disabled:opacity-45 border border-stone-300 text-stone-800 text-xs font-extrabold flex items-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir (F6)</span>
                </button>
                {viewMode === 'browse' && (
                  <button
                    type="button"
                    onClick={() => setViewMode('consumer')}
                    className="px-3 py-2.5 rounded-lg bg-white border border-stone-300 text-stone-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Ver Comanda ({cartItems.reduce((s, i) => s + i.qty, 0)})</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="text-[10px] font-bold uppercase text-stone-500">
                    Total ({cartItems.reduce((s, i) => s + i.qty, 0)} itens)
                  </p>
                  <p className="font-mono text-xl font-black text-[#9B2B1B] leading-none">
                    {formatBRL(total)}
                  </p>
                </div>

                {viewMode !== 'payment' ? (
                  <button
                    type="button"
                    disabled={cartItems.length === 0}
                    onClick={() => {
                      setViewMode('payment');
                      if (paymentMethod === 'dinheiro') {
                        setTimeout(() => cashInputRef.current?.focus(), 50);
                      }
                    }}
                    className="px-6 py-3 rounded-lg bg-[#1E8E4E] hover:bg-[#17743F] disabled:opacity-45 text-white font-extrabold text-sm flex items-center gap-2 shadow cursor-pointer"
                  >
                    <Banknote className="w-4 h-4" />
                    <span>PAGAMENTO (F5)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting || cartItems.length === 0}
                    onClick={() => handleFinish(true)}
                    className="px-6 py-3 rounded-lg bg-[#1E8E4E] hover:bg-[#17743F] disabled:opacity-45 text-white font-extrabold text-sm flex items-center gap-2 shadow cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>FINALIZAR (F6)</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Submodal Taxas e Descontos (F10 — igual Consumer Foto 3!) */}
      {showDiscountModal && (
        <div className="fixed inset-0 z-60 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-stone-300 overflow-hidden animate-fade-up">
            <div className="px-4 py-3 bg-[#2B2B2B] text-white flex items-center justify-between">
              <span className="font-bold text-sm">Taxas e Descontos (F10)</span>
              <button
                type="button"
                onClick={() => setShowDiscountModal(false)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4 text-xs">
              <p className="text-stone-600">
                Desconto aplicado sobre <strong>{formatBRL(itemsSubtotal)}</strong>
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Desconto (R$):</label>
                  <input
                    type="number"
                    step="0.50"
                    min="0"
                    autoFocus
                    value={discountReais}
                    onChange={(e) => setDiscountReais(e.target.value)}
                    placeholder="0,00"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-right font-mono font-bold text-sm"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Aplicar %:</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    value={discountPercent}
                    onChange={(e) => setDiscountPercent(e.target.value)}
                    placeholder="0%"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-right font-mono font-bold text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Taxa / Acréscimo adicional (R$):
                </label>
                <input
                  type="number"
                  step="0.50"
                  min="0"
                  value={extraFeeReais}
                  onChange={(e) => setExtraFeeReais(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 text-right font-mono font-bold text-sm"
                />
              </div>

              <div className="pt-3 border-t border-stone-200 text-center">
                <p className="text-xs font-extrabold text-sky-700 uppercase">
                  Total da conta (corrigido):{' '}
                  <span className="text-base font-mono">{formatBRL(total)}</span>
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDiscountReais('');
                    setDiscountPercent('');
                    setExtraFeeReais('');
                    setShowDiscountModal(false);
                  }}
                  className="px-4 py-2 rounded-lg bg-stone-100 hover:bg-stone-200 font-bold text-stone-700 cursor-pointer"
                >
                  Limpar
                </button>
                <button
                  type="button"
                  onClick={() => setShowDiscountModal(false)}
                  className="px-5 py-2 rounded-lg bg-[#1E8E4E] hover:bg-[#17743F] text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Salvar</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Submodal rápido de sabor (no modo grade + Produtos) */}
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
