import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChefHat,
  CheckCircle2,
  Clock,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  RefreshCw,
  Maximize2,
  Minimize2,
  Sun,
  History,
  RotateCcw,
  X,
  Flame,
} from 'lucide-react';
import {
  fetchStoreBundle,
  fetchTodayOrders,
  subscribeRealtime,
  updateOrderStatus,
} from '../lib/store';
import ProductAvatar from '../components/ProductAvatar';
import { isSupabaseConfigured } from '../lib/supabase';
import { formatElapsed, formatOrderNumber, formatTimeBR } from '../lib/format';
import {
  clearKitchenRingQueue,
  enqueueKitchenPhoneRing,
  playKitchenRetroRingOnce,
  unlockAudio,
} from '../lib/sound';

const CATEGORY_ORDER = ['Pastéis', 'Beijus', 'Salgados', 'Cafés', 'Doces', 'Bebidas'];

function shortenVariantLabel(name = '', category = '', flavor = '') {
  let clean = String(name).trim();
  const catLower = String(category).toLowerCase();

  if (catLower.includes('past')) {
    clean = clean.replace(/^past[eé]is?\s+(de\s+|com\s+)?/i, '');
  } else if (catLower.includes('beiju')) {
    clean = clean.replace(/^beijus?\s+(de\s+|com\s+)?/i, '');
  } else if (catLower.includes('caf')) {
    clean = clean.replace(/^caf[eé]s?\s+/i, '');
    clean = clean.replace(/\s*\(\d+\s*ml\)/i, '');
  } else if (catLower.includes('bebida')) {
    clean = clean.replace(/\s*\((lata|300\s*ml|350\s*ml)\)/i, '');
  }

  clean = clean.trim();
  if (!clean) clean = String(name).trim();
  // Capitaliza primeira letra
  clean = clean.charAt(0).toUpperCase() + clean.slice(1);
  if (flavor) {
    return `${clean} (${flavor})`;
  }
  return clean;
}

