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
} from 'lucide-react';
import {
  fetchStoreBundle,
  fetchTodayOrders,
  subscribeRealtime,
  updateOrderStatus,
} from '../lib/store';
import { isSupabaseConfigured } from '../lib/supabase';
import { formatElapsed, formatOrderNumber, formatTimeBR } from '../lib/format';
import { playPixReportedSound, unlockAudio } from '../lib/sound';

export default function KitchenPage() {
  const [settings, setSettings] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [busyId, setBusyId] = useState(null);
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
        for (const o of todayOrders) {
          if (o.status === 'preparing' && !knownPreparingRef.current.has(o.id)) {
            knownPreparingRef.current.add(o.id);
            if (soundEnabled) {
              playPixReportedSound(0.4);
            }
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

  // Soma consolidada de tudo que precisa ser preparado agora na cozinha
  const batchSummary = useMemo(() => {
    const counts = {};
    for (const o of preparingOrders) {
      for (const it of o.items || []) {
        if (it.prep_station !== 'balcao') {
          const label = it.flavor ? `${it.name} (${it.flavor})` : it.name;
          counts[label] = (counts[label] || 0) + (Number(it.qty) || 0);
        }
      }
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [preparingOrders]);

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
              onClick={() => {
                unlockAudio();
                setAudioUnlocked(true);
                setSoundEnabled((v) => {
                  const next = !v;
                  if (next) playPixReportedSound(0.3);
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
              playPixReportedSound(0.3);
            }}
            className="w-full py-3 px-4 rounded-2xl bg-[#F4B942] text-[#2B150B] font-extrabold text-sm flex items-center justify-center gap-2 shadow cursor-pointer"
          >
            <Volume2 className="w-5 h-5" />
            <span>Toque aqui para ativar o aviso sonoro de novos pedidos</span>
          </button>
        )}

        {/* Total Consolidado (Fritar / Preparar em Lote) */}
        {batchSummary.length > 0 && (
          <section className="rounded-2xl bg-[#332017] border border-[#F28C28]/45 p-4 space-y-2.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#F4B942]">
              🔥 Total pendente para fazer agora (todos os pedidos)
            </p>
            <div className="flex flex-wrap gap-2">
              {batchSummary.map(([name, qty]) => (
                <div
                  key={name}
                  className="px-3.5 py-2 rounded-xl bg-[#1F1510] border border-[#5B3B2B] flex items-center gap-2"
                >
                  <span className="text-xl font-black text-[#F4B942]">{qty}x</span>
                  <span className="text-sm font-bold text-[#FFF8EF]">{name}</span>
                </div>
              ))}
            </div>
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
                          <div className="text-xs text-[#6B4E3D] bg-[#FBF3E7] rounded-xl px-3 py-2">
                            <span className="font-extrabold uppercase">Balcão separa: </span>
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

        {/* Últimos prontos aguardando retirada */}
        {readyOrders.length > 0 && (
          <section className="pt-2 space-y-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
              🟢 Já marcados como prontos ({readyOrders.length} aguardando aluno retirar)
            </h2>
            <div className="flex flex-wrap gap-2">
              {readyOrders.map((o) => (
                <div
                  key={o.id}
                  className="px-3.5 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-sm font-bold text-emerald-100"
                >
                  <span className="font-black text-emerald-300 mr-1.5">
                    {formatOrderNumber(o.order_number)}
                  </span>
                  {o.customer_name}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
