import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  Plus,
  Minus,
  Clock,
  Sparkles,
  AlertCircle,
  PauseCircle,
  X,
  ArrowRight,
  CheckCircle2,
  Receipt,
  MapPin,
  CupSoda,
  GlassWater,
  Zap,
} from 'lucide-react';
import {
  fetchStoreBundle,
  createOrderAtomic,
  formatJuiceVariant,
  getActiveFlashPromo,
  getProductEffectivePrice,
  hasContainerChoice,
  parseProductFlavors,
  parseProductMeta,
  subscribeRealtime,
  syncOrderPricing,
} from '../lib/store';
import ProductAvatar from '../components/ProductAvatar';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  formatBRL,
  formatCountdownLong,
  formatOrderNumber,
  getPromoStatus,
} from '../lib/format';

const CUSTOMER_STORAGE_KEY = 'casinha_de_vo_customer_v1';
const LAST_ORDER_KEY = 'casinha_de_vo_last_order_v1';

function makeCartKey(productId, flavor = '') {
  return `${productId}::${flavor || ''}`;
}

export default function MenuPage() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState(null);
  const [pools, setPools] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [now, setNow] = useState(() => new Date());

  // Carrinho: { [cartKey]: { productId, flavor, qty } }
  const [cart, setCart] = useState({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [flavorModalProduct, setFlavorModalProduct] = useState(null);
  const [selectedContainer, setSelectedContainer] = useState('Copo');
  const [unavailableFlavorNotice, setUnavailableFlavorNotice] = useState('');

  // Dados do cliente (lembrados no celular)
  const [customerName, setCustomerName] = useState('');
  const [customerWhatsapp, setCustomerWhatsapp] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [attemptKey, setAttemptKey] = useState('');
  const [lastOrder, setLastOrder] = useState(null);

  const loadData = async () => {
    try {
      const bundle = await fetchStoreBundle();
      setSettings(bundle.settings);
      setPools(bundle.pools);
      setProducts(bundle.products);
    } catch (err) {
      setErrorMsg(err.message || 'Erro ao carregar cardápio.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // Em produção (Supabase), evita gastar o limite de 200 conexões WebSocket simultâneas
    // com alunos que só estão olhando o cardápio — usa polling leve a cada 8s + atualização ao voltar à aba.
    // O Realtime instantâneo fica reservado para /caixa, /cozinha e /pedido/:id!
    const unsub = !isSupabaseConfigured ? subscribeRealtime(() => loadData()) : null;
    const poll = setInterval(() => loadData(), 8000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadData();
    };
    document.addEventListener('visibilitychange', onVisible);
    const clock = setInterval(() => setNow(new Date()), 1000);

    try {
      const savedCustomer = JSON.parse(localStorage.getItem(CUSTOMER_STORAGE_KEY) || '{}');
      if (savedCustomer.name) setCustomerName(savedCustomer.name);
      if (savedCustomer.whatsapp) setCustomerWhatsapp(savedCustomer.whatsapp);
      const savedLast = JSON.parse(localStorage.getItem(LAST_ORDER_KEY) || 'null');
      if (savedLast && savedLast.id && Date.now() - (savedLast.at || 0) < 6 * 3600 * 1000) {
        setLastOrder(savedLast);
      }
    } catch {
      // ignore
    }

    return () => {
      unsub?.();
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(clock);
    };
  }, []);

  const promo = useMemo(() => getPromoStatus(settings, now), [settings, now]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.is_active && !parseProductMeta(p).balcaoOnly),
    [products]
  );

  const categories = useMemo(() => {
    const seen = [];
    for (const p of activeProducts) {
      if (!seen.includes(p.category)) seen.push(p.category);
    }
    return ['Todos', ...seen];
  }, [activeProducts]);

  const poolMap = useMemo(() => {
    const m = {};
    for (const pool of pools) m[pool.id] = pool;
    return m;
  }, [pools]);

  const productMap = useMemo(() => {
    const m = {};
    for (const p of products) m[p.id] = p;
    return m;
  }, [products]);

  // Quanto o carrinho já está usando de cada pool compartilhado
  const poolUsedInCart = useMemo(() => {
    const map = {};
    for (const entry of Object.values(cart)) {
      const prod = productMap[entry.productId];
      if (prod?.stock_mode === 'shared' && prod.stock_pool_id) {
        map[prod.stock_pool_id] = (map[prod.stock_pool_id] || 0) + entry.qty;
      }
    }
    return map;
  }, [cart, productMap]);

  // Quanto o carrinho já está usando de cada produto (somando sabores)
  const productUsedInCart = useMemo(() => {
    const map = {};
    for (const entry of Object.values(cart)) {
      map[entry.productId] = (map[entry.productId] || 0) + entry.qty;
    }
    return map;
  }, [cart]);

  function getAvailableStock(prod) {
    if (!prod.is_available || !prod.is_active) return 0;
    if (prod.stock_mode === 'manual') return 999;
    if (prod.stock_mode === 'shared' && prod.stock_pool_id) {
      return Math.max(0, Number(poolMap[prod.stock_pool_id]?.stock_qty) || 0);
    }
    return Math.max(0, Number(prod.stock_qty) || 0);
  }

  function canAddMore(prod) {
    if (!settings?.is_open || settings?.orders_paused) return false;
    if (!prod.is_available) return false;
    if (prod.stock_mode === 'manual') return true;
    if (prod.stock_mode === 'shared' && prod.stock_pool_id) {
      const poolStock = Number(poolMap[prod.stock_pool_id]?.stock_qty) || 0;
      const inCart = poolUsedInCart[prod.stock_pool_id] || 0;
      return inCart < poolStock;
    }
    const used = productUsedInCart[prod.id] || 0;
    return used < (Number(prod.stock_qty) || 0);
  }

  function updateQty(prod, delta, flavor = '') {
    const key = makeCartKey(prod.id, flavor);
    setErrorMsg('');
    setAttemptKey('');

    if (delta > 0 && !canAddMore(prod)) return;

    setCart((prev) => {
      const cur = prev[key]?.qty || 0;
      const next = cur + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return {
        ...prev,
        [key]: { productId: prod.id, flavor, qty: next },
      };
    });
  }

  function handleAddClick(prod) {
    if (!canAddMore(prod)) return;
    const parsedFlavors = parseProductFlavors(prod);
    if (parsedFlavors.length > 0 || hasContainerChoice(prod)) {
      setSelectedContainer('Copo');
      setUnavailableFlavorNotice('');
      setFlavorModalProduct(prod);
      return;
    }
    updateQty(prod, 1, '');
  }

  const cartItemsDetailed = useMemo(() => {
    const nowMs = now.getTime();
    return Object.entries(cart)
      .map(([key, entry]) => {
        const prod = productMap[entry.productId];
        if (!prod) return null;
        const pricing = getProductEffectivePrice(prod, {
          priceMode: promo.active ? 'promo' : 'original',
          allowFlash: true,
          nowMs,
        });
        return {
          key,
          ...entry,
          product: prod,
          normalPrice: pricing.normalPrice,
          unitPrice: pricing.unitPrice,
          isFlash: pricing.isFlash,
          lineTotal: pricing.unitPrice * entry.qty,
          lineSavings: Math.max(0, (pricing.normalPrice - pricing.unitPrice) * entry.qty),
        };
      })
      .filter(Boolean);
  }, [cart, productMap, promo.active, now]);

  const cartCount = useMemo(
    () => cartItemsDetailed.reduce((sum, i) => sum + i.qty, 0),
    [cartItemsDetailed]
  );
  const cartTotal = useMemo(
    () => cartItemsDetailed.reduce((sum, i) => sum + i.lineTotal, 0),
    [cartItemsDetailed]
  );
  const cartSavings = useMemo(
    () => cartItemsDetailed.reduce((sum, i) => sum + i.lineSavings, 0),
    [cartItemsDetailed]
  );

  const visibleProducts = useMemo(() => {
    if (selectedCategory === 'Todos') return activeProducts;
    return activeProducts.filter((p) => p.category === selectedCategory);
  }, [activeProducts, selectedCategory]);

  const groupedByCategory = useMemo(() => {
    const groups = [];
    const map = {};
    for (const prod of visibleProducts) {
      if (!map[prod.category]) {
        map[prod.category] = [];
        groups.push({ category: prod.category, items: map[prod.category] });
      }
      map[prod.category].push(prod);
    }
    return groups;
  }, [visibleProducts]);

  async function handleCheckoutSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    if (!customerName.trim()) {
      setErrorMsg('Informe seu nome para identificarmos seu pedido no balcão.');
      return;
    }
    if (customerWhatsapp.replace(/\D/g, '').length < 10) {
      setErrorMsg('Informe seu WhatsApp com DDD (ex: 75 98888-7777).');
      return;
    }
    if (cartItemsDetailed.length === 0) {
      setErrorMsg('Seu carrinho está vazio.');
      return;
    }

    const idempotencyKey =
      attemptKey ||
      `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setAttemptKey(idempotencyKey);
    setSubmitting(true);

    try {
      localStorage.setItem(
        CUSTOMER_STORAGE_KEY,
        JSON.stringify({
          name: customerName.trim(),
          whatsapp: customerWhatsapp.trim(),
        })
      );

      let order = await createOrderAtomic({
        idempotencyKey,
        customerName: customerName.trim(),
        customerWhatsapp: customerWhatsapp.trim(),
        notes: notes.trim(),
        origin: 'online',
        paymentMethod: 'pix',
        items: cartItemsDetailed.map((i) => ({
          product_id: i.productId,
          flavor: i.flavor,
          qty: i.qty,
        })),
      });

      // Se houver Promoção Relâmpago ativa no carrinho, sincroniza o valor exato no pedido e QR Pix!
      if (
        cartItemsDetailed.some((i) => i.isFlash) &&
        Math.abs(Number(order.total) - cartTotal) > 0.009
      ) {
        const syncedItems = cartItemsDetailed.map((i) => ({
          product_id: i.productId,
          name: i.product.name,
          emoji: i.product.emoji,
          category: i.product.category,
          flavor: i.flavor || '',
          qty: i.qty,
          normal_price: i.normalPrice,
          unit_price: i.unitPrice,
          line_total: Number(i.lineTotal.toFixed(2)),
          prep_station: i.product.prep_station,
          stock_mode: i.product.stock_mode,
          stock_pool_id: i.product.stock_pool_id,
        }));
        const originalSub = cartItemsDetailed.reduce((s, i) => s + i.normalPrice * i.qty, 0);
        const synced = await syncOrderPricing(order.id, {
          items: syncedItems,
          subtotal: originalSub,
          discountTotal: Math.max(0, originalSub - cartTotal),
          total: cartTotal,
          isPromoApplied: true,
          eventLabel: 'Preço de Promoção Relâmpago aplicado ao pedido online',
        });
        if (synced) order = synced;
      }

      localStorage.setItem(
        LAST_ORDER_KEY,
        JSON.stringify({
          id: order.id,
          token: order.client_token,
          order_number: order.order_number,
          at: Date.now(),
        })
      );

      setCart({});
      setCheckoutOpen(false);
      navigate(`/pedido/${order.id}?t=${order.client_token}`);
    } catch (err) {
      setAttemptKey('');
      setErrorMsg(err.message || 'Não foi possível finalizar o pedido. Verifique o estoque.');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FBF3E7] text-[#3A2218] p-6">
        <img
          src="/logo.jpg"
          alt="Casinha de Vó"
          className="w-24 h-24 rounded-full shadow-lg border-4 border-[#F28C28] animate-pulse object-cover"
        />
        <p className="mt-4 font-display text-lg font-bold">Preparando o cardápio...</p>
      </div>
    );
  }

  const isBlocked = !settings?.is_open || settings?.orders_paused;

  return (
    <div className="min-h-screen pb-28">
      {/* Aviso discreto caso ainda esteja em Modo Demo Local */}
      {!isSupabaseConfigured && (
        <div className="bg-slate-900 text-slate-200 text-xs px-4 py-2 flex items-center justify-between gap-2">
          <span>
            <strong>Modo Teste Local</strong> (sem Supabase conectado ainda). Abra{' '}
            <Link to="/caixa" className="underline font-bold text-amber-300">
              /caixa
            </Link>{' '}
            em outra aba para testar em tempo real.
          </span>
        </div>
      )}

      {/* Banner Hero Liquid Glass 2026 */}
      <header className="relative overflow-hidden glass-header text-white">
        <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-[#9B2B1B]/30 blur-3xl pointer-events-none" />
        <div className="absolute -left-10 bottom-0 w-44 h-44 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />

        <div className="max-w-2xl mx-auto px-4 pt-5 pb-6 relative">
          <div className="flex items-center gap-4">
            <img
              src="/logo.jpg"
              alt="Casinha de Vó"
              className="w-18 h-18 sm:w-20 sm:h-20 rounded-2xl object-cover ring-1 ring-white/25 shadow-lg shrink-0 bg-white"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                {!settings?.is_open ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-red-500/20 text-red-200 border border-red-400/30">
                    <span className="w-2 h-2 rounded-full bg-red-400" />
                    Fechado agora
                  </span>
                ) : settings?.orders_paused ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/30">
                    <PauseCircle className="w-3.5 h-3.5" />
                    Pedidos pausados
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Aberto para pedidos
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight text-white">
                {settings?.store_name || 'Casinha de Vó'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-0.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                <span className="truncate">
                  {settings?.subtitle || 'Restaurante e Cafeteria'} • Retirada no balcão
                </span>
              </p>
            </div>
          </div>

          {/* Barra da Promoção até 20h */}
          {settings?.promo_enabled && (
            <div
              className={`mt-4 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 border ${
                promo.active
                  ? 'bg-white/10 border-white/15 text-white backdrop-blur-md'
                  : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="text-xs sm:text-sm font-medium">
                  {promo.active
                    ? `Preço especial para pedidos até as ${promo.cutoffLabel}`
                    : `Preço especial encerrado às ${promo.cutoffLabel} (valores normais)`}
                </span>
              </div>
              {promo.active && (
                <div className="inline-flex items-center gap-1.5 bg-amber-400/20 border border-amber-300/30 text-amber-200 font-mono text-xs sm:text-sm font-bold px-2.5 py-1 rounded-lg tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formatCountdownLong(promo.secondsRemaining)}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Banner do último pedido */}
      {lastOrder && (
        <div className="max-w-2xl mx-auto px-4 mt-3">
          <Link
            to={`/pedido/${lastOrder.id}?t=${lastOrder.token}`}
            className="flex items-center justify-between gap-3 glass-card hover:border-slate-300 rounded-2xl px-4 py-3 transition"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-900/5 border border-slate-200 text-slate-700 flex items-center justify-center">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500">Seu último pedido</p>
                <p className="text-sm font-bold text-slate-900">
                  Acompanhar Pedido {formatOrderNumber(lastOrder.order_number)}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-500" />
          </Link>
        </div>
      )}

      {/* Aviso de Pausa ou Loja Fechada */}
      {isBlocked && (
        <div className="max-w-2xl mx-auto px-4 mt-4">
          <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-4 flex items-start gap-3 text-amber-950 shadow-xs">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm">
                {!settings?.is_open
                  ? 'No momento estamos fechados.'
                  : 'Pedidos online temporariamente pausados'}
              </p>
              <p className="text-xs text-amber-900/80 mt-0.5">
                {!settings?.is_open
                  ? 'Assim que abrirmos o cardápio da noite, os botões de pedido serão liberados automaticamente.'
                  : settings?.pause_message ||
                    'Estamos organizando a fila da cozinha. Voltamos em alguns minutinhos!'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Navegação Horizontal Liquid Glass de Categorias */}
      <nav className="sticky top-0 z-20 glass-bar mt-3">
        <div className="max-w-2xl mx-auto px-4 py-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white/80 text-slate-600 border border-slate-200/80 hover:bg-white hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Lista de Produtos por Categoria */}
      <main className="max-w-2xl mx-auto px-4 pt-5 space-y-7">
        {/* BLOCO DESTAQUE: PROMOÇÃO RELÂMPAGO ATIVA */}
        {(() => {
          const nowMs = now.getTime();
          const flashEntries = activeProducts
            .map((p) => {
              const flash = getActiveFlashPromo(p, nowMs);
              if (!flash) return null;
              return { prod: p, flash };
            })
            .filter(Boolean);
          if (!flashEntries.length) return null;
          const soonestSec = Math.min(...flashEntries.map((e) => e.flash.secondsRemaining));

          return (
            <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 border border-amber-400/45 p-4 text-white shadow-xl space-y-3 animate-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center">
                    <Zap className="w-4 h-4 fill-current" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold tracking-tight text-white">
                      Promoção Relâmpago
                    </h2>
                    <p className="text-[11px] text-slate-300">
                      Ofertas especiais por tempo limitado neste turno
                    </p>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 bg-amber-400/20 border border-amber-300/40 text-amber-200 font-mono text-xs font-bold px-2.5 py-1 rounded-lg tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formatCountdownLong(soonestSec)}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {flashEntries.map(({ prod, flash }) => {
                  const avail = getAvailableStock(prod);
                  const soldOut = avail <= 0;
                  const qtyInCart = productUsedInCart[prod.id] || 0;
                  const parsedFlavors = parseProductFlavors(prod);
                  const hasChoices = parsedFlavors.length > 0 || hasContainerChoice(prod);
                  const normalPrice = Number(prod.normal_price);
                  const pct =
                    normalPrice > 0
                      ? Math.max(0, Math.round(((normalPrice - flash.price) / normalPrice) * 100))
                      : 0;
                  return (
                    <div
                      key={`flash-${prod.id}`}
                      className="rounded-2xl bg-white/10 border border-white/15 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <ProductAvatar product={prod} size="md" />
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-white truncate">{prod.name}</p>
                          <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                            {normalPrice > flash.price && (
                              <span className="text-xs text-slate-400 line-through font-mono">
                                {formatBRL(normalPrice)}
                              </span>
                            )}
                            <span className="font-mono text-base font-bold text-amber-300">
                              {formatBRL(flash.price)}
                            </span>
                            {pct > 0 && (
                              <span className="text-[10px] font-bold bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded">
                                -{pct}%
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={soldOut || isBlocked || !canAddMore(prod)}
                        onClick={() => handleAddClick(prod)}
                        className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 transition"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          {soldOut
                            ? 'Esgotado'
                            : hasChoices
                            ? qtyInCart > 0
                              ? `Alterar (${qtyInCart})`
                              : 'Escolher'
                            : qtyInCart > 0
                            ? `Adicionar (${qtyInCart})`
                            : 'Aproveitar'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {groupedByCategory.map(({ category, items }) => {
          const sharedPoolId = items.find((i) => i.stock_mode === 'shared')?.stock_pool_id;
          const sharedPool = sharedPoolId ? poolMap[sharedPoolId] : null;
          const sharedUsed = sharedPoolId ? poolUsedInCart[sharedPoolId] || 0 : 0;

          return (
            <section key={category} className="animate-fade-up">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-base font-bold text-slate-900 tracking-tight">
                  {category}
                </h2>
                {sharedPool && (
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border tabular-nums ${
                      sharedPool.stock_qty === 0
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : sharedPool.stock_qty <= 5
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {sharedPool.stock_qty === 0
                      ? 'Esgotados hoje'
                      : `${sharedPool.stock_qty} disponíveis no total${
                          sharedUsed > 0 ? ` (${sharedUsed} no carrinho)` : ''
                        }`}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3">
                {items.map((prod) => {
                  const avail = getAvailableStock(prod);
                  const soldOut = avail <= 0;
                  const qtyInCart = productUsedInCart[prod.id] || 0;
                  const pricing = getProductEffectivePrice(prod, {
                    priceMode: promo.active ? 'promo' : 'original',
                    allowFlash: true,
                    nowMs: now.getTime(),
                  });
                  const normalPrice = pricing.normalPrice;
                  const hasDiscount = pricing.isDiscounted;
                  const displayPrice = pricing.unitPrice;
                  const parsedFlavors = parseProductFlavors(prod);
                  const availableFlavors = parsedFlavors.filter((f) => f.available);
                  const hasContainer = hasContainerChoice(prod);
                  const hasChoices = parsedFlavors.length > 0 || hasContainer;

                  return (
                    <div
                      key={prod.id}
                      className={`rounded-2xl p-3.5 transition flex items-center justify-between gap-3 ${
                        soldOut
                          ? 'bg-slate-100/80 border border-slate-200/80 opacity-60'
                          : qtyInCart > 0
                          ? 'bg-white border border-slate-900 ring-1 ring-slate-900/15 shadow-md'
                          : 'glass-card hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <ProductAvatar
                          product={prod}
                          size="lg"
                          className={soldOut ? 'grayscale opacity-70' : ''}
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold text-[15px] text-slate-900 leading-snug">
                            {prod.name}
                          </h3>
                          {parsedFlavors.length > 0 ? (
                            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                              ({parsedFlavors.map((f) => f.name).join(', ')})
                              {hasContainer ? ' • Copo ou Jarra' : ''}
                            </p>
                          ) : parseProductMeta(prod).cleanDescription ? (
                            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                              {parseProductMeta(prod).cleanDescription}
                              {hasContainer ? ' • Copo ou Jarra' : ''}
                            </p>
                          ) : hasContainer ? (
                            <p className="text-xs text-slate-500 mt-0.5">Copo ou Jarra</p>
                          ) : null}

                          {/* Preço */}
                          <div className="flex flex-wrap items-baseline gap-2 mt-1.5 tabular-nums">
                            {hasDiscount && (
                              <span className="text-xs text-slate-400 line-through font-mono">
                                {formatBRL(normalPrice)}
                              </span>
                            )}
                            <span className="font-mono text-base font-bold text-[#9B2B1B]">
                              {formatBRL(displayPrice)}
                            </span>
                            {pricing.isFlash ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded">
                                <Zap className="w-2.5 h-2.5 fill-current" />
                                Relâmpago {pricing.discountPct > 0 ? `-${pricing.discountPct}%` : ''}
                              </span>
                            ) : hasDiscount ? (
                              <span className="text-[10px] font-bold uppercase tracking-wide bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded">
                                Até {promo.cutoffLabel}
                              </span>
                            ) : null}
                          </div>

                          {/* Indicador de Estoque */}
                          <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                            {soldOut ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200/80 px-2 py-0.5 rounded-full">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                                Esgotado
                              </span>
                            ) : prod.stock_mode === 'individual' ? (
                              <span
                                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                  avail <= 3
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    avail <= 3 ? 'bg-amber-500' : 'bg-emerald-500'
                                  }`}
                                />
                                {avail <= 3
                                  ? `Últimas ${avail} un.`
                                  : `${avail} disponíveis`}
                              </span>
                            ) : prod.stock_mode === 'shared' ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Disponível ({avail} un.)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-full">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Disponível hoje
                              </span>
                            )}
                            {parsedFlavors.length > 0 && !soldOut && (
                              <span className="text-[11px] text-slate-500 font-medium">
                                • {availableFlavors.length > 0
                                  ? `${availableFlavors.length} sabor(es) hoje`
                                  : 'Verificar disponibilidade'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Botões de Quantidade */}
                      <div className="shrink-0">
                        {soldOut || isBlocked ? (
                          <button
                            type="button"
                            disabled
                            className="px-3 py-2 rounded-xl bg-slate-200/80 text-slate-500 text-xs font-semibold cursor-not-allowed"
                          >
                            {soldOut ? 'Esgotado' : 'Pausado'}
                          </button>
                        ) : qtyInCart > 0 && !hasChoices ? (
                          <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-xl p-1">
                            <button
                              type="button"
                              onClick={() => updateQty(prod, -1, '')}
                              className="w-8 h-8 rounded-lg bg-white text-slate-700 flex items-center justify-center shadow-2xs active:scale-95 transition cursor-pointer"
                              aria-label="Remover"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-6 text-center font-mono font-bold text-sm text-slate-900">
                              {qtyInCart}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(prod, 1, '')}
                              disabled={!canAddMore(prod)}
                              className="w-8 h-8 rounded-lg bg-slate-900 disabled:bg-slate-300 text-white flex items-center justify-center shadow-2xs active:scale-95 transition cursor-pointer disabled:cursor-not-allowed"
                              aria-label="Adicionar"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAddClick(prod)}
                            disabled={!canAddMore(prod)}
                            className="px-3.5 py-2.5 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] disabled:bg-slate-300 text-white text-xs font-semibold flex items-center gap-1 shadow-xs active:scale-95 transition cursor-pointer disabled:cursor-not-allowed"
                          >
                            <Plus className="w-4 h-4" />
                            {hasChoices
                              ? qtyInCart > 0
                                ? `Alterar (${qtyInCart})`
                                : 'Escolher'
                              : 'Adicionar'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {/* Rodapé discreto */}
        <footer className="pt-4 pb-8 text-center text-xs text-slate-400 space-y-1">
          <p className="font-semibold text-slate-600">{settings?.store_name} • {settings?.address}</p>
          <p>
            Acesso da equipe:{' '}
            <Link to="/caixa" className="underline hover:text-slate-900 font-semibold">
              Painel do Caixa
            </Link>
          </p>
        </footer>
      </main>

      {/* Barra Flutuante Liquid Glass do Carrinho */}
      {cartCount > 0 && !isBlocked && (
        <div className="fixed bottom-0 inset-x-0 z-30 p-3 bg-gradient-to-t from-[#EEF2F6] via-[#EEF2F6]/90 to-transparent">
          <div className="max-w-2xl mx-auto">
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setCheckoutOpen(true);
              }}
              className="w-full glass-dark-card hover:bg-slate-900 text-white rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3 active:scale-[0.99] transition cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-[#9B2B1B] font-mono font-bold text-sm flex items-center justify-center">
                  {cartCount}
                </span>
                <div className="text-left">
                  <div className="font-semibold text-sm leading-tight">Ver carrinho e finalizar</div>
                  {cartSavings > 0 && (
                    <div className="text-[11px] text-amber-300 font-medium">
                      Você está economizando {formatBRL(cartSavings)}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 font-mono font-bold text-base">
                <span>{formatBRL(cartTotal)}</span>
                <ShoppingBag className="w-5 h-5" />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Modal de Escolha de Sabor e Copo/Jarra */}
      {flavorModalProduct && (() => {
        const modalFlavors = parseProductFlavors(flavorModalProduct);
        const modalHasContainer = hasContainerChoice(flavorModalProduct);
        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl animate-fade-up space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <ProductAvatar product={flavorModalProduct} size="sm" />
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {flavorModalProduct.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {modalFlavors.length > 0 && modalHasContainer
                        ? 'Escolha Copo ou Jarra e o sabor desejado'
                        : modalHasContainer
                        ? 'Escolha como deseja receber'
                        : 'Selecione o sabor desejado'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFlavorModalProduct(null)}
                  className="p-2 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Opção Copo ou Jarra (somente sucos 500ml) */}
              {modalHasContainer && modalFlavors.length > 0 && (
                <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-100 border border-slate-200">
                  {['Copo', 'Jarra'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSelectedContainer(opt)}
                      className={`py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        selectedContainer === opt
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-white text-slate-600 hover:text-slate-900'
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

              {unavailableFlavorNotice && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>{unavailableFlavorNotice}</span>
                </div>
              )}

              <div className="space-y-2 max-h-72 overflow-y-auto">
                {modalFlavors.length > 0 ? (
                  modalFlavors.map((flv) => {
                    const variantLabel = formatJuiceVariant(
                      flv.name,
                      modalHasContainer ? selectedContainer : ''
                    );
                    const k = makeCartKey(flavorModalProduct.id, variantLabel);
                    const q = cart[k]?.qty || 0;

                    if (!flv.available) {
                      return (
                        <button
                          key={flv.name}
                          type="button"
                          onClick={() =>
                            setUnavailableFlavorNotice(
                              `${flv.name}: verificar disponibilidade do sabor.`
                            )
                          }
                          className="w-full flex items-center justify-between p-3 rounded-xl border border-amber-200 bg-amber-50/50 text-left cursor-pointer hover:bg-amber-50 transition"
                        >
                          <span className="font-bold text-sm text-[#7A5948]">{flv.name}</span>
                          <span className="text-[11px] font-extrabold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-full">
                            Verificar disponibilidade
                          </span>
                        </button>
                      );
                    }

                    return (
                      <div
                        key={flv.name}
                        className="flex items-center justify-between p-3 rounded-xl border border-[#EBDCCB] bg-[#FFFBF5]"
                      >
                        <div>
                          <span className="font-bold text-sm text-[#3A2218]">{flv.name}</span>
                          {modalHasContainer && (
                            <span className="ml-1.5 text-[11px] font-bold text-[#7A5948]">
                              ({selectedContainer})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {q > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => updateQty(flavorModalProduct, -1, variantLabel)}
                                className="w-8 h-8 rounded-lg bg-white border border-[#E5D5C3] flex items-center justify-center text-[#9B2B1B] cursor-pointer"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="w-5 text-center font-extrabold text-sm">{q}</span>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setUnavailableFlavorNotice('');
                              updateQty(flavorModalProduct, 1, variantLabel);
                            }}
                            disabled={!canAddMore(flavorModalProduct)}
                            className="w-8 h-8 rounded-lg bg-[#9B2B1B] text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  ['Copo', 'Jarra'].map((opt) => {
                    const k = makeCartKey(flavorModalProduct.id, opt);
                    const q = cart[k]?.qty || 0;
                    return (
                      <div
                        key={opt}
                        className="flex items-center justify-between p-3 rounded-xl border border-[#EBDCCB] bg-[#FFFBF5]"
                      >
                        <span className="font-semibold text-sm text-slate-900 flex items-center gap-1.5">
                          {opt === 'Copo' ? (
                            <><CupSoda className="w-4 h-4 text-slate-500" /> Copo</>
                          ) : (
                            <><GlassWater className="w-4 h-4 text-slate-500" /> Jarra</>
                          )}
                        </span>
                        <div className="flex items-center gap-2">
                          {q > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => updateQty(flavorModalProduct, -1, opt)}
                                className="w-8 h-8 rounded-lg bg-white border border-[#E5D5C3] flex items-center justify-center text-[#9B2B1B] cursor-pointer"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="w-5 text-center font-extrabold text-sm">{q}</span>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => updateQty(flavorModalProduct, 1, opt)}
                            disabled={!canAddMore(flavorModalProduct)}
                            className="w-8 h-8 rounded-lg bg-[#9B2B1B] text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <button
                type="button"
                onClick={() => setFlavorModalProduct(null)}
                className="mt-4 w-full py-3 rounded-xl bg-[#3A2218] text-white font-bold text-sm cursor-pointer"
              >
                Confirmar seleção
              </button>
            </div>
          </div>
        );
      })()}

      {/* Drawer / Modal de Checkout */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#FFFDF9] w-full sm:max-w-lg max-h-[92vh] rounded-t-3xl sm:rounded-3xl flex flex-col shadow-2xl overflow-hidden animate-fade-up">
            <div className="px-5 py-4 border-b border-[#EBDCCB] flex items-center justify-between bg-[#FBF3E7]">
              <div>
                <h2 className="font-display text-xl font-bold text-[#3A2218]">
                  Finalizar Pedido
                </h2>
                <p className="text-xs text-[#7A5948]">
                  Retirada no balcão • Pagamento via Pix antecipado
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="p-2 rounded-full hover:bg-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCheckoutSubmit} className="overflow-y-auto p-5 space-y-5">
              {/* Itens do Carrinho */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A5948]">
                  Resumo dos itens
                </h3>
                {cartItemsDetailed.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 bg-white border border-[#EBDCCB] rounded-xl p-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#3A2218] truncate">
                        {item.product.emoji} {item.product.name}
                        {item.flavor ? ` (${item.flavor})` : ''}
                      </p>
                      <p className="text-xs text-[#7A5948]">
                        {formatBRL(item.unitPrice)} un. •{' '}
                        <strong className="text-[#9B2B1B]">{formatBRL(item.lineTotal)}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateQty(item.product, -1, item.flavor)}
                        className="w-7 h-7 rounded-lg bg-[#FBF3E7] text-[#9B2B1B] flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-5 text-center font-bold text-sm">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(item.product, 1, item.flavor)}
                        disabled={!canAddMore(item.product)}
                        className="w-7 h-7 rounded-lg bg-[#9B2B1B] disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Identificação do Aluno */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A5948]">
                  Seus dados
                </h3>
                <div>
                  <label className="block text-xs font-bold text-[#3A2218] mb-1">
                    Seu nome e sobrenome *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ex: Mariana Santos"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFCBB4] bg-white text-sm font-medium focus:outline-none focus:border-[#9B2B1B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#3A2218] mb-1">
                    Seu WhatsApp (com DDD) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerWhatsapp}
                    onChange={(e) => setCustomerWhatsapp(e.target.value)}
                    placeholder="Ex: 75 98888-7777"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFCBB4] bg-white text-sm font-medium focus:outline-none focus:border-[#9B2B1B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#3A2218] mb-1">
                    Observações (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ex: Sem milho, sem açúcar no café, retiro no intervalo..."
                    className="w-full px-3.5 py-2 rounded-xl border border-[#DFCBB4] bg-white text-sm focus:outline-none focus:border-[#9B2B1B] resize-none"
                  />
                </div>
              </div>

              {/* Aviso Pix Antecipado */}
              <div className="rounded-xl bg-[#478D96]/10 border border-[#478D96]/30 p-3 text-xs text-[#234F56] flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#2E6F78] shrink-0 mt-0.5" />
                <div>
                  <strong>Como funciona:</strong> Ao confirmar abaixo, seu estoque fica reservado por{' '}
                  <strong>{settings?.reservation_minutes || 6} minutos</strong>. Você copia o Pix
                  com o valor exato e envia o comprovante pelo WhatsApp com 1 toque.
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Totais + Botão Confirmar */}
              <div className="pt-2 border-t border-[#EBDCCB] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-[#7A5948]">Total a pagar via Pix</p>
                    {cartSavings > 0 && (
                      <p className="text-xs font-bold text-emerald-700">
                        Economia de {formatBRL(cartSavings)} aplicada
                      </p>
                    )}
                  </div>
                  <p className="font-display text-2xl font-extrabold text-[#9B2B1B]">
                    {formatBRL(cartTotal)}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={submitting || cartItemsDetailed.length === 0}
                  className="w-full py-3.5 rounded-2xl bg-[#9B2B1B] hover:bg-[#822214] disabled:opacity-50 text-white font-extrabold text-sm shadow-lg shadow-[#9B2B1B]/25 flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  {submitting ? (
                    'Reservando estoque...'
                  ) : (
                    <>
                      <span>Reservar pedido e ir para o Pix</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