export default function KitchenPage() {
  const [settings, setSettings] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [summaryFilter, setSummaryFilter] = useState('all'); // all | cozinha | balcao
  const [historyOpen, setHistoryOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wakeLocked, setWakeLocked] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [realtimeStatus, setRealtimeStatus] = useState(
    isSupabaseConfigured ? 'CONNECTING' : 'DEMO_LOCAL'
  );

  const knownPreparingRef = useRef(new Set());
  const initializedRef = useRef(false);

  const loadData = useCallback(async () => {
    try {
      const [bundle, todayOrders] = await Promise.all([
        fetchStoreBundle(),
        fetchTodayOrders(),
      ]);
      setSettings(bundle.settings);
      setOrders(todayOrders);

      if (!initializedRef.current) {
        for (const o of todayOrders) {
          if (o.status === 'preparing') knownPreparingRef.current.add(o.id);
        }
        initializedRef.current = true;
      } else {
        // Ordena novos pedidos pela numeração para tocar em fila respeitando a ordem exata
        const newlyArrived = todayOrders
          .filter((o) => o.status === 'preparing' && !knownPreparingRef.current.has(o.id))
          .sort((a, b) => a.order_number - b.order_number);

        for (const o of newlyArrived) {
          knownPreparingRef.current.add(o.id);
          if (soundEnabled) {
            enqueueKitchenPhoneRing();
          }
        }
      }
    } catch (err) {
      console.error('Erro na tela da cozinha:', err);
    } finally {
      setLoading(false);
    }
  }, [soundEnabled]);

  useEffect(() => {
    loadData();
    const unsub = subscribeRealtime(
      () => loadData(),
      (st) => setRealtimeStatus(st)
    );
    const poll = setInterval(() => loadData(), 8000);
    const tick = setInterval(() => setNowMs(Date.now()), 1000);

    const onOn = () => setIsOnline(true);
    const onOff = () => setIsOnline(false);
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener('online', onOn);
    window.addEventListener('offline', onOff);
    document.addEventListener('fullscreenchange', onFs);

    // Mantém a tela do tablet/iPad/celular acesa durante o expediente (Wake Lock API)
    let wakeLockSentinel = null;
    async function requestWakeLock() {
      try {
        if ('wakeLock' in navigator) {
          wakeLockSentinel = await navigator.wakeLock.request('screen');
          setWakeLocked(true);
          wakeLockSentinel.addEventListener('release', () => setWakeLocked(false));
        }
      } catch {
        setWakeLocked(false);
      }
    }
    requestWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      unsub?.();
      clearInterval(poll);
      clearInterval(tick);
      window.removeEventListener('online', onOn);
      window.removeEventListener('offline', onOff);
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('visibilitychange', onVisibility);
      wakeLockSentinel?.release?.().catch(() => {});
    };
  }, [loadData]);

  // Fila da cozinha: pedidos em preparo ordenados do mais antigo para o mais novo
  const preparingOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'preparing')
        .sort((a, b) => a.order_number - b.order_number),
    [orders]
  );

  const readyOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'ready')
        .sort((a, b) => b.order_number - a.order_number),
    [orders]
  );

  // Histórico completo de pedidos já finalizados pela cozinha (Prontos + Entregues)
  const historyOrders = useMemo(
    () =>
      orders
        .filter((o) => ['ready', 'delivered'].includes(o.status))
        .sort((a, b) => {
          const tA = new Date(a.ready_at || a.updated_at || a.created_at).getTime();
          const tB = new Date(b.ready_at || b.updated_at || b.created_at).getTime();
          return tB - tA;
        }),
    [orders]
  );

  // Resumo rápido agrupado por categoria (ex: 10 Pastéis -> 3 Carne, 2 Frango, 5 Misto)
  const groupedSummary = useMemo(() => {
    const byCategory = {};
    let totalUnits = 0;

    for (const o of preparingOrders) {
      for (const it of o.items || []) {
        const station = it.prep_station === 'balcao' ? 'balcao' : 'cozinha';
        if (summaryFilter === 'cozinha' && station !== 'cozinha') continue;
        if (summaryFilter === 'balcao' && station !== 'balcao') continue;

        const qty = Number(it.qty) || 0;
        if (qty <= 0) continue;

        const category = it.category || (station === 'cozinha' ? 'Cozinha' : 'Cantina / Balcão');
        const emoji = it.emoji || (station === 'cozinha' ? '🍳' : '☕');

        if (!byCategory[category]) {
          byCategory[category] = {
            category,
            emoji,
            station,
            totalQty: 0,
            variantsMap: {},
          };
        }

        byCategory[category].totalQty += qty;
        if (station === 'cozinha') byCategory[category].station = 'cozinha';
        totalUnits += qty;

        const shortLabel = shortenVariantLabel(it.name, category, it.flavor);
        byCategory[category].variantsMap[shortLabel] =
          (byCategory[category].variantsMap[shortLabel] || 0) + qty;
      }
    }

    const categories = Object.values(byCategory)
      .map((group) => ({
        ...group,
        variants: Object.entries(group.variantsMap)
          .map(([label, qty]) => ({ label, qty }))
          .sort((a, b) => b.qty - a.qty || a.label.localeCompare(b.label)),
      }))
      .sort((a, b) => {
        const idxA = CATEGORY_ORDER.indexOf(a.category);
        const idxB = CATEGORY_ORDER.indexOf(b.category);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        if (a.station !== b.station) return a.station === 'cozinha' ? -1 : 1;
        return b.totalQty - a.totalQty;
      });

    return { categories, totalUnits };
  }, [preparingOrders, summaryFilter]);

  async function handleMarkReady(order) {
    if (busyId) return;
    unlockAudio();
    setAudioUnlocked(true);
    setBusyId(order.id);
    try {
      await updateOrderStatus(
        order.id,
        'ready',
        'Cozinha marcou pedido como PRONTO para retirada'
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkDelivered(order) {
    if (busyId) return;
    setBusyId(order.id);
    try {
      await updateOrderStatus(
        order.id,
        'delivered',
        'Cozinha (2º balcão) marcou pedido como ENTREGUE ao cliente'
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  async function handleReturnToPreparing(order) {
    if (busyId) return;
    if (
      order.status === 'delivered' &&
      !window.confirm(
        `O pedido ${formatOrderNumber(order.order_number)} já consta como ENTREGUE no caixa. Deseja mesmo voltar ele para Em Preparo?`
      )
    ) {
      return;
    }
    setBusyId(order.id);
    try {
      // Marca como já conhecido para não tocar telefone de novo ao devolver manualmente
      knownPreparingRef.current.add(order.id);
      await updateOrderStatus(
        order.id,
        'preparing',
        'Cozinha retornou o pedido para Em Preparo (conferência)'
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#1F1510] text-[#FFF8EF] flex items-center justify-center p-6">
        <p className="font-display text-lg font-bold">Carregando Painel da Cozinha...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#1F1510] text-[#FFF8EF] pb-12">
      {!isOnline && (
        <div className="bg-red-600 text-white px-4 py-3 text-center text-sm font-extrabold flex items-center justify-center gap-2">
          <WifiOff className="w-5 h-5" />
          <span>Sem internet! Verifique o Wi-Fi do celular.</span>
        </div>
      )}

      {/* Cabeçalho Alto Contraste para Celular, Tablet e iPad */}
      <header className="sticky top-0 z-20 bg-[#2C1B13] border-b border-[#4A2E21] px-4 sm:px-6 py-3 shadow-lg">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#F28C28] text-[#2B150B] flex items-center justify-center shrink-0">
              <ChefHat className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-lg sm:text-xl font-extrabold leading-none">
                  Cozinha — {settings?.store_name || 'Casinha de Vó'}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    !isOnline
                      ? 'bg-red-500/30 text-red-200'
                      : realtimeStatus === 'SUBSCRIBED'
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'bg-amber-500/25 text-amber-200'
                  }`}
                >
                  <Wifi className="w-3 h-3" />
                  {!isOnline
                    ? 'Offline'
                    : realtimeStatus === 'SUBSCRIBED'
                    ? 'Ao vivo'
                    : realtimeStatus === 'DEMO_LOCAL'
                    ? 'Demo'
                    : 'Conectando'}
                </span>
              </div>
              <p className="text-xs text-[#E7C9AB] mt-0.5">
                {preparingOrders.length}{' '}
                {preparingOrders.length === 1 ? 'pedido para preparar' : 'pedidos para preparar'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {wakeLocked && (
              <span
                className="hidden md:inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-200 border border-amber-400/25"
                title="Tela mantida acesa automaticamente"
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Tela ativa</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#FFF8EF] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer touch-manipulation"
              title="Ver histórico de pedidos marcados como prontos e conferir/desfazer"
            >
              <History className="w-4 h-4 text-[#F4B942]" />
              <span>Histórico</span>
              {historyOrders.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#F4B942] text-[#26160F] text-[10px] font-black">
                  {historyOrders.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                unlockAudio();
                setAudioUnlocked(true);
                setSoundEnabled((v) => {
                  const next = !v;
                  if (next) playKitchenRetroRingOnce(0.35);
                  else clearKitchenRingQueue();
                  return next;
                });
              }}
              className={`px-3 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer touch-manipulation ${
                soundEnabled && audioUnlocked
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#F28C28] text-[#2B150B]'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span className="hidden sm:inline">
                {!audioUnlocked ? 'Ativar Som' : soundEnabled ? 'Som ON' : 'Mudo'}
              </span>
            </button>

            {typeof document !== 'undefined' && document.documentElement?.requestFullscreen && (
              <button
                type="button"
                onClick={() => {
                  if (document.fullscreenElement) {
                    document.exitFullscreen().catch(() => {});
                  } else {
                    document.documentElement.requestFullscreen().catch(() => {});
                  }
                }}
                className="hidden sm:flex p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#FFF8EF] cursor-pointer touch-manipulation"
                title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia (Tablet / iPad)'}
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => loadData()}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#FFF8EF] cursor-pointer touch-manipulation"
              title="Atualizar"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 space-y-5">
        {/* Aviso 1 toque para destravar áudio no celular */}
        {!audioUnlocked && (
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              setAudioUnlocked(true);
              playKitchenRetroRingOnce(0.35);
            }}
            className="w-full py-3 px-4 rounded-2xl bg-[#F4B942] text-[#2B150B] font-extrabold text-sm flex items-center justify-center gap-2 shadow cursor-pointer"
          >
            <Volume2 className="w-5 h-5" />
            <span>Toque aqui para ativar o toque de telefone (3s) para novos pedidos</span>
          </button>
        )}

        {/* BLOCO EM DESTAQUE: RESUMO RÁPIDO DE PRODUÇÃO (ATUALIZA AO VIVO) */}
        {preparingOrders.length > 0 && (
          <section className="rounded-3xl bg-slate-900/95 border border-amber-400/50 p-4 sm:p-5 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs sm:text-sm font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  <Flame className="w-4 h-4 text-orange-400 shrink-0" />
                  <span>RESUMO RÁPIDO — PREPARAR AGORA</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-mono text-xs font-bold">
                    {groupedSummary.totalUnits}{' '}
                    {groupedSummary.totalUnits === 1 ? 'item' : 'itens'}
                  </span>
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Soma automática de todos os {preparingOrders.length}{' '}
                  {preparingOrders.length === 1 ? 'pedido em preparo' : 'pedidos em preparo'} — atualiza ao vivo
                </p>
              </div>

              {/* Filtro rápido Tudo / Cozinha / Cantina */}
              <div className="flex items-center gap-1 bg-slate-950/90 p-1 rounded-xl border border-slate-700/80">
                {[
                  { id: 'all', label: 'Tudo' },
                  { id: 'cozinha', label: 'Cozinha' },
                  { id: 'balcao', label: 'Cantina / Cafés' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSummaryFilter(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer touch-manipulation ${
                      summaryFilter === opt.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {groupedSummary.categories.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Nenhum item pendente neste filtro.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {groupedSummary.categories.map((group) => (
                  <div
                    key={group.category}
                    className="rounded-2xl bg-slate-950/80 border border-slate-700/80 p-3.5 flex flex-col gap-2.5 shadow-inner"
                  >
                    {/* Total da Categoria com foto real */}
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProductAvatar product={{ name: group.category, category: group.category }} size="sm" />
                        <span className="text-sm sm:text-base font-bold uppercase tracking-wide text-white truncate">
                          {group.category}
                        </span>
                      </div>
                      <span className="min-w-11 px-2.5 py-1 rounded-xl bg-amber-400 text-slate-950 font-mono font-bold text-2xl leading-none text-center shrink-0">
                        {group.totalQty}
                      </span>
                    </div>

                    {/* Quebra sintética por sabor / tamanho */}
                    <div className="flex flex-wrap gap-1.5">
                      {group.variants.map((v) => (
                        <div
                          key={v.label}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700/70"
                        >
                          <span className="font-mono text-base font-bold text-amber-400 leading-none">
                            {v.qty}x
                          </span>
                          <span className="text-xs sm:text-sm font-semibold text-slate-100 leading-tight">
                            {v.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Fila de Pedidos em Preparo */}
        <section className="space-y-3">
          {preparingOrders.length === 0 ? (
            <div className="rounded-3xl bg-[#2A1C15] border border-[#422B20] py-16 px-6 text-center space-y-2">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
              <h2 className="font-display text-2xl font-bold text-[#FFF8EF]">
                Tudo em dia na cozinha!
              </h2>
              <p className="text-sm text-[#D6B89C]">
                Assim que o caixa confirmar um novo pedido, ele aparece aqui automaticamente.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
              {preparingOrders.map((order) => {
                const kitchenItems = (order.items || []).filter(
                  (i) => i.prep_station !== 'balcao'
                );
                const counterItems = (order.items || []).filter(
                  (i) => i.prep_station === 'balcao'
                );
                const isBusy = busyId === order.id;

                return (
                  <article
                    key={order.id}
                    className="rounded-3xl bg-[#FFFDF9] text-[#3A2218] border-2 border-[#F28C28] shadow-xl overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      {/* Cabeçalho do Cartão com Número Gigante */}
                      <div className="px-4 py-3 bg-[#FFF4E4] border-b border-[#F0DCC3] flex items-center justify-between gap-2">
                        <div>
                          <span className="font-display text-4xl font-black text-[#9B2B1B] leading-none">
                            {formatOrderNumber(order.order_number)}
                          </span>
                          <p className="font-extrabold text-base text-[#3A2218] mt-1">
                            {order.customer_name}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="inline-block text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-[#3A2218] text-[#FFF8EF]">
                            {order.origin === 'balcao' ? 'BALCÃO' : 'ONLINE'}
                          </span>
                          <p className="text-xs font-bold text-[#7A5948] mt-1.5 flex items-center justify-end gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {formatTimeBR(order.confirmed_at || order.created_at)} •{' '}
                              {formatElapsed(order.confirmed_at || order.created_at, nowMs)}
                            </span>
                          </p>
                        </div>
                      </div>

                      {/* Itens da Cozinha */}
                      <div className="p-4 space-y-3">
                        {kitchenItems.length > 0 ? (
                          <div className="space-y-2">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-orange-800">
                              🍳 Preparar na cozinha
                            </p>
                            {kitchenItems.map((it, idx) => (
                              <div
                                key={idx}
                                className="flex items-center gap-2.5 text-lg font-extrabold text-[#2B150B] bg-orange-50 border border-orange-200 rounded-xl px-3 py-2"
                              >
                                <span className="min-w-8 h-8 px-2 rounded-lg bg-[#9B2B1B] text-white flex items-center justify-center text-base font-black">
                                  {it.qty}x
                                </span>
                                <span className="leading-snug">
                                  {it.name}
                                  {it.flavor ? ` (${it.flavor})` : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm font-bold text-sky-900 bg-sky-50 border border-sky-200 rounded-xl p-3">
                            ℹ️ Somente itens de balcão/bebidas neste pedido.
                          </p>
                        )}

                        {counterItems.length > 0 && (
                          <div className="text-sm font-bold text-[#4E3427] bg-[#FBF3E7] border border-[#EAD7C0] rounded-xl px-3 py-2">
                            <span className="font-extrabold uppercase text-[#9B2B1B]">Cantina / Balcão: </span>
                            {counterItems
                              .map((it) => `${it.qty}x ${it.name}${it.flavor ? ` (${it.flavor})` : ''}`)
                              .join(' • ')}
                          </div>
                        )}

                        {order.notes && (
                          <div className="rounded-xl bg-amber-200 border-2 border-amber-500 p-3 text-sm font-extrabold text-amber-950">
                            📝 OBS: {order.notes}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Botão Gigante de PRONTO */}
                    <div className="p-4 pt-0">
                      <button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => handleMarkReady(order)}
                        className="w-full min-h-[56px] py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50 text-white font-black text-base sm:text-lg tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 transition cursor-pointer touch-manipulation"
                      >
                        <CheckCircle2 className="w-6 h-6" />
                        <span>{isBusy ? 'Avisando o caixa...' : 'PEDIDO PRONTO!'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Prontos aguardando retirada (com botão ENTREGUE para o 2º balcão da cozinha!) */}
        {readyOrders.length > 0 && (
          <section className="pt-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-emerald-300">
                🟢 Prontos para Retirada ({readyOrders.length} — entregue no 2º balcão ou no caixa)
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {readyOrders.map((o) => (
                <div
                  key={o.id}
                  className="rounded-2xl bg-emerald-950/60 border-2 border-emerald-500/50 p-3.5 flex flex-col justify-between gap-3 text-emerald-50 shadow"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-2xl font-black text-emerald-300 leading-none">
                        {formatOrderNumber(o.order_number)}
                      </span>
                      <span className="text-[11px] font-bold text-emerald-200/80">
                        Pronto às {formatTimeBR(o.ready_at || o.updated_at)}
                      </span>
                    </div>
                    <p className="font-extrabold text-sm text-white truncate">
                      {o.customer_name}
                    </p>
                    <p className="text-xs text-emerald-100/85 line-clamp-2">
                      {(o.items || [])
                        .map((it) => `${it.qty}x ${it.name}${it.flavor ? ` (${it.flavor})` : ''}`)
                        .join(' • ')}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() => handleReturnToPreparing(o)}
                      className="py-2.5 px-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer touch-manipulation"
                      title="Voltar para Em Preparo"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Voltar</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() => handleMarkDelivered(o)}
                      className="col-span-2 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#072617] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation shadow"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>ENTREGUE</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
      {/* MODAL DE HISTÓRICO DA COZINHA (CONFERIR ITENS E DESFAZER "PRONTO") */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 overflow-hidden overscroll-none">
          <div className="bg-[#2A1B14] text-[#FFF8EF] w-full max-w-3xl max-h-[90vh] rounded-3xl border-2 border-[#5B3B2B] shadow-2xl flex flex-col overflow-hidden animate-fade-up">
            <div className="px-5 py-4 bg-[#1F140E] border-b border-[#4A2E21] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <History className="w-5 h-5 text-[#F4B942]" />
                <div>
                  <h2 className="font-display text-lg font-extrabold leading-tight">
                    Histórico da Cozinha — Hoje ({historyOrders.length})
                  </h2>
                  <p className="text-xs text-[#D6B89C]">
                    Confira os itens de qualquer pedido já finalizado ou volte para Em Preparo se marcou sem querer
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3">
              {historyOrders.length === 0 ? (
                <p className="text-center text-sm text-[#D6B89C] py-12">
                  Nenhum pedido marcado como pronto ainda hoje.
                </p>
              ) : (
                historyOrders.map((o) => {
                  const isDelivered = o.status === 'delivered';
                  return (
                    <div
                      key={o.id}
                      className="rounded-2xl bg-[#FFFDF9] text-[#3A2218] border border-[#E5D3BE] p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFE2D2]">
                        <div className="flex items-center gap-2.5">
                          <span className="font-display text-2xl font-black text-[#9B2B1B]">
                            {formatOrderNumber(o.order_number)}
                          </span>
                          <div>
                            <p className="font-extrabold text-sm leading-tight">
                              {o.customer_name}
                            </p>
                            <p className="text-[11px] text-[#7A5948]">
                              Pronto às {formatTimeBR(o.ready_at || o.updated_at)} •{' '}
                              {o.origin === 'balcao' ? 'Balcão' : 'Online'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full ${
                              isDelivered
                                ? 'bg-sky-100 text-sky-900'
                                : 'bg-emerald-100 text-emerald-900'
                            }`}
                          >
                            {isDelivered ? '🔵 Entregue' : '🟢 Pronto'}
                          </span>
                          {!isDelivered && (
                            <button
                              type="button"
                              disabled={Boolean(busyId)}
                              onClick={() => handleMarkDelivered(o)}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer touch-manipulation"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Entregue</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={Boolean(busyId)}
                            onClick={() => handleReturnToPreparing(o)}
                            className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer touch-manipulation"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Voltar p/ Preparo</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {(o.items || []).map((it, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-lg bg-[#FBF3E7] border border-[#EAD7C0] text-xs font-bold text-[#3A2218]"
                          >
                            {it.qty}x {it.name}
                            {it.flavor ? ` (${it.flavor})` : ''}
                          </span>
                        ))}
                      </div>

                      {o.notes && (
                        <p className="text-xs font-bold bg-amber-100 text-amber-950 px-2.5 py-1.5 rounded-lg">
                          📝 OBS: {o.notes}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
