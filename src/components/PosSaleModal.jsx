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
  CreditCard,
  QrCode,
  Users,
  PauseCircle,
  Play,
  CupSoda,
  GlassWater,
  AlertTriangle,
  Zap,
  Tag,
} from 'lucide-react';
import {
  clearHeldOrders,
  createOrderAtomic,
  formatJuiceVariant,
  getHeldOrders,
  getProductCode,
  getProductCodesMap,
  getProductEffectivePrice,
  hasContainerChoice,
  parseProductFlavors,
  removeHeldOrder,
  saveHeldOrder,
  syncOrderPricing,
} from '../lib/store';
import { formatBRL, formatTimeBR, getPromoStatus } from '../lib/format';
import ProductAvatar from './ProductAvatar';

const PAYMENT_OPTIONS = [
  { id: 'dinheiro', key: 'A', label: 'Dinheiro', icon: Banknote },
  { id: 'pix', key: 'P', label: 'Pix', icon: QrCode },
  { id: 'credito', key: 'C', label: 'Crédito', icon: CreditCard },
  { id: 'debito', key: 'B', label: 'Débito', icon: CreditCard },
];

export default function PosSaleModal({
  open,
  initialView = 'consumer',
  onClose,
  products,
  pools,
  settings,
  onCreatedAndPrint,
  onHeldChange,
}) {
  const [viewMode, setViewMode] = useState('consumer'); // consumer | browse | payment | held
  const [heldOrders, setHeldOrders] = useState(() => getHeldOrders());
  const [activeHeldId, setActiveHeldId] = useState(null);
  const [selectedCat, setSelectedCat] = useState('Todos');
  const [codeQuery, setCodeQuery] = useState('');
  const [quickQty, setQuickQty] = useState(1);
  const [quickFlavor, setQuickFlavor] = useState('');
  const [quickContainer, setQuickContainer] = useState('Copo');
  const [modalContainer, setModalContainer] = useState('Copo');

  // Carrinho e descontos individuais por item: { [cartKey]: valorDescontoTotalNoItem }
  const [cart, setCart] = useState({});
  const [itemDiscounts, setItemDiscounts] = useState({});
  const [discountItemKey, setDiscountItemKey] = useState(null);
  const [itemDiscReais, setItemDiscReais] = useState('');
  const [itemDiscPct, setItemDiscPct] = useState('');
  const [itemNewUnitPrice, setItemNewUnitPrice] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [showCustomerInput, setShowCustomerInput] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('dinheiro');
  const [cashReceived, setCashReceived] = useState('');
  const [splitPeople, setSplitPeople] = useState(1);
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
  const [priceMode, setPriceMode] = useState('promo'); // 'original' | 'promo'

  const codeInputRef = useRef(null);
  const cashInputRef = useRef(null);

  const promo = useMemo(() => getPromoStatus(settings), [settings, open]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    setCodesMap(getProductCodesMap());
    const currentHeld = getHeldOrders();
    setHeldOrders(currentHeld);
    onHeldChange?.(currentHeld.length);
    setViewMode(initialView === 'held' ? 'held' : 'consumer');
    setPriceMode(getPromoStatus(settings).active ? 'promo' : 'original');
    setCodeQuery('');
    setQuickQty(1);
    setQuickFlavor('');
    setShowDiscountModal(false);
    setDiscountItemKey(null);
    setSplitPeople(1);
    setError('');
    if (initialView !== 'held') {
      setTimeout(() => codeInputRef.current?.focus(), 60);
    }

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, initialView]);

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
          const pricing = getProductEffectivePrice(p, { priceMode, allowFlash: true });
          const unitPrice = pricing.unitPrice;
          const normalPrice = pricing.normalPrice;
          const rawLineTotal = unitPrice * entry.qty;
          const itemDiscount = Math.min(rawLineTotal, Math.max(0, Number(itemDiscounts[key]) || 0));
          const finalLineTotal = Math.max(0, rawLineTotal - itemDiscount);
          return {
            key,
            ...entry,
            code: getProductCode(p, codesMap),
            product: p,
            normalPrice,
            unitPrice,
            isFlash: pricing.isFlash,
            rawLineTotal,
            itemDiscount,
            lineTotal: finalLineTotal,
          };
        })
        .filter(Boolean),
    [cart, prodMap, priceMode, codesMap, itemDiscounts]
  );

  const rawItemsSubtotal = useMemo(
    () => cartItems.reduce((s, i) => s + i.rawLineTotal, 0),
    [cartItems]
  );

  const totalItemDiscounts = useMemo(
    () => cartItems.reduce((s, i) => s + i.itemDiscount, 0),
    [cartItems]
  );

  const itemsSubtotalAfterItemDisc = useMemo(
    () => Math.max(0, rawItemsSubtotal - totalItemDiscounts),
    [rawItemsSubtotal, totalItemDiscounts]
  );

  const orderLevelDiscount = useMemo(() => {
    const r = Math.max(0, Number(String(discountReais).replace(',', '.')) || 0);
    const p = Math.max(0, Number(String(discountPercent).replace(',', '.')) || 0);
    const byPct = p > 0 ? (itemsSubtotalAfterItemDisc * p) / 100 : 0;
    return Math.min(itemsSubtotalAfterItemDisc, r + byPct);
  }, [discountReais, discountPercent, itemsSubtotalAfterItemDisc]);

  const totalDiscountAll = totalItemDiscounts + orderLevelDiscount;

  const appliedFee = useMemo(
    () => Math.max(0, Number(String(extraFeeReais).replace(',', '.')) || 0),
    [extraFeeReais]
  );

  const total = useMemo(
    () => Math.max(0, rawItemsSubtotal - totalDiscountAll + appliedFee),
    [rawItemsSubtotal, totalDiscountAll, appliedFee]
  );

  const searchResult = useMemo(() => {
    const q = codeQuery.trim().toLowerCase();
    if (!q) return { exact: null, matches: [] };

    const exactCode = activeProducts.find(
      (p) => getProductCode(p, codesMap).toLowerCase() === q
    );
    if (exactCode) {
      return { exact: exactCode, matches: [exactCode] };
    }

    const matches = activeProducts.filter((p) => {
      const code = getProductCode(p, codesMap).toLowerCase();
      return code.startsWith(q) || p.name.toLowerCase().includes(q);
    });

    return {
      exact: matches.length === 1 ? matches[0] : null,
      matches: matches.slice(0, 8),
    };
  }, [codeQuery, activeProducts, codesMap]);

  useEffect(() => {
    setQuickQty(1);
    setQuickContainer('Copo');
    const parsed = parseProductFlavors(searchResult.exact);
    if (parsed.length > 0) {
      const firstAvail = parsed.find((f) => f.available) || parsed[0];
      setQuickFlavor(firstAvail.name);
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
        setItemDiscounts((dPrev) => {
          const dCopy = { ...dPrev };
          delete dCopy[key];
          return dCopy;
        });
        return copy;
      }
      return { ...prev, [key]: { productId: p.id, flavor, qty: next } };
    });
    return true;
  }

  function handleQuickAdd(prod, qty = quickQty, flavor = quickFlavor, container = quickContainer) {
    if (!prod) return;
    const parsed = parseProductFlavors(prod);
    const hasContainer = hasContainerChoice(prod);
    const firstAvail = parsed.find((f) => f.available) || parsed[0];
    const baseFlavor = parsed.length > 0 ? flavor || firstAvail?.name || '' : '';
    const chosenVariant = formatJuiceVariant(baseFlavor, hasContainer ? container || 'Copo' : '');
    const ok = addItem(prod, qty, chosenVariant);
    if (ok) {
      setCodeQuery('');
      setQuickQty(1);
      setQuickContainer('Copo');
      setTimeout(() => codeInputRef.current?.focus(), 30);
    }
  }

  function openItemDiscountModal(item) {
    setDiscountItemKey(item.key);
    setItemDiscReais(item.itemDiscount > 0 ? item.itemDiscount.toFixed(2) : '');
    setItemDiscPct('');
    setItemNewUnitPrice(
      item.itemDiscount > 0 ? (item.lineTotal / item.qty).toFixed(2) : ''
    );
  }

  const activeDiscountItem = useMemo(
    () => cartItems.find((i) => i.key === discountItemKey) || null,
    [cartItems, discountItemKey]
  );

  function saveItemDiscount(e) {
    e.preventDefault();
    if (!activeDiscountItem) return;
    let discValue = 0;

    if (String(itemNewUnitPrice).trim() !== '') {
      const newUnit = Math.max(0, Number(String(itemNewUnitPrice).replace(',', '.')) || 0);
      discValue = Math.max(0, activeDiscountItem.rawLineTotal - newUnit * activeDiscountItem.qty);
    } else if (String(itemDiscPct).trim() !== '') {
      const pct = Math.min(100, Math.max(0, Number(String(itemDiscPct).replace(',', '.')) || 0));
      discValue = (activeDiscountItem.rawLineTotal * pct) / 100;
    } else {
      discValue = Math.max(0, Number(String(itemDiscReais).replace(',', '.')) || 0);
    }

    discValue = Math.min(activeDiscountItem.rawLineTotal, discValue);
    setItemDiscounts((prev) => {
      const copy = { ...prev };
      if (discValue <= 0.001) delete copy[activeDiscountItem.key];
      else copy[activeDiscountItem.key] = Number(discValue.toFixed(2));
      return copy;
    });
    setDiscountItemKey(null);
  }

  function resetCurrentDraft() {
    setCart({});
    setItemDiscounts({});
    setCustomerName('');
    setShowCustomerInput(false);
    setCashReceived('');
    setDiscountReais('');
    setDiscountPercent('');
    setExtraFeeReais('');
    setShowDiscountModal(false);
    setDiscountItemKey(null);
    setNotes('');
    setCodeQuery('');
    setActiveHeldId(null);
    setSplitPeople(1);
    setError('');
  }

  function handleCancelAndDiscard() {
    if (cartItems.length > 0) {
      if (!window.confirm('Cancelar e descartar todos os itens deste pedido?')) return;
    }
    if (activeHeldId) {
      const nextHeld = removeHeldOrder(activeHeldId);
      setHeldOrders(nextHeld);
      onHeldChange?.(nextHeld.length);
    }
    resetCurrentDraft();
    onClose();
  }

  function handlePutOnHold() {
    if (cartItems.length === 0) return;
    const labelName =
      customerName.trim() ||
      window.prompt('Nome/identificação para deixar em espera (opcional):', '') ||
      `Espera ${formatTimeBR(new Date().toISOString())}`;
    const nextHeld = saveHeldOrder({
      id: activeHeldId,
      customerName: labelName.trim() || 'Cliente em Espera',
      notes,
      cart,
      itemDiscounts,
      discountReais,
      discountPercent,
      extraFeeReais,
      itemCount: cartItems.reduce((s, i) => s + i.qty, 0),
      totalPreview: total,
    });
    setHeldOrders(nextHeld);
    onHeldChange?.(nextHeld.length);
    resetCurrentDraft();
    setViewMode('consumer');
    setTimeout(() => codeInputRef.current?.focus(), 50);
  }

  function handleResumeHeld(h) {
    setCart(h.cart || {});
    setItemDiscounts(h.itemDiscounts || {});
    setCustomerName(h.customerName || '');
    setShowCustomerInput(Boolean(h.customerName));
    setNotes(h.notes || '');
    setDiscountReais(h.discountReais || '');
    setDiscountPercent(h.discountPercent || '');
    setExtraFeeReais(h.extraFeeReais || '');
    setActiveHeldId(h.id);
    setViewMode('consumer');
    setTimeout(() => codeInputRef.current?.focus(), 50);
  }

  function handleDeleteHeld(id) {
    if (!window.confirm('Excluir este pedido em espera?')) return;
    const nextHeld = removeHeldOrder(id);
    setHeldOrders(nextHeld);
    onHeldChange?.(nextHeld.length);
    if (activeHeldId === id) setActiveHeldId(null);
  }

  function handleClearAllHeld() {
    if (!window.confirm(`Excluir TODOS os ${heldOrders.length} pedidos em espera?`)) return;
    const nextHeld = clearHeldOrders();
    setHeldOrders(nextHeld);
    onHeldChange?.(0);
    setActiveHeldId(null);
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

      const needsPricingSync =
        Math.abs(Number(order.total) - total) > 0.009 ||
        totalDiscountAll > 0 ||
        appliedFee > 0 ||
        cartItems.some((i) => i.isFlash) ||
        (priceMode === 'original') === promo.active;

      if (needsPricingSync) {
        const adjParts = [];
        adjParts.push(
          priceMode === 'original' ? 'Tabela: Preço Original' : 'Tabela: Preço c/ Desconto'
        );
        if (cartItems.some((i) => i.isFlash)) adjParts.push('Item Relâmpago aplicado');
        const discItems = cartItems.filter((i) => i.itemDiscount > 0);
        if (discItems.length > 0) {
          adjParts.push(
            discItems
              .map((i) => `Desc. ${i.product.name}: -${formatBRL(i.itemDiscount)}`)
              .join(', ')
          );
        }
        if (orderLevelDiscount > 0) {
          adjParts.push(`Desc. conta: -${formatBRL(orderLevelDiscount)}`);
        }
        if (appliedFee > 0) adjParts.push(`Taxa: +${formatBRL(appliedFee)}`);

        const syncedItems = cartItems.map((i) => ({
          product_id: i.productId,
          name: i.product.name,
          emoji: i.product.emoji,
          category: i.product.category,
          flavor: i.flavor || '',
          qty: i.qty,
          normal_price: i.normalPrice,
          unit_price: Number((i.lineTotal / Math.max(1, i.qty)).toFixed(2)),
          line_total: Number(i.lineTotal.toFixed(2)),
          prep_station: i.product.prep_station,
          stock_mode: i.product.stock_mode,
          stock_pool_id: i.product.stock_pool_id,
        }));
        const originalSubtotal = cartItems.reduce((s, i) => s + i.normalPrice * i.qty, 0);
        const computedDiscount = Math.max(0, originalSubtotal - total + appliedFee);

        const adjusted = await syncOrderPricing(order.id, {
          items: syncedItems,
          subtotal: originalSubtotal,
          discountTotal: computedDiscount,
          total,
          isPromoApplied: priceMode === 'promo',
          note: totalDiscountAll > 0 || appliedFee > 0 ? adjParts.join(' • ') : '',
          eventLabel: `Faturado no PDV (${adjParts.join(' • ')})`,
        });
        if (adjusted) order = adjusted;
      }

      if (activeHeldId) {
        const nextHeld = removeHeldOrder(activeHeldId);
        setHeldOrders(nextHeld);
        onHeldChange?.(nextHeld.length);
      }
      resetCurrentDraft();
      onClose();
      onCreatedAndPrint?.(order, shouldPrint);
    } catch (err) {
      setError(err.message || 'Erro ao registrar venda no balcão.');
    } finally {
      setSubmitting(false);
    }
  }

  handleFinishRef.current = handleFinish;

  // Atalhos Consumer: A/P/C/B funcionam SEMPRE na tela de Pagamento (inclusive com foco no campo numérico!)
  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      const target = e.target;
      const tag = target?.tagName;
      const inputType = target?.type?.toLowerCase?.() || '';
      const isTextTyping =
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (tag === 'INPUT' && inputType !== 'number');

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (discountItemKey) {
          setDiscountItemKey(null);
          return;
        }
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

      // Atalhos de letra na tela de pagamento: funcionam mesmo com foco no <input type="number">!
      if (viewMode === 'payment' && !isTextTyping && !showDiscountModal && !discountItemKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'a') {
          e.preventDefault();
          e.stopPropagation();
          setPaymentMethod('dinheiro');
          setTimeout(() => {
            cashInputRef.current?.focus();
            cashInputRef.current?.select();
          }, 30);
          return;
        }
        if (lower === 'p') {
          e.preventDefault();
          e.stopPropagation();
          setPaymentMethod('pix');
          document.activeElement?.blur?.();
          return;
        }
        if (lower === 'c') {
          e.preventDefault();
          e.stopPropagation();
          setPaymentMethod('credito');
          document.activeElement?.blur?.();
          return;
        }
        if (lower === 'b') {
          e.preventDefault();
          e.stopPropagation();
          setPaymentMethod('debito');
          document.activeElement?.blur?.();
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
          document.activeElement?.blur?.();
        }
      } else if (e.key === 'F6') {
        e.preventDefault();
        e.stopPropagation();
        if (cartItems.length > 0 && !showDiscountModal && !discountItemKey) {
          handleFinishRef.current?.(true);
        }
      } else if (e.key === 'F7') {
        e.preventDefault();
        e.stopPropagation();
        if (cartItems.length > 0 && !showDiscountModal && !discountItemKey) {
          handleFinishRef.current?.(false);
        }
      }
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose, codeQuery, viewMode, cartItems.length, showDiscountModal, discountItemKey]);

  if (!open) return null;

  const filteredBrowse = activeProducts.filter((p) => {
    const matchCat = selectedCat === 'Todos' || p.category === selectedCat;
    const q = codeQuery.trim().toLowerCase();
    const code = getProductCode(p, codesMap).toLowerCase();
    const matchSearch =
      !q || code.includes(q) || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  const perPersonValue = splitPeople > 1 ? total / splitPeople : total;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3 overflow-hidden overscroll-none">
      <div className="bg-white w-full max-w-5xl h-[92vh] max-h-[760px] rounded-2xl shadow-2xl border border-[#D8C5B0] flex flex-col overflow-hidden animate-fade-up">
        {/* Barra de título + Seletor Preço Original vs Com Desconto + Em Espera */}
        <div className="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 text-sm font-bold">
            <span>
              {viewMode === 'payment'
                ? 'Pagamento — Pedido no Caixa'
                : viewMode === 'held'
                ? 'Pedidos em Espera (Standby)'
                : 'Pedido no Caixa'}
            </span>

            {/* Escolha na hora do faturamento: Preço Original vs Preço com Desconto */}
            <div className="inline-flex items-center bg-white/10 p-0.5 rounded-lg border border-white/15">
              <button
                type="button"
                onClick={() => setPriceMode('original')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition ${
                  priceMode === 'original'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Preço Original
              </button>
              <button
                type="button"
                onClick={() => setPriceMode('promo')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition ${
                  priceMode === 'promo'
                    ? 'bg-emerald-500 text-white shadow-2xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Tag className="w-3 h-3" />
                <span>Com Desconto</span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'held' ? 'consumer' : 'held'))}
              className={`px-3 py-1 rounded-lg text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition ${
                viewMode === 'held'
                  ? 'bg-[#F4B942] text-[#2B150B]'
                  : heldOrders.length > 0
                  ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40 hover:bg-amber-500/35'
                  : 'bg-white/10 text-stone-300 hover:bg-white/20'
              }`}
            >
              <PauseCircle className="w-3.5 h-3.5" />
              <span>Em Espera ({heldOrders.length})</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ================================================================= */}
        {/* ABA EM ESPERA / STANDBY (CARRINHOS SALVOS SEM BAIXAR ESTOQUE)     */}
        {/* ================================================================= */}
        {viewMode === 'held' ? (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 bg-[#FBF3E7] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#3A2218]">
                    Pedidos em Espera / Standby ({heldOrders.length})
                  </h3>
                  <p className="text-xs text-[#7A5948]">
                    Rascunhos pausados enquanto o cliente decide ou busca pagamento — não entram no caixa nem descontam estoque até finalizar.
                  </p>
                </div>
                {heldOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllHeld}
                    className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Limpar todos</span>
                  </button>
                )}
              </div>

              {heldOrders.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EBDCCB] py-14 px-6 text-center space-y-2">
                  <PauseCircle className="w-10 h-10 text-[#C9B39B] mx-auto" />
                  <p className="font-bold text-sm text-[#3A2218]">
                    Nenhum pedido em espera no momento.
                  </p>
                  <p className="text-xs text-[#7A5948]">
                    Quando precisar pausar uma venda para atender o próximo cliente, clique em{' '}
                    <strong>Em Espera</strong> no rodapé do PDV.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {heldOrders.map((h) => (
                    <div
                      key={h.id}
                      className="bg-white rounded-2xl border-2 border-amber-300 p-4 flex flex-col justify-between gap-3 shadow-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-sm text-[#3A2218] truncate">
                            ⏸️ {h.customerName}
                          </span>
                          <span className="font-mono font-black text-base text-[#9B2B1B]">
                            {formatBRL(h.totalPreview)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#7A5948]">
                          Pausado às {formatTimeBR(h.savedAt)} • {h.itemCount}{' '}
                          {h.itemCount === 1 ? 'item' : 'itens'}
                        </p>
                        <div className="text-xs text-[#4E3427] space-y-0.5 pt-1">
                          {Object.values(h.cart || {}).map((entry, idx) => {
                            const p = prodMap[entry.productId];
                            return (
                              <div key={idx} className="truncate font-semibold">
                                • {entry.qty}x {p?.name || 'Produto'}
                                {entry.flavor ? ` (${entry.flavor})` : ''}
                              </div>
                            );
                          })}
                        </div>
                        {h.notes && (
                          <p className="text-[11px] font-bold bg-amber-50 text-amber-950 px-2 py-1 rounded">
                            📝 {h.notes}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F3E9DC]">
                        <button
                          type="button"
                          onClick={() => handleDeleteHeld(h.id)}
                          className="py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Excluir</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResumeHeld(h)}
                          className="col-span-2 py-2 rounded-xl bg-[#1E8E4E] hover:bg-[#17743F] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Retomar no PDV</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-[#F7F7F7] border-t border-stone-200 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('consumer')}
                className="px-4 py-2 rounded-lg bg-[#3A2218] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Voltar ao PDV</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-white border border-stone-300 text-stone-700 text-xs font-bold cursor-pointer"
              >
                Fechar janela
              </button>
            </div>
          </>
        ) : viewMode === 'payment' ? (
          <>
            <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 md:grid-cols-12 bg-[#F4F4F4]">
              {/* Coluna 1: Conferir Itens (com botão direito / % para desconto individual!) + Dividir */}
              <div className="md:col-span-4 min-h-0 flex flex-col bg-white border-b md:border-b-0 md:border-r border-stone-200">
                <div className="px-4 py-2.5 bg-[#F7F7F7] border-b border-stone-200 flex items-center justify-between shrink-0">
                  <span className="text-xs font-extrabold text-stone-700">
                    Conferir Itens ({cartItems.reduce((s, i) => s + i.qty, 0)})
                  </span>
                  <span className="text-[10px] font-semibold text-stone-500">
                    Botão direito ou % = desconto no item
                  </span>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-stone-100 p-2">
                  {cartItems.map((item) => (
                    <div
                      key={item.key}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openItemDiscountModal(item);
                      }}
                      title="Clique com o botão direito para aplicar desconto só neste item"
                      className="px-2.5 py-2 rounded-lg hover:bg-sky-50/70 flex items-center justify-between gap-2 text-xs transition select-none"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-stone-900 truncate">
                          {item.qty}x {item.product.name}
                          {item.flavor ? ` (${item.flavor})` : ''}
                        </p>
                        {item.itemDiscount > 0 && (
                          <p className="text-[10px] font-bold text-sky-700">
                            Desconto aplicado: -{formatBRL(item.itemDiscount)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right font-mono">
                          {item.itemDiscount > 0 && (
                            <span className="block text-[10px] text-stone-400 line-through leading-none">
                              {formatBRL(item.rawLineTotal)}
                            </span>
                          )}
                          <span className="font-extrabold text-stone-900">
                            {formatBRL(item.lineTotal)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openItemDiscountModal(item)}
                          className={`p-1 rounded border cursor-pointer ${
                            item.itemDiscount > 0
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-stone-50 hover:bg-sky-100 text-stone-600 border-stone-200'
                          }`}
                          title="Aplicar desconto individual neste item"
                        >
                          <Percent className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Dividir conta (igual Consumer "1 Pessoa") */}
                <div className="px-3 py-2.5 bg-[#F7F7F7] border-t border-stone-200 flex items-center justify-between gap-2 text-xs shrink-0">
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-stone-500" />
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={splitPeople}
                      onChange={(e) =>
                        setSplitPeople(Math.max(1, parseInt(e.target.value, 10) || 1))
                      }
                      className="w-12 px-1.5 py-1 rounded border border-stone-300 bg-white text-center font-bold"
                    />
                    <span className="font-semibold text-stone-600">
                      {splitPeople === 1 ? 'Pessoa' : 'Pessoas'}
                    </span>
                  </div>
                  {splitPeople > 1 && (
                    <span className="font-mono font-extrabold text-[#9B2B1B]">
                      {formatBRL(perPersonValue)} / cada
                    </span>
                  )}
                </div>
              </div>

              {/* Coluna 2: Adicionar Pagamento (A - Dinheiro, P - Pix, C - Crédito, B - Débito) */}
              <div className="md:col-span-3 min-h-0 overflow-y-auto overscroll-contain p-3.5 border-b md:border-b-0 md:border-r border-stone-200 bg-[#F7F7F7] space-y-2">
                <p className="text-xs font-extrabold text-stone-700 mb-2">
                  Adicionar Pagamento
                </p>
                {PAYMENT_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(opt.id);
                        if (opt.id === 'dinheiro') {
                          setTimeout(() => {
                            cashInputRef.current?.focus();
                            cashInputRef.current?.select();
                          }, 30);
                        }
                      }}
                      className={`w-full py-3.5 px-3.5 rounded-xl border-2 text-left flex items-center gap-3 transition cursor-pointer ${
                        active
                          ? 'bg-[#1E8E4E] text-white border-[#1E8E4E] shadow-md'
                          : 'bg-white hover:bg-stone-50 text-stone-800 border-stone-300'
                      }`}
                    >
                      <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-white' : 'text-stone-500'}`} />
                      <span className="text-sm font-extrabold">
                        <span className="underline mr-1">{opt.key}</span> - {opt.label}
                      </span>
                    </button>
                  );
                })}
                <p className="text-[11px] text-stone-500 pt-1 text-center">
                  Aperte <strong>A</strong>, <strong>P</strong>, <strong>C</strong> ou{' '}
                  <strong>B</strong> no teclado
                </p>
              </div>

              {/* Coluna 3: Resumo dos Totais + Troco em Dinheiro */}
              <div className="md:col-span-5 min-h-0 overflow-y-auto overscroll-contain p-4 bg-white flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="rounded-xl border border-stone-200 overflow-hidden">
                    <div className="px-3.5 py-2 bg-sky-50 border-b border-stone-200 text-xs font-extrabold text-sky-900">
                      A Pagar / Resumo dos Totais
                    </div>
                    <div className="p-3.5 space-y-1.5 text-sm">
                      <div className="flex justify-between text-stone-700">
                        <span>Total dos itens</span>
                        <span className="font-mono font-bold">{formatBRL(rawItemsSubtotal)}</span>
                      </div>
                      {totalItemDiscounts > 0 && (
                        <div className="flex justify-between text-sky-700 font-semibold text-xs">
                          <span>Desconto individual nos itens</span>
                          <span className="font-mono">-{formatBRL(totalItemDiscounts)}</span>
                        </div>
                      )}
                      {orderLevelDiscount > 0 && (
                        <div className="flex justify-between text-sky-700 font-semibold text-xs">
                          <span>Desconto geral (F10)</span>
                          <span className="font-mono">-{formatBRL(orderLevelDiscount)}</span>
                        </div>
                      )}
                      {appliedFee > 0 && (
                        <div className="flex justify-between text-amber-800 font-semibold text-xs">
                          <span>Taxa adicional</span>
                          <span className="font-mono">+{formatBRL(appliedFee)}</span>
                        </div>
                      )}
                      <div className="pt-2 border-t border-stone-200 flex justify-between text-base font-black text-stone-900">
                        <span>Total a Pagar</span>
                        <span className="font-mono text-lg text-[#9B2B1B]">{formatBRL(total)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Calculadora de Troco quando Dinheiro selecionado */}
                  {paymentMethod === 'dinheiro' && (
                    <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-extrabold text-emerald-950">
                          Valor recebido (R$):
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
                          className="w-32 px-3 py-1.5 rounded-xl border-2 border-emerald-400 bg-white text-right font-mono font-extrabold text-lg text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCashReceived(total.toFixed(2))}
                          className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                        >
                          Exato
                        </button>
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
                      </div>

                      {changeDue !== null && total > 0 && (
                        <div
                          className={`rounded-xl px-3 py-2 flex items-center justify-between font-extrabold ${
                            changeDue < 0
                              ? 'bg-red-100 text-red-800'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          <span className="text-xs uppercase">
                            {changeDue < 0 ? 'Falta receber:' : 'Troco a devolver:'}
                          </span>
                          <span className="text-xl font-mono">
                            {formatBRL(Math.abs(changeDue))}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {paymentMethod !== 'dinheiro' && (
                    <div className="rounded-xl bg-stone-50 border border-stone-200 p-3.5 text-center space-y-1">
                      <p className="text-xs text-stone-500">Forma selecionada:</p>
                      <p className="text-base font-black text-stone-900 uppercase">
                        {PAYMENT_OPTIONS.find((o) => o.id === paymentMethod)?.label} —{' '}
                        {formatBRL(total)}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Aperte <strong>F6</strong> para finalizar e imprimir ou <strong>F7</strong>{' '}
                        sem imprimir
                      </p>
                    </div>
                  )}
                </div>

                {error && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Rodapé da tela de Pagamento — com Voltar, Em Espera e Cancelar */}
            <div className="px-4 py-3 bg-[#F7F7F7] border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowDiscountModal(true)}
                  className="px-3 py-2.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-900 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Percent className="w-4 h-4" />
                  <span>Descontos (F10)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('consumer')}
                  className="px-3 py-2.5 rounded-lg bg-white hover:bg-stone-100 border border-stone-300 text-stone-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Voltar</span>
                </button>
                <button
                  type="button"
                  onClick={handlePutOnHold}
                  disabled={cartItems.length === 0}
                  className="px-3 py-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  title="Pausar este pedido em espera para atender o próximo cliente"
                >
                  <PauseCircle className="w-4 h-4" />
                  <span>Em Espera</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelAndDiscard}
                  className="px-3 py-2.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                  title="Cancelar e limpar todos os itens deste pedido"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Cancelar</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting || cartItems.length === 0}
                  onClick={() => handleFinish(false)}
                  className="px-3.5 py-2.5 rounded-lg bg-stone-800 hover:bg-stone-900 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Sem imprimir (F7)</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || cartItems.length === 0}
                  onClick={() => handleFinish(true)}
                  className="px-5 py-2.5 rounded-lg bg-[#1E8E4E] hover:bg-[#17743F] disabled:opacity-45 text-white text-sm font-extrabold flex items-center gap-2 shadow cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{submitting ? 'Salvando...' : 'Finalizar e Imprimir (F6)'}</span>
                </button>
              </div>
            </div>
          </>
        ) : (
          /* ================================================================= */
          /* TELA DE LANÇAMENTO DO PEDIDO (COMANDA CONSUMER OU + PRODUTOS)     */
          /* ================================================================= */
          <>
            <div className="px-4 py-3 bg-[#F7F7F7] border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 shrink-0 relative">
              <div className="flex items-center gap-3">
                <span className="px-4 py-1.5 rounded bg-[#1E8E4E] text-white font-extrabold text-xs tracking-wide">
                  Em Aberto
                </span>
                <span className="font-bold text-base text-stone-800">Venda Balcão</span>
              </div>

              <div className="flex items-center gap-2 flex-1 justify-end max-w-md relative">
                <div className="relative flex-1 max-w-[230px]">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    ref={codeInputRef}
                    type="text"
                    value={codeQuery}
                    onChange={(e) => setCodeQuery(e.target.value)}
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

                  {/* Popup flutuante por código */}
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
                          const pricing = getProductEffectivePrice(prod, { priceMode, allowFlash: true });
                          const price = pricing.unitPrice;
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
                                  onClick={() =>
                                    setQuickQty((q) => Math.min(Math.max(1, rem), q + 1))
                                  }
                                  className="w-9 h-9 rounded-full bg-sky-100 hover:bg-sky-200 text-sky-700 flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              </div>

                              {hasContainerChoice(prod) && (
                                <div className="flex justify-center gap-1.5">
                                  {['Copo', 'Jarra'].map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() => setQuickContainer(opt)}
                                      className={`px-3 py-1 rounded-lg text-xs font-semibold border flex items-center gap-1 cursor-pointer ${
                                        quickContainer === opt
                                          ? 'bg-slate-900 text-white border-slate-900'
                                          : 'bg-slate-50 text-slate-700 border-slate-200'
                                      }`}
                                    >
                                      {opt === 'Copo' ? (
                                        <><CupSoda className="w-3.5 h-3.5" /> Copo</>
                                      ) : (
                                        <><GlassWater className="w-3.5 h-3.5" /> Jarra</>
                                      )}
                                    </button>
                                  ))}
                                </div>
                              )}

                              {parseProductFlavors(prod).length > 0 && (
                                <div className="flex flex-wrap justify-center gap-1.5">
                                  {parseProductFlavors(prod).map((flv) => (
                                    <button
                                      key={flv.name}
                                      type="button"
                                      onClick={() => setQuickFlavor(flv.name)}
                                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border flex items-center gap-1 cursor-pointer ${
                                        quickFlavor === flv.name
                                          ? 'bg-[#9B2B1B] text-white border-[#9B2B1B]'
                                          : flv.available
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          : 'bg-amber-50 text-amber-800 border-amber-200 opacity-80'
                                      }`}
                                      title={flv.available ? 'Disponível hoje' : 'Verificar disponibilidade'}
                                    >
                                      {!flv.available && <AlertTriangle className="w-3 h-3" />}
                                      <span>{flv.name}</span>
                                    </button>
                                  ))}
                                </div>
                              )}

                              <button
                                type="button"
                                disabled={rem <= 0}
                                onClick={() =>
                                  handleQuickAdd(prod, quickQty, quickFlavor, quickContainer)
                                }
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
                            const pricing = getProductEffectivePrice(prod, { priceMode, allowFlash: true });
                            const price = pricing.unitPrice;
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

            <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 md:grid-cols-12">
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
                  onClick={handleCancelAndDiscard}
                  className="py-2 px-3 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-extrabold flex items-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Cancelar Pedido</span>
                </button>
              </aside>

              <div className="md:col-span-8 lg:col-span-9 min-h-0 flex flex-col overflow-hidden bg-white">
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
                          ) e aperte <strong>Enter</strong>, ou clique em{' '}
                          <strong>+ Produtos (F3)</strong>.
                        </p>
                      </div>
                    ) : (
                      <div>
                        <p className="text-[11px] text-slate-400 mb-2">
                          Dica: clique com o <strong>botão direito</strong> (ou no botão{' '}
                          <strong>%</strong>) sobre qualquer item para dar desconto individual.
                        </p>
                        <div className="divide-y divide-stone-200">
                          {cartItems.map((item) => (
                            <div
                              key={item.key}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                openItemDiscountModal(item);
                              }}
                              title="Clique com o botão direito para aplicar desconto só neste item"
                              className="py-2.5 px-2 rounded-lg hover:bg-stone-50 flex items-center justify-between gap-3 select-none"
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
                                  {item.isFlash && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.5 rounded">
                                      <Zap className="w-2.5 h-2.5" /> Relâmpago
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-stone-500 mt-0.5">
                                  {formatBRL(item.unitPrice)} un.
                                  {item.itemDiscount > 0 && (
                                    <span className="ml-2 font-bold text-sky-700">
                                      • Desconto: -{formatBRL(item.itemDiscount)}
                                    </span>
                                  )}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openItemDiscountModal(item)}
                                  className={`p-1.5 rounded border cursor-pointer ${
                                    item.itemDiscount > 0
                                      ? 'bg-sky-600 text-white border-sky-600'
                                      : 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-200'
                                  }`}
                                  title="Desconto individual neste item (ou botão direito)"
                                >
                                  <Percent className="w-3.5 h-3.5" />
                                </button>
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
                                <div className="w-20 text-right font-mono">
                                  {item.itemDiscount > 0 && (
                                    <span className="block text-[10px] text-stone-400 line-through leading-none">
                                      {formatBRL(item.rawLineTotal)}
                                    </span>
                                  )}
                                  <span className="font-extrabold text-sm text-stone-900">
                                    {formatBRL(item.lineTotal)}
                                  </span>
                                </div>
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
                      </div>
                    )}
                  </div>
                )}

                {viewMode === 'browse' && (
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    <div className="p-3 border-b border-slate-200 flex gap-1.5 overflow-x-auto no-scrollbar bg-slate-50 shrink-0">
                      {categories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedCat(cat)}
                          className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                            selectedCat === cat
                              ? 'bg-slate-900 text-white'
                              : 'bg-white text-slate-600 border border-slate-200'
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
                        const pricing = getProductEffectivePrice(p, { priceMode, allowFlash: true });
                        const price = pricing.unitPrice;
                        const inCart = prodUsed[p.id] || 0;
                        const code = getProductCode(p, codesMap);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              if (parseProductFlavors(p).length > 0 || hasContainerChoice(p)) {
                                setModalContainer('Copo');
                                setFlavorPickProd(p);
                              } else {
                                addItem(p, 1, '');
                              }
                            }}
                            className={`relative text-left p-2.5 rounded-2xl border transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                              inCart > 0
                                ? 'bg-slate-50 border-slate-900 ring-1 ring-slate-900/15'
                                : 'bg-white border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {inCart > 0 && (
                              <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#9B2B1B] text-white text-xs font-mono font-bold flex items-center justify-center shadow">
                                {inCart}
                              </span>
                            )}
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <ProductAvatar product={p} size="sm" />
                              {code && (
                                <span className="font-mono text-[10px] font-bold bg-slate-900 text-slate-100 px-1.5 py-0.5 rounded">
                                  {code}
                                </span>
                              )}
                            </div>
                            <div className="font-semibold text-xs text-slate-900 leading-snug line-clamp-2">
                              {p.name}
                            </div>
                            <div className="mt-1.5 flex items-center justify-between">
                              <span className="font-mono font-bold text-xs text-[#9B2B1B]">
                                {formatBRL(price)}
                              </span>
                              <span className="text-[10px] font-semibold text-slate-400">
                                {p.stock_mode === 'manual' ? 'Livre' : `${stock} un.`}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {error && (
                  <div className="mx-4 mb-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="px-4 py-3 bg-[#F7F7F7] border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={submitting || cartItems.length === 0}
                      onClick={() => handleFinish(true)}
                      className="px-3 py-2.5 rounded-lg bg-white hover:bg-stone-100 disabled:opacity-45 border border-stone-300 text-stone-800 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Imprimir (F6)</span>
                    </button>
                    <button
                      type="button"
                      disabled={cartItems.length === 0}
                      onClick={handlePutOnHold}
                      className="px-3 py-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 disabled:opacity-40 border border-amber-300 text-amber-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                      title="Deixar este pedido em espera (standby) para retomar depois"
                    >
                      <PauseCircle className="w-4 h-4" />
                      <span>Em Espera</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelAndDiscard}
                      className="px-3 py-2.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                      title="Cancelar e apagar todos os itens do pedido"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Cancelar</span>
                    </button>
                    {viewMode === 'browse' && (
                      <button
                        type="button"
                        onClick={() => setViewMode('consumer')}
                        className="px-3 py-2.5 rounded-lg bg-white border border-stone-300 text-stone-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>Comanda ({cartItems.reduce((s, i) => s + i.qty, 0)})</span>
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

                    <button
                      type="button"
                      disabled={cartItems.length === 0}
                      onClick={() => {
                        setViewMode('payment');
                        document.activeElement?.blur?.();
                      }}
                      className="px-6 py-3 rounded-lg bg-[#1E8E4E] hover:bg-[#17743F] disabled:opacity-45 text-white font-extrabold text-sm flex items-center gap-2 shadow cursor-pointer"
                    >
                      <Banknote className="w-4 h-4" />
                      <span>PAGAMENTO (F5)</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Submodal Desconto Individual por Item (Botão direito ou %) */}
      {activeDiscountItem && (
        <div className="fixed inset-0 z-60 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={saveItemDiscount}
            className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-stone-300 overflow-hidden animate-fade-up"
          >
            <div className="px-4 py-3 bg-[#2B2B2B] text-white flex items-center justify-between">
              <span className="font-bold text-sm truncate pr-2">
                Desconto no Item — {activeDiscountItem.product.name}
              </span>
              <button
                type="button"
                onClick={() => setDiscountItemKey(null)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-stone-600">
                Valor atual:{' '}
                <strong>
                  {activeDiscountItem.qty}x {formatBRL(activeDiscountItem.unitPrice)} ={' '}
                  {formatBRL(activeDiscountItem.rawLineTotal)}
                </strong>
              </p>

              <div>
                <label className="block font-bold text-stone-800 mb-1">
                  Novo preço unitário (R$) — ex: cobrar 1,50 em vez de 2,00:
                </label>
                <input
                  type="number"
                  step="0.10"
                  min="0"
                  autoFocus
                  value={itemNewUnitPrice}
                  onChange={(e) => {
                    setItemNewUnitPrice(e.target.value);
                    setItemDiscReais('');
                    setItemDiscPct('');
                  }}
                  placeholder={activeDiscountItem.unitPrice.toFixed(2)}
                  className="w-full px-3 py-2 rounded-lg border-2 border-sky-300 text-right font-mono font-extrabold text-base text-sky-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-stone-100">
                <div>
                  <label className="block font-bold text-stone-600 mb-1">Ou Desconto (R$):</label>
                  <input
                    type="number"
                    step="0.10"
                    min="0"
                    value={itemDiscReais}
                    onChange={(e) => {
                      setItemDiscReais(e.target.value);
                      setItemNewUnitPrice('');
                      setItemDiscPct('');
                    }}
                    placeholder="0,00"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-right font-mono font-bold text-sm"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-600 mb-1">Ou Desconto (%):</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    value={itemDiscPct}
                    onChange={(e) => {
                      setItemDiscPct(e.target.value);
                      setItemNewUnitPrice('');
                      setItemDiscReais('');
                    }}
                    placeholder="0%"
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-right font-mono font-bold text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setItemDiscounts((prev) => {
                      const copy = { ...prev };
                      delete copy[activeDiscountItem.key];
                      return copy;
                    });
                    setDiscountItemKey(null);
                  }}
                  className="px-3 py-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold cursor-pointer"
                >
                  Remover desconto
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-[#1E8E4E] hover:bg-[#17743F] text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Aplicar</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Submodal Taxas e Descontos Gerais (F10) */}
      {showDiscountModal && (
        <div className="fixed inset-0 z-60 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-stone-300 overflow-hidden animate-fade-up">
            <div className="px-4 py-3 bg-[#2B2B2B] text-white flex items-center justify-between">
              <span className="font-bold text-sm">Taxas e Descontos Gerais (F10)</span>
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
                Desconto geral aplicado sobre{' '}
                <strong>{formatBRL(itemsSubtotalAfterItemDisc)}</strong>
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

      {/* Submodal rápido de sabor e Copo/Jarra */}
      {flavorPickProd && (() => {
        const pickFlavors = parseProductFlavors(flavorPickProd);
        const pickHasContainer = hasContainerChoice(flavorPickProd);
        return (
          <div className="fixed inset-0 z-60 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl p-4 max-w-xs w-full space-y-3 shadow-2xl">
              <h3 className="font-bold text-sm text-[#3A2218]">
                {pickFlavors.length > 0 ? 'Sabor' : 'Recipiente'} — {flavorPickProd.name}
              </h3>

              {pickHasContainer && pickFlavors.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5">
                  {['Copo', 'Jarra'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setModalContainer(opt)}
                      className={`py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                        modalContainer === opt
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {opt === 'Copo' ? (
                        <><CupSoda className="w-3.5 h-3.5" /> Copo</>
                      ) : (
                        <><GlassWater className="w-3.5 h-3.5" /> Jarra</>
                      )}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 max-h-64 overflow-y-auto">
                {pickFlavors.length > 0 ? (
                  pickFlavors.map((flv) => (
                    <button
                      key={flv.name}
                      type="button"
                      onClick={() => {
                        addItem(
                          flavorPickProd,
                          1,
                          formatJuiceVariant(flv.name, pickHasContainer ? modalContainer : '')
                        );
                        setFlavorPickProd(null);
                      }}
                      className={`py-2.5 px-3 rounded-xl border text-left font-bold text-sm flex items-center justify-between cursor-pointer ${
                        flv.available
                          ? 'border-[#E5D3BE] hover:bg-[#FFF4E4] hover:border-[#F28C28] text-[#3A2218]'
                          : 'border-amber-200 bg-amber-50/60 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      <span>{flv.name}</span>
                      {!flv.available && (
                        <span className="text-[10px] font-extrabold text-amber-800">
                          Verificar disp.
                        </span>
                      )}
                    </button>
                  ))
                ) : (
                  ['Copo', 'Jarra'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        addItem(flavorPickProd, 1, opt);
                        setFlavorPickProd(null);
                      }}
                      className="py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-left font-semibold text-sm flex items-center gap-2 cursor-pointer"
                    >
                      {opt === 'Copo' ? (
                        <><CupSoda className="w-4 h-4 text-slate-500" /> Copo</>
                      ) : (
                        <><GlassWater className="w-4 h-4 text-slate-500" /> Jarra</>
                      )}
                    </button>
                  ))
                )}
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
        );
      })()}
    </div>
  );
}
