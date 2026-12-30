import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Volume2,
  VolumeX,
  PauseCircle,
  PlayCircle,
  Focus,
  Store,
  Printer,
  MessageCircle,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wifi,
  WifiOff,
  ChefHat,
  Package,
  BarChart3,
  LayoutGrid,
  Share2,
  Check,
  Copy,
  X,
  Lock,
  Search,
  RefreshCw,
  Mic,
  MicOff,
  ExternalLink,
  Ban,
  Wallet,
} from 'lucide-react';
import {
  archiveClosedRegister,
  cancelOrderAtomic,
  confirmOrderPayment,
  fetchStoreBundle,
  fetchTodayOrders,
  getCaixaLocalPrefs,
  getClosedRegistersHistory,
  getHeldOrders,
  getNotifiedOrdersMap,
  getTodayCashSession,
  incrementPrintCount,
  markOrderNotified,
  saveCaixaLocalPrefs,
  saveTodayCashSession,
  subscribeRealtime,
  updateOrderPaymentMethod,
  updateOrderStatus,
  updateStoreSettings,
} from '../lib/store';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  buildWhatsAppReadyText,
  formatBRL,
  formatCountdownShort,
  formatElapsed,
  formatOrderNumber,
  formatTimeBR,
  getMinutesSince,
  openWhatsAppDirect,
  shortCustomerName,
} from '../lib/format';
import {
  clearVoiceQueue,
  enqueueVoiceAnnouncement,
  playOrderReadySound,
  playPixReportedSound,
  playReminderSound,
  setPreferredVoiceName,
  unlockAudio,
} from '../lib/sound';
import ThermalTicket from '../components/ThermalTicket';
import PosSaleModal from '../components/PosSaleModal';
import StockManagerTab from '../components/StockManagerTab';
import CashClosingTab from '../components/CashClosingTab';
import CashRegisterModal from '../components/CashRegisterModal';

const AUTH_SESSION_KEY = 'casinha_de_vo_caixa_unlocked_v1';

const STATUS_META = {
  awaiting_pix: {
    label: 'Aguardando Pix',
    badge: 'bg-stone-200 text-stone-800',
    border: 'border-stone-300',
  },
  pix_reported: {
    label: 'Conferir Pix',
    badge: 'bg-amber-200 text-amber-950',
    border: 'border-amber-400',
  },
  preparing: {
    label: 'Em Preparo',
    badge: 'bg-orange-200 text-orange-950',
    border: 'border-orange-400',
  },
  ready: {
    label: 'Pronto p/ Retirada',
    badge: 'bg-emerald-200 text-emerald-950',
    border: 'border-emerald-500',
  },
  delivered: {
    label: 'Entregue',
    badge: 'bg-sky-100 text-sky-900',
    border: 'border-sky-300',
  },
  cancelled: {
    label: 'Cancelado',
    badge: 'bg-red-100 text-red-800',
    border: 'border-red-300',
  },
  expired: {
    label: 'Expirado',
    badge: 'bg-stone-100 text-stone-600',
    border: 'border-stone-200',
  },
};

export default function CaixaPage() {
  const [settings, setSettings] = useState(null);
  const [pools, setPools] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  // Autenticação simples por PIN (protegido caso o navegador bloqueie sessionStorage/cookies)
  const [unlocked, setUnlocked] = useState(() => {
    try {
      return sessionStorage.getItem(AUTH_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Interface & TDAH
  const [activeTab, setActiveTab] = useState('kanban'); // kanban | estoque | fechamento
  const [focusMode, setFocusMode] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [caixaPrefs, setCaixaPrefs] = useState(() => getCaixaLocalPrefs());
  const [notifiedMap, setNotifiedMap] = useState(() => getNotifiedOrdersMap());
  const [searchTerm, setSearchTerm] = useState('');
  const [showArchive, setShowArchive] = useState(false);

  // Modais e Impressão
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [posOpen, setPosOpen] = useState(false);
  const [posInitialView, setPosInitialView] = useState('consumer');
  const [heldCount, setHeldCount] = useState(() => getHeldOrders().length);
  const [cashSession, setCashSession] = useState(() => getTodayCashSession());
  const [closedRegisters, setClosedRegisters] = useState(() => getClosedRegistersHistory());
  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [printJob, setPrintJob] = useState(null); // { order, isReprint }
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedKitchenLink, setCopiedKitchenLink] = useState(false);
  const [copiedReadyId, setCopiedReadyId] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Conectividade e Relógio
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [realtimeStatus, setRealtimeStatus] = useState(
    isSupabaseConfigured ? 'CONNECTING' : 'DEMO_LOCAL'
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Controle de sons já disparados (evita tocar repetido)
  const knownPixReportedRef = useRef(new Set());
  const knownReadyRef = useRef(new Set());
  const initialLoadDoneRef = useRef(false);
  const lastRemindedRef = useRef({});

  const loadAll = useCallback(async () => {
    try {
      const [bundle, todayOrders] = await Promise.all([
        fetchStoreBundle(),
        fetchTodayOrders(),
      ]);
      setSettings(bundle.settings);
      setPools(bundle.pools);
      setProducts(bundle.products);
      setOrders(todayOrders);

      // Detecta novos pedidos aguardando conferência de Pix e pedidos marcados PRONTOS pela cozinha
      // Ordena por número do pedido para que a fila de voz fale estritamente em ordem!
      if (!initialLoadDoneRef.current) {
        for (const o of todayOrders) {
          if (o.status === 'pix_reported') knownPixReportedRef.current.add(o.id);
          if (o.status === 'ready') knownReadyRef.current.add(o.id);
        }
        initialLoadDoneRef.current = true;
      } else {
        const orderedAsc = [...todayOrders].sort((a, b) => a.order_number - b.order_number);
        const vMode = caixaPrefs.voiceMode || 'off';

        for (const o of orderedAsc) {
          if (o.status === 'pix_reported' && !knownPixReportedRef.current.has(o.id)) {
            knownPixReportedRef.current.add(o.id);
            if (soundEnabled) {
              playPixReportedSound();
            }
            if (vMode === 'pix_only' || vMode === 'all') {
              enqueueVoiceAnnouncement(
                `Pedido ${o.order_number}, ${shortCustomerName(o.customer_name)}, aguardando conferência do Pix.`
              );
            }
          }
          if (o.status === 'ready' && !knownReadyRef.current.has(o.id)) {
            knownReadyRef.current.add(o.id);
            if (soundEnabled) {
              playOrderReadySound();
            }
            if (vMode === 'ready_only' || vMode === 'all') {
              enqueueVoiceAnnouncement(
                `Pedido ${o.order_number}, ${shortCustomerName(o.customer_name)}, pronto para retirada.`
              );
            }
          }
        }
      }
    } catch (err) {
      console.error('Erro ao carregar central:', err);
    } finally {
      setLoading(false);
    }
  }, [soundEnabled, caixaPrefs.voiceMode]);

  useEffect(() => {
    loadAll();
    const unsub = subscribeRealtime(
      () => loadAll(),
      (st) => setRealtimeStatus(st)
    );
    const poll = setInterval(() => loadAll(), 10000);
    const tick = setInterval(() => setNowMs(Date.now()), 1000);

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      unsub?.();
      clearInterval(poll);
      clearInterval(tick);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [loadAll]);

  // Alerta 3: lembrete suave se algum pedido amarelo está parado há >= 3 minutos
  useEffect(() => {
    if (!unlocked || !soundEnabled) return;
    const timer = setInterval(() => {
      const now = Date.now();
      for (const o of orders) {
        if (o.status === 'pix_reported') {
          const waited = getMinutesSince(o.pix_reported_at || o.created_at, now);
          const lastAt = lastRemindedRef.current[o.id] || 0;
          if (waited >= 3 && now - lastAt > 180000) {
            lastRemindedRef.current[o.id] = now;
            playReminderSound();
            break;
          }
        }
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [orders, unlocked, soundEnabled]);

  // Aciona impressão térmica quando printJob muda
  useEffect(() => {
    if (!printJob) return;
    const t = setTimeout(() => {
      window.print();
      setPrintJob(null);
    }, 180);
    return () => clearTimeout(t);
  }, [printJob]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  // Trava scroll do fundo quando o modal de detalhes do pedido está aberto
  useEffect(() => {
    if (!selectedOrder) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [Boolean(selectedOrder)]);

  const triggerPrint = useCallback(async (order, isReprint = false) => {
    setPrintJob({ order, isReprint });
    try {
      await incrementPrintCount(order.id);
    } catch {
      // ignore
    }
  }, []);

  const handleConfirmAndPrint = useCallback(
    async (order, shouldPrint = true) => {
      if (!order || actionBusy) return;
      setActionBusy(true);
      try {
        const confirmed = await confirmOrderPayment(order.id);
        await loadAll();
        if (shouldPrint) {
          await triggerPrint(confirmed, false);
        }
        setSelectedOrderId(null);
      } catch (err) {
        alert(err.message || 'Erro ao confirmar pedido.');
      } finally {
        setActionBusy(false);
      }
    },
    [actionBusy, loadAll, triggerPrint]
  );

  const handleMarkReady = useCallback(
    async (order) => {
      if (!order || actionBusy) return;
      setActionBusy(true);
      try {
        knownReadyRef.current.add(order.id);
        await updateOrderStatus(order.id, 'ready', 'Pedido marcado como PRONTO para retirada');
        if (soundEnabled) playOrderReadySound();
        await loadAll();
        setSelectedOrderId(null);
      } finally {
        setActionBusy(false);
      }
    },
    [actionBusy, loadAll, soundEnabled]
  );

  function handleUpdateCaixaPrefs(patch) {
    const next = saveCaixaLocalPrefs(patch);
    setCaixaPrefs(next);
    if (patch.voiceName !== undefined) {
      setPreferredVoiceName(patch.voiceName);
    }
    if (patch.voiceMode === 'off') {
      clearVoiceQueue();
    }
  }

  useEffect(() => {
    setPreferredVoiceName(caixaPrefs.voiceName || '');
  }, [caixaPrefs.voiceName]);

  function handleCycleVoiceMode() {
    const order = ['off', 'ready_only', 'all', 'pix_only'];
    const curIdx = order.indexOf(caixaPrefs.voiceMode || 'off');
    const nextMode = order[(curIdx + 1) % order.length];
    handleUpdateCaixaPrefs({ voiceMode: nextMode });
    if (nextMode !== 'off') {
      const labels = {
        ready_only: 'Voz ativada para pedidos prontos.',
        all: 'Voz ativada para todos os pedidos.',
        pix_only: 'Voz ativada para conferência de Pix.',
      };
      enqueueVoiceAnnouncement(labels[nextMode]);
    }
  }

  function handleOpenWhatsApp(order, isReadyNotice = false) {
    if (!order?.customer_whatsapp) return;
    const msg = isReadyNotice ? buildWhatsAppReadyText(order) : '';
    openWhatsAppDirect(order.customer_whatsapp, msg, caixaPrefs.whatsappMode || 'app');
    if (isReadyNotice) {
      setNotifiedMap(markOrderNotified(order.id));
    }
  }

  function handleCopyReadyMessage(order) {
    const text = buildWhatsAppReadyText(order);
    navigator.clipboard?.writeText(text);
    setCopiedReadyId(order.id);
    setNotifiedMap(markOrderNotified(order.id));
    setTimeout(() => setCopiedReadyId((cur) => (cur === order.id ? null : cur)), 2500);
  }

  function handleCopyKitchenLink() {
    const url = `${window.location.origin}/cozinha`;
    navigator.clipboard?.writeText(url);
    setCopiedKitchenLink(true);
    setTimeout(() => setCopiedKitchenLink(false), 2500);
  }

  const handleMarkDelivered = useCallback(
    async (order) => {
      if (!order || actionBusy) return;
      setActionBusy(true);
      try {
        await updateOrderStatus(order.id, 'delivered', 'Pedido entregue ao cliente no balcão');
        await loadAll();
        setSelectedOrderId(null);
      } finally {
        setActionBusy(false);
      }
    },
    [actionBusy, loadAll]
  );

  const handleCancel = useCallback(
    async (order, restock) => {
      if (!order || actionBusy) return;
      const msg = restock
        ? `Cancelar o pedido ${formatOrderNumber(order.order_number)} e DEVOLVER os itens ao estoque?`
        : `Cancelar o pedido ${formatOrderNumber(order.order_number)} SEM devolver ao estoque (já foi produzido)?`;
      if (!window.confirm(msg)) return;
      setActionBusy(true);
      try {
        await cancelOrderAtomic(order.id, restock, 'Cancelado pelo operador no caixa');
        await loadAll();
        setSelectedOrderId(null);
      } finally {
        setActionBusy(false);
      }
    },
    [actionBusy, loadAll]
  );

  // Atalhos de teclado padrão Consumer (F5 PDV, F6 Imprimir, F7 Confirmar s/ imprimir, F3 Estoque, F4 WhatsApp, F2 Fechamento)
  useEffect(() => {
    if (!unlocked || posOpen || cashModalOpen) return;
    function onKeyDown(e) {
      const tag = e.target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        setSelectedOrderId(null);
        setPosOpen(false);
        return;
      }

      // Bloqueia F5 de recarregar a página e abre o PDV (Venda Balcão)
      if (e.key === 'F5') {
        e.preventDefault();
        setPosInitialView('consumer');
        setPosOpen(true);
        return;
      }

      if (typing) return;

      if (e.key === 'F2') {
        e.preventDefault();
        setFocusMode(false);
        setActiveTab('fechamento');
      } else if (e.key === 'F3') {
        e.preventDefault();
        setFocusMode(false);
        setActiveTab('estoque');
      } else if (e.key === 'F4' && selectedOrder) {
        e.preventDefault();
        handleOpenWhatsApp(selectedOrder, selectedOrder.status === 'ready');
      } else if (e.key === 'F6' && selectedOrder) {
        e.preventDefault();
        if (['awaiting_pix', 'pix_reported'].includes(selectedOrder.status)) {
          handleConfirmAndPrint(selectedOrder, true);
        } else {
          triggerPrint(selectedOrder, true);
        }
      } else if (e.key === 'F7' && selectedOrder) {
        e.preventDefault();
        if (['awaiting_pix', 'pix_reported'].includes(selectedOrder.status)) {
          handleConfirmAndPrint(selectedOrder, false);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [unlocked, posOpen, cashModalOpen, selectedOrder, handleConfirmAndPrint, triggerPrint]);

  // Filtro de busca e agrupamento Kanban
  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.customer_name?.toLowerCase().includes(q) ||
        String(o.order_number).includes(q.replace('#', '')) ||
        formatOrderNumber(o.order_number).includes(q)
    );
  }, [orders, searchTerm]);

  const colAwaiting = useMemo(
    () =>
      filteredOrders
        .filter((o) => o.status === 'awaiting_pix')
        .sort((a, b) => a.order_number - b.order_number),
    [filteredOrders]
  );
  const colConferir = useMemo(
    () =>
      filteredOrders
        .filter((o) => o.status === 'pix_reported')
        .sort((a, b) => a.order_number - b.order_number),
    [filteredOrders]
  );
  const colPreparing = useMemo(
    () =>
      filteredOrders
        .filter((o) => o.status === 'preparing')
        .sort((a, b) => a.order_number - b.order_number),
    [filteredOrders]
  );
  const colReady = useMemo(
    () =>
      filteredOrders
        .filter((o) => o.status === 'ready')
        .sort((a, b) => a.order_number - b.order_number),
    [filteredOrders]
  );
  const archivedOrders = useMemo(
    () =>
      filteredOrders.filter((o) =>
        ['delivered', 'cancelled', 'expired'].includes(o.status)
      ),
    [filteredOrders]
  );

  // Produção consolidada da cozinha (todos os itens de cozinha em "preparing")
  const kitchenBatch = useMemo(() => {
    const counts = {};
    for (const o of colPreparing) {
      for (const it of o.items || []) {
        if (it.prep_station === 'cozinha') {
          const k = it.flavor ? `${it.name} (${it.flavor})` : it.name;
          counts[k] = (counts[k] || 0) + (Number(it.qty) || 0);
        }
      }
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [colPreparing]);

  // Pedidos pertencentes ao turno/caixa ATUAL (quando fechado fica zerado; ao reabrir conta só após o último fechamento)
  const activeSessionOrders = useMemo(() => {
    if (!cashSession?.isOpen) return [];
    if (!cashSession.lastClosedAt) return orders;
    const cutoff = new Date(cashSession.lastClosedAt).getTime();
    return orders.filter((o) => new Date(o.created_at).getTime() > cutoff);
  }, [orders, cashSession?.isOpen, cashSession?.lastClosedAt]);

  const confirmedRevenue = useMemo(() => {
    return activeSessionOrders
      .filter((o) => ['preparing', 'ready', 'delivered'].includes(o.status))
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  }, [activeSessionOrders]);

  async function handleTogglePause() {
    if (!settings) return;
    await updateStoreSettings({ orders_paused: !settings.orders_paused });
    await loadAll();
  }

  async function handleToggleOpen() {
    if (!settings) return;
    await updateStoreSettings({ is_open: !settings.is_open });
    await loadAll();
  }

  function handleCopyInvite() {
    const link = window.location.origin;
    const cutoff = settings?.promo_cutoff_time || '20:00';
    const text = [
      `🏡 *${(settings?.store_name || 'CASINHA DE VÓ').toUpperCase()} — CARDÁPIO DE HOJE* 🏡`,
      ``,
      `Oi! Nossos lanches já estão disponíveis! 😋`,
      `Fazendo seu pedido até as *${cutoff}*, você garante preço especial e retira sem fila no balcão. 💛`,
      ``,
      `👇 *Peça pelo link (estoque atualizado ao vivo):*`,
      link,
      ``,
      `⚡ As quantidades são limitadas!`,
    ].join('\n');
    navigator.clipboard?.writeText(text);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2500);
  }

  async function handleOpenRegister({ openingCash, openingNote, alsoOpenOnline }) {
    const updated = saveTodayCashSession({
      isOpen: true,
      openingCash,
      openingNote,
      openedAt: new Date().toISOString(),
      closedAt: null,
    });
    setCashSession(updated);
    if (alsoOpenOnline && settings && !settings.is_open) {
      await updateStoreSettings({ is_open: true });
      await loadAll();
    }
  }

  async function handleUpdateRegister({ openingCash, openingNote }) {
    const updated = saveTodayCashSession({ openingCash, openingNote });
    setCashSession(updated);
  }

  async function handleCloseRegister(snapshot = null) {
    if (snapshot && (snapshot.confirmedCount > 0 || snapshot.openingCash > 0 || (snapshot.movements?.length || 0) > 0)) {
      const nextHist = archiveClosedRegister(snapshot);
      setClosedRegisters(nextHist);
    }
    const nowIso = new Date().toISOString();
    const updated = saveTodayCashSession({
      isOpen: false,
      openingCash: 0,
      openingNote: '',
      movements: [],
      openedAt: null,
      closedAt: nowIso,
      lastClosedAt: nowIso,
    });
    setCashSession(updated);
    if (settings?.is_open) {
      await updateStoreSettings({ is_open: false });
      await loadAll();
    }
  }

  async function handleChangeOrderPayment(order, newMethod) {
    if (!order || order.payment_method === newMethod || actionBusy) return;
    setActionBusy(true);
    try {
      await updateOrderPaymentMethod(order.id, newMethod);
      await loadAll();
    } catch (err) {
      alert(err.message || 'Erro ao alterar forma de pagamento.');
    } finally {
      setActionBusy(false);
    }
  }

  function handleUnlockSubmit(e) {
    e.preventDefault();
    const expected = settings?.caixa_pin || import.meta.env.VITE_CAIXA_PIN || '7788';
    if (pinInput.trim() === String(expected)) {
      unlockAudio();
      try {
        sessionStorage.setItem(AUTH_SESSION_KEY, '1');
      } catch {
        // navegador com bloqueio estrito de cookies/storage
      }
      setUnlocked(true);
      setPinError('');
      const currentSession = getTodayCashSession();
      setCashSession(currentSession);
      if (!currentSession.isOpen) {
        setCashModalOpen(true);
      }
    } else {
      setPinError('PIN incorreto. Tente novamente.');
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FBF3E7] flex items-center justify-center">
        <p className="font-display font-bold text-[#3A2218]">Carregando Central do Caixa...</p>
      </div>
    );
  }

  // Tela de PIN de acesso ao Caixa
  if (!unlocked) {
    return (
      <div className="min-h-screen bg-[#FBF3E7] flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlockSubmit}
          className="bg-white rounded-3xl p-7 max-w-sm w-full border border-[#EBDCCB] shadow-xl text-center space-y-4"
        >
          <img
            src="/logo.jpg"
            alt="Casinha de Vó"
            className="w-20 h-20 rounded-full mx-auto border-4 border-[#F28C28] object-cover"
          />
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#3A2218]">
              Central do Caixa
            </h1>
            <p className="text-xs text-[#7A5948] mt-1">
              Digite o PIN da equipe para entrar e ativar os alertas sonoros
            </p>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#9C8272] absolute left-3.5 top-3.5" />
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Digite o PIN de acesso"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#DFCBB4] text-center font-mono text-lg font-bold tracking-widest focus:outline-none focus:border-[#9B2B1B]"
            />
          </div>
          {pinError && <p className="text-xs font-bold text-red-600">{pinError}</p>}
          <button
            type="submit"
            className="w-full py-3.5 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] text-white font-extrabold text-sm cursor-pointer shadow-md"
          >
            Entrar e Ativar Alertas Sonoros
          </button>
          <Link to="/" className="block text-xs font-semibold text-[#7A5948] underline">
            Voltar ao cardápio público
          </Link>
        </form>
      </div>
    );
  }

  return (
    <>
      {/* Comanda Térmica / Fechamento invisível na tela — aparece somente no @media print */}
      <ThermalTicket
        order={printJob?.order}
        closingReport={printJob?.closingReport}
        settings={settings}
        isReprint={Boolean(printJob?.isReprint)}
      />

      <div id="app-root" className="min-h-screen bg-[#F6EFE6] text-[#3A2218] flex flex-col">
        {/* Banner de Alerta de Queda de Internet */}
        {!isOnline && (
          <div className="bg-red-600 text-white px-4 py-2.5 text-center text-sm font-extrabold flex items-center justify-center gap-2 animate-pulse">
            <WifiOff className="w-5 h-5" />
            <span>ATENÇÃO: Sem conexão com a internet! Os pedidos online não estão atualizando.</span>
          </div>
        )}

        {/* Top Bar Operacional */}
        <header className="bg-[#3A2218] text-[#FFF8EF] px-4 py-3 shadow-md sticky top-0 z-30">
          <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
            {/* Marca + Status */}
            <div className="flex items-center gap-3">
              <img
                src="/logo.jpg"
                alt="Casinha de Vó"
                className="w-10 h-10 rounded-full border-2 border-[#F4B942] object-cover"
              />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-lg font-extrabold leading-none">
                    Casinha de Vó — Caixa
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      !isOnline
                        ? 'bg-red-500/30 text-red-200'
                        : realtimeStatus === 'SUBSCRIBED'
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : 'bg-amber-500/25 text-amber-200'
                    }`}
                  >
                    <Wifi className="w-3 h-3" />
                    {!isOnline
                      ? 'Offline'
                      : realtimeStatus === 'SUBSCRIBED'
                      ? 'Ao vivo'
                      : realtimeStatus === 'DEMO_LOCAL'
                      ? 'Demo Local'
                      : 'Conectando...'}
                  </span>
                </div>
                <p className="text-[11px] text-[#FCE4C4]/75 mt-0.5 font-mono">
                  {new Date(nowMs).toLocaleTimeString('pt-BR', {
                    timeZone: 'America/Bahia',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}{' '}
                  • Bahia
                </p>
              </div>
            </div>

            {/* Ações Críticas (sempre acessíveis em 1 clique) */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCashModalOpen(true)}
                className={`px-3.5 py-2 rounded-xl font-extrabold text-xs flex items-center gap-1.5 shadow cursor-pointer transition ${
                  cashSession?.isOpen
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-[#D9303E] hover:bg-[#B82430] text-white animate-pulse'
                }`}
                title="Abrir ou Fechar Caixa do dia"
              >
                <Wallet className="w-4 h-4" />
                <span>
                  {cashSession?.isOpen
                    ? `Caixa Aberto (${formatBRL(cashSession.openingCash)})`
                    : 'Abrir Caixa'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPosInitialView('consumer');
                  setPosOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#F28C28] hover:bg-[#DF7C1D] text-[#2B150B] font-extrabold text-xs flex items-center gap-1.5 shadow cursor-pointer"
                title="Atalho: F5"
              >
                <Store className="w-4 h-4" />
                <span>+ Venda Balcão (F5)</span>
              </button>

              {heldCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPosInitialView('held');
                    setPosOpen(true);
                  }}
                  className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#2B150B] font-extrabold text-xs flex items-center gap-1.5 shadow cursor-pointer"
                  title="Ver pedidos pausados em espera (standby)"
                >
                  <PauseCircle className="w-4 h-4" />
                  <span>Em Espera ({heldCount})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleTogglePause}
                className={`px-3.5 py-2 rounded-xl font-extrabold text-xs flex items-center gap-1.5 cursor-pointer transition ${
                  settings?.orders_paused
                    ? 'bg-red-500 hover:bg-red-600 text-white animate-pulse'
                    : 'bg-white/10 hover:bg-white/20 text-[#FFF8EF]'
                }`}
              >
                {settings?.orders_paused ? (
                  <>
                    <PlayCircle className="w-4 h-4" />
                    <span>RETOMAR PEDIDOS</span>
                  </>
                ) : (
                  <>
                    <PauseCircle className="w-4 h-4" />
                    <span>Pausar Pedidos</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setFocusMode((v) => !v);
                  setActiveTab('kanban');
                }}
                className={`px-3.5 py-2 rounded-xl font-extrabold text-xs flex items-center gap-1.5 cursor-pointer transition ${
                  focusMode
                    ? 'bg-[#F4B942] text-[#2B150B]'
                    : 'bg-white/10 hover:bg-white/20 text-[#FFF8EF]'
                }`}
                title="Esconde distrações e mostra apenas as colunas de ação"
              >
                <Focus className="w-4 h-4" />
                <span>{focusMode ? 'Sair Modo Foco' : 'Modo Foco'}</span>
              </button>

              {/* Som + Voz */}
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  setSoundEnabled((v) => {
                    const next = !v;
                    if (next) playPixReportedSound(0.25);
                    return next;
                  });
                }}
                className={`p-2 rounded-xl cursor-pointer ${
                  soundEnabled ? 'bg-emerald-600/80 text-white' : 'bg-white/10 text-stone-400'
                }`}
                title={soundEnabled ? 'Alertas sonoros ativados' : 'Alertas sonoros mudos'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleCycleVoiceMode}
                className={`px-2.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition ${
                  caixaPrefs.voiceMode && caixaPrefs.voiceMode !== 'off'
                    ? 'bg-sky-600 hover:bg-sky-700 text-white'
                    : 'bg-white/10 hover:bg-white/20 text-stone-300'
                }`}
                title="Alternar anúncio por voz em fila (também configurável em F2)"
              >
                {caixaPrefs.voiceMode && caixaPrefs.voiceMode !== 'off' ? (
                  <Mic className="w-4 h-4" />
                ) : (
                  <MicOff className="w-4 h-4" />
                )}
                <span className="hidden lg:inline">
                  {caixaPrefs.voiceMode === 'ready_only'
                    ? 'Voz: Prontos'
                    : caixaPrefs.voiceMode === 'pix_only'
                    ? 'Voz: Pix'
                    : caixaPrefs.voiceMode === 'all'
                    ? 'Voz: Todos'
                    : 'Voz OFF'}
                </span>
              </button>

              {!focusMode && (
                <>
                  <button
                    type="button"
                    onClick={handleCopyKitchenLink}
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    title="Copiar link do painel da cozinha (/cozinha) para o celular das meninas"
                  >
                    {copiedKitchenLink ? (
                      <Check className="w-4 h-4 text-[#F4B942]" />
                    ) : (
                      <ChefHat className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">
                      {copiedKitchenLink ? 'Link Cozinha copiado!' : 'Link Cozinha'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    title="Copiar mensagem pronta com o link para o grupo do WhatsApp"
                  >
                    {copiedInvite ? (
                      <Check className="w-4 h-4 text-[#F4B942]" />
                    ) : (
                      <Share2 className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">
                      {copiedInvite ? 'Convite copiado!' : 'Link p/ Grupo'}
                    </span>
                  </button>

                  <Link
                    to="/"
                    target="_blank"
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-[#FFF8EF]"
                    title="Abrir cardápio do cliente em nova aba"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Sub-barra de Abas + Indicadores (oculta no Modo Foco para zero distração!) */}
        {!focusMode && (
          <div className="bg-white border-b border-[#EBDCCB] px-4 py-2.5">
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
              {/* Abas */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('kanban')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'kanban'
                      ? 'bg-[#9B2B1B] text-white'
                      : 'text-[#5C3D2E] hover:bg-[#FBF3E7]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                  <span>Pedidos ao Vivo</span>
                  {colConferir.length > 0 && (
                    <span className="ml-1 px-1.5 py-0.2 rounded-full bg-amber-300 text-amber-950 text-[10px]">
                      {colConferir.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('estoque')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'estoque'
                      ? 'bg-[#9B2B1B] text-white'
                      : 'text-[#5C3D2E] hover:bg-[#FBF3E7]'
                  }`}
                >
                  <Package className="w-4 h-4" />
                  <span>Cardápio & Estoque</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('fechamento')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'fechamento'
                      ? 'bg-[#9B2B1B] text-white'
                      : 'text-[#5C3D2E] hover:bg-[#FBF3E7]'
                  }`}
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Fechamento & Config</span>
                </button>
              </div>

              {/* Resumo rápido + Abrir/Fechar loja */}
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="hidden md:flex items-center gap-3 bg-[#FFF8EF] border border-[#EFE0CE] rounded-xl px-3 py-1.5">
                  <span>
                    🟡 Conferir: <strong>{colConferir.length}</strong>
                  </span>
                  <span>
                    🟠 Preparo: <strong>{colPreparing.length}</strong>
                  </span>
                  <span>
                    🟢 Prontos: <strong>{colReady.length}</strong>
                  </span>
                  <span className="text-emerald-800 font-extrabold">
                    💰 {formatBRL(confirmedRevenue)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleToggleOpen}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                    settings?.is_open
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {settings?.is_open ? '🟢 Loja Aberta' : '🔴 Loja Fechada'}
                </button>

                <button
                  type="button"
                  onClick={() => loadAll()}
                  className="p-2 rounded-xl bg-[#FBF3E7] hover:bg-[#EFE2D2] text-[#5C3D2E] cursor-pointer"
                  title="Atualizar agora"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Banner estilo Consumer caso o Caixa do dia ainda não tenha sido aberto */}
        {!cashSession?.isOpen && (
          <div className="bg-[#D9303E] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
              <Wallet className="w-4 h-4 shrink-0" />
              <span>
                Caixa de hoje ainda está fechado — informe o saldo inicial (troco da gaveta) para
                iniciar o expediente.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCashModalOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-white text-[#B82430] font-extrabold text-xs shadow-xs cursor-pointer hover:bg-red-50"
            >
              ▶ Abrir Caixa Agora
            </button>
          </div>
        )}

        {/* CONTEÚDO PRINCIPAL */}
        <main className="flex-1 max-w-[1600px] w-full mx-auto p-4 space-y-4">
          {activeTab === 'kanban' && (
            <>
              {/* Barra de Produção Consolidada da Cozinha + Busca */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {kitchenBatch.length > 0 ? (
                  <div className="flex-1 min-w-[260px] bg-orange-50 border border-orange-300 rounded-2xl px-4 py-2.5 flex items-center gap-2.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-orange-950 uppercase tracking-wide">
                      <ChefHat className="w-4 h-4 text-orange-600" />
                      Produção na cozinha agora:
                    </span>
                    {kitchenBatch.map(([name, qty]) => (
                      <span
                        key={name}
                        className="px-2.5 py-0.5 rounded-lg bg-white border border-orange-200 text-xs font-extrabold text-orange-950"
                      >
                        {qty}x {name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs font-semibold text-[#7A5948]">
                    🎯 Foque nos cartões <strong className="text-amber-700">Amarelos</strong>{' '}
                    (conferir Pix) e <strong className="text-emerald-700">Verdes</strong> (entregar).
                  </div>
                )}

                {!focusMode && (
                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-[#9C8272] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Buscar nº ou nome..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DFCBB4] bg-white text-xs font-semibold focus:outline-none focus:border-[#9B2B1B]"
                    />
                  </div>
                )}
              </div>

              {/* KANBAN POR COR FIXA (TDAH-Friendly) */}
              <div
                className={`grid grid-cols-1 gap-4 items-start ${
                  focusMode
                    ? 'md:grid-cols-3'
                    : 'md:grid-cols-2 xl:grid-cols-4'
                }`}
              >
                {/* COLUNA 1: AGUARDANDO PIX (Oculta no Modo Foco para zero ruído) */}
                {!focusMode && (
                  <KanbanColumn
                    title="⚪ Aguardando Pix"
                    subtitle="Cliente ainda pagando — aguarde"
                    count={colAwaiting.length}
                    headerBg="bg-stone-200/80 text-stone-800 border-stone-300"
                    emptyText="Nenhum cliente aguardando Pix"
                  >
                    {colAwaiting.map((order) => {
                      const leftSec = order.reservation_expires_at
                        ? Math.max(
                            0,
                            Math.floor(
                              (new Date(order.reservation_expires_at).getTime() - nowMs) / 1000
                            )
                          )
                        : 0;
                      return (
                        <OrderCard
                          key={order.id}
                          order={order}
                          nowMs={nowMs}
                          accentClass="border-l-4 border-l-stone-400 bg-white/85"
                          onSelect={() => setSelectedOrderId(order.id)}
                          extraBadge={
                            <span className="text-[11px] font-mono font-bold text-stone-600 bg-stone-100 px-2 py-0.5 rounded">
                              ⏳ {formatCountdownShort(leftSec)}
                            </span>
                          }
                        />
                      );
                    })}
                  </KanbanColumn>
                )}

                {/* COLUNA 2: CONFERIR PIX (AMARELO — AÇÃO PRIORITÁRIA!) */}
                <KanbanColumn
                  title="🟡 Conferir Pix"
                  subtitle="Cliente informou pagamento — conferir"
                  count={colConferir.length}
                  headerBg="bg-amber-200 text-amber-950 border-amber-400"
                  emptyText="Nenhum Pix pendente de conferência"
                >
                  {colConferir.map((order) => {
                    const minsWaiting = getMinutesSince(
                      order.pix_reported_at || order.created_at,
                      nowMs
                    );
                    const isUrgent = minsWaiting >= 3 || order.late_payment_flag;
                    return (
                      <OrderCard
                        key={order.id}
                        order={order}
                        nowMs={nowMs}
                        focusMode={focusMode}
                        accentClass={`border-l-4 ${
                          isUrgent
                            ? 'border-l-red-600 ring-2 ring-red-300 bg-red-50/40'
                            : 'border-l-amber-500 ring-1 ring-amber-300 bg-amber-50/35'
                        }`}
                        onSelect={() => setSelectedOrderId(order.id)}
                        extraBadge={
                          order.late_payment_flag ? (
                            <span className="text-[10px] font-extrabold bg-red-600 text-white px-2 py-0.5 rounded">
                              ⚠️ PAGO APÓS EXPIRAR
                            </span>
                          ) : isUrgent ? (
                            <span className="text-[10px] font-extrabold bg-red-100 text-red-700 px-2 py-0.5 rounded">
                              ⏰ {minsWaiting} min esperando
                            </span>
                          ) : null
                        }
                        quickActions={
                          <div className="grid grid-cols-2 gap-1.5 pt-2">
                            {order.customer_whatsapp && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenWhatsApp(order, false);
                                }}
                                className="py-2 px-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>WhatsApp</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleConfirmAndPrint(order, true);
                              }}
                              className={`py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer ${
                                !order.customer_whatsapp ? 'col-span-2' : ''
                              }`}
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Confirmar</span>
                            </button>
                          </div>
                        }
                      />
                    );
                  })}
                </KanbanColumn>

                {/* COLUNA 3: EM PREPARO (LARANJA) */}
                <KanbanColumn
                  title="🟠 Em Preparo"
                  subtitle="Pago e enviado para a cozinha"
                  count={colPreparing.length}
                  headerBg="bg-orange-200 text-orange-950 border-orange-400"
                  emptyText="Nenhum pedido em preparo"
                >
                  {colPreparing.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      nowMs={nowMs}
                      focusMode={focusMode}
                      accentClass="border-l-4 border-l-orange-500 bg-white"
                      onSelect={() => setSelectedOrderId(order.id)}
                      quickActions={
                        <div className="grid grid-cols-3 gap-1.5 pt-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerPrint(order, true);
                            }}
                            className="py-2 px-2 rounded-xl bg-[#FBF3E7] hover:bg-[#EFE2D2] text-[#5C3D2E] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                            title="Reimprimir comanda"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkReady(order);
                            }}
                            className="col-span-2 py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Pronto!</span>
                          </button>
                        </div>
                      }
                    />
                  ))}
                </KanbanColumn>

                {/* COLUNA 4: PRONTO PARA RETIRADA (VERDE — AÇÃO ENTREGAR!) */}
                <KanbanColumn
                  title="🟢 Pronto p/ Retirada"
                  subtitle="Aguardando aluno retirar no balcão"
                  count={colReady.length}
                  headerBg="bg-emerald-200 text-emerald-950 border-emerald-400"
                  emptyText="Nenhum pedido aguardando retirada"
                >
                  {colReady.map((order) => {
                    const notifiedAt = notifiedMap[order.id];
                    return (
                    <OrderCard
                      key={order.id}
                      order={order}
                      nowMs={nowMs}
                      focusMode={focusMode}
                      accentClass={
                        notifiedAt
                          ? 'border-l-4 border-l-emerald-600 bg-white ring-1 ring-emerald-200'
                          : 'border-l-4 border-l-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-400'
                      }
                      onSelect={() => setSelectedOrderId(order.id)}
                      extraBadge={
                        notifiedAt ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300 px-2 py-0.5 rounded-full">
                            <Check className="w-3 h-3" />
                            Avisado no WhatsApp às {formatTimeBR(notifiedAt)}
                          </span>
                        ) : order.customer_whatsapp ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                            💬 Falta avisar o cliente
                          </span>
                        ) : null
                      }
                      quickActions={
                        <div className="space-y-1.5 pt-2">
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyReadyMessage(order);
                              }}
                              className="py-2 px-2 rounded-xl bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                              title="Copiar mensagem pronta para colar no WhatsApp do cliente"
                            >
                              {copiedReadyId === order.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>Copiado!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copiar aviso</span>
                                </>
                              )}
                            </button>
                            {order.customer_whatsapp ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenWhatsApp(order, true);
                                }}
                                className={`py-2 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer transition ${
                                  notifiedAt
                                    ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : 'bg-[#1F9D55] hover:bg-[#178245] text-white shadow-xs'
                                }`}
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>{notifiedAt ? 'Avisar de novo' : 'WhatsApp'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleMarkDelivered(order);
                                }}
                                className="py-2 px-2 rounded-xl bg-[#3A2218] hover:bg-[#24130C] text-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Entregue</span>
                              </button>
                            )}
                          </div>
                          {order.customer_whatsapp && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMarkDelivered(order);
                              }}
                              className="w-full py-2 px-2 rounded-xl bg-[#3A2218] hover:bg-[#24130C] text-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Marcar como Entregue</span>
                            </button>
                          )}
                        </div>
                      }
                    />
                    );
                  })}
                </KanbanColumn>
              </div>

              {/* Histórico Recolhível de Entregues / Cancelados / Expirados */}
              {!focusMode && archivedOrders.length > 0 && (
                <section className="bg-white rounded-2xl border border-[#EBDCCB] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowArchive((v) => !v)}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-extrabold text-[#5C3D2E] hover:bg-[#FFFBF5] cursor-pointer"
                  >
                    <span>
                      📦 Histórico de hoje ({archivedOrders.length} entregues / cancelados / expirados)
                    </span>
                    <span>{showArchive ? 'Ocultar ▲' : 'Ver histórico ▼'}</span>
                  </button>
                  {showArchive && (
                    <div className="divide-y divide-[#F3E9DC] border-t border-[#EBDCCB]">
                      {archivedOrders.map((o) => {
                        const meta = STATUS_META[o.status] || STATUS_META.delivered;
                        return (
                          <div
                            key={o.id}
                            onClick={() => setSelectedOrderId(o.id)}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-[#FFF8EF] cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono font-extrabold text-sm">
                                {formatOrderNumber(o.order_number)}
                              </span>
                              <span className="font-bold">{o.customer_name}</span>
                              <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${meta.badge}`}>
                                {meta.label}
                              </span>
                              <span className="text-[#7A5948]">
                                {o.origin === 'balcao' ? '🏪 Balcão' : '📱 Online'} •{' '}
                                {formatTimeBR(o.created_at)}
                              </span>
                            </div>
                            <span className="font-extrabold text-[#9B2B1B]">
                              {formatBRL(o.total)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </>
          )}

          {activeTab === 'estoque' && !focusMode && (
            <StockManagerTab products={products} pools={pools} onRefresh={loadAll} />
          )}

          {activeTab === 'fechamento' && !focusMode && (
            <CashClosingTab
              orders={activeSessionOrders}
              settings={settings}
              cashSession={cashSession}
              closedRegisters={closedRegisters}
              onCashSessionChange={setCashSession}
              onOpenCashModal={() => setCashModalOpen(true)}
              onCloseRegister={handleCloseRegister}
              caixaPrefs={caixaPrefs}
              onCaixaPrefsChange={handleUpdateCaixaPrefs}
              onRefresh={loadAll}
              onPrintClosing={(report) => setPrintJob({ closingReport: report })}
              onTestPrint={() =>
                triggerPrint(
                  {
                    id: 'teste',
                    order_number: 999,
                    customer_name: 'TESTE DE IMPRESSÃO',
                    origin: 'online',
                    payment_method: 'pix',
                    total: 22.0,
                    notes: 'Comanda de teste 80mm / 58mm — Casinha de Vó',
                    created_at: new Date().toISOString(),
                    items: [
                      { qty: 2, name: 'Pastel de Frango', unit_price: 7, line_total: 14, prep_station: 'cozinha' },
                      { qty: 1, name: 'Coca-Cola (Lata)', unit_price: 6, line_total: 6, prep_station: 'balcao' },
                      { qty: 1, name: 'Empada Doce', unit_price: 2, line_total: 2, prep_station: 'balcao' },
                    ],
                  },
                  false
                )
              }
            />
          )}
        </main>

        {/* Barra discreta de atalhos padrão Consumer */}
        <footer className="hidden md:flex items-center justify-center flex-wrap gap-x-4 gap-y-1 px-4 py-2 bg-[#EFE6DA] border-t border-[#E5D5C3] text-[11px] font-semibold text-[#5C3D2E]">
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-[#D8C4AE] font-mono text-[10px]">F5</kbd> PDV Balcão</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-[#D8C4AE] font-mono text-[10px]">F6</kbd> Imprimir Pedido</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-[#D8C4AE] font-mono text-[10px]">F7</kbd> Confirmar s/ imprimir</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-[#D8C4AE] font-mono text-[10px]">F3</kbd> Estoque</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-[#D8C4AE] font-mono text-[10px]">F4</kbd> WhatsApp</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-[#D8C4AE] font-mono text-[10px]">F2</kbd> Fechamento</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-[#D8C4AE] font-mono text-[10px]">Esc</kbd> Voltar</span>
        </footer>
      </div>

      {/* Modal Abrir / Fechar Caixa */}
      <CashRegisterModal
        open={cashModalOpen}
        onClose={() => setCashModalOpen(false)}
        session={cashSession}
        onSessionChange={setCashSession}
        orders={activeSessionOrders}
        products={products}
        onRefreshProducts={loadAll}
        settings={settings}
        onOpenRegister={handleOpenRegister}
        onUpdateRegister={handleUpdateRegister}
        onCloseRegister={handleCloseRegister}
        onGoToClosing={() => {
          setFocusMode(false);
          setActiveTab('fechamento');
        }}
      />

      {/* Modal de Venda Presencial (F5) */}
      <PosSaleModal
        open={posOpen}
        initialView={posInitialView}
        onClose={() => setPosOpen(false)}
        products={products}
        pools={pools}
        settings={settings}
        onHeldChange={setHeldCount}
        onCreatedAndPrint={async (order, shouldPrint) => {
          await loadAll();
          if (shouldPrint) {
            await triggerPrint(order, false);
          }
        }}
      />

      {/* Modal de Conferência / Detalhes do Pedido */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 overflow-hidden overscroll-none">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto overscroll-contain shadow-2xl border border-[#EBDCCB] animate-fade-up">
            {/* Cabeçalho do Modal */}
            <div className="px-5 py-4 bg-[#FBF3E7] border-b border-[#EBDCCB] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-display text-3xl font-extrabold text-[#9B2B1B]">
                  {formatOrderNumber(selectedOrder.order_number)}
                </span>
                <div>
                  <h3 className="font-bold text-base text-[#3A2218] leading-tight">
                    {selectedOrder.customer_name}
                  </h3>
                  <p className="text-xs text-[#7A5948]">
                    {selectedOrder.origin === 'balcao' ? '🏪 Venda Balcão' : '📱 Pedido Online'} •{' '}
                    {formatTimeBR(selectedOrder.created_at)} ({formatElapsed(selectedOrder.created_at, nowMs)})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="p-2 rounded-full hover:bg-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Alerta de pagamento após expiração */}
              {selectedOrder.late_payment_flag && (
                <div className="rounded-xl bg-red-50 border-2 border-red-300 p-3 text-xs text-red-900 font-bold flex items-start gap-2">
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                  <span>
                    Atenção: este cliente clicou em "Já paguei" APÓS o tempo da reserva expirar.
                    Confira o comprovante e verifique se ainda há estoque antes de confirmar!
                  </span>
                </div>
              )}

              {/* Status + Pagamento (editável para corrigir lançamentos antes do fechamento) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                      (STATUS_META[selectedOrder.status] || STATUS_META.awaiting_pix).badge
                    }`}
                  >
                    {(STATUS_META[selectedOrder.status] || STATUS_META.awaiting_pix).label}
                  </span>
                  <span className="text-xs font-bold text-[#5C3D2E] uppercase">
                    Impressões: {selectedOrder.printed_count || 0}x
                  </span>
                </div>

                {!['cancelled', 'expired'].includes(selectedOrder.status) && (
                  <div className="rounded-xl bg-[#FFFBF5] border border-[#EBDCCB] p-2.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#7A5948] mb-1.5">
                      Forma de pagamento (clique para corrigir se lançou errado):
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { id: 'dinheiro', label: 'Dinheiro' },
                        { id: 'pix', label: 'Pix' },
                        { id: 'debito', label: 'Débito' },
                        { id: 'credito', label: 'Crédito' },
                      ].map((pm) => {
                        const isCur = selectedOrder.payment_method === pm.id;
                        return (
                          <button
                            key={pm.id}
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleChangeOrderPayment(selectedOrder, pm.id)}
                            className={`py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                              isCur
                                ? 'bg-[#9B2B1B] text-white border-[#9B2B1B]'
                                : 'bg-white text-[#5C3D2E] border-[#DFCBB4] hover:border-[#9B2B1B]'
                            }`}
                          >
                            {pm.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Itens separados em COZINHA e BALCÃO */}
              <div className="rounded-2xl border border-[#EBDCCB] overflow-hidden">
                {(selectedOrder.items || []).some((i) => i.prep_station !== 'balcao') && (
                  <div className="p-3 bg-orange-50/60 border-b border-[#EFE0CE]">
                    <p className="text-[11px] font-extrabold uppercase text-orange-900 mb-1.5">
                      🍳 Cozinha (Preparar)
                    </p>
                    {(selectedOrder.items || [])
                      .filter((i) => i.prep_station !== 'balcao')
                      .map((it, idx) => (
                        <div key={idx} className="flex justify-between text-sm font-bold py-0.5">
                          <span>
                            {it.qty}x {it.name}
                            {it.flavor ? ` (${it.flavor})` : ''}
                          </span>
                          <span>{formatBRL(it.line_total ?? it.unit_price * it.qty)}</span>
                        </div>
                      ))}
                  </div>
                )}

                {(selectedOrder.items || []).some((i) => i.prep_station === 'balcao') && (
                  <div className="p-3 bg-sky-50/50">
                    <p className="text-[11px] font-extrabold uppercase text-sky-900 mb-1.5">
                      🥤 Balcão / Prontos (Separar)
                    </p>
                    {(selectedOrder.items || [])
                      .filter((i) => i.prep_station === 'balcao')
                      .map((it, idx) => (
                        <div key={idx} className="flex justify-between text-sm font-bold py-0.5">
                          <span>
                            {it.qty}x {it.name}
                            {it.flavor ? ` (${it.flavor})` : ''}
                          </span>
                          <span>{formatBRL(it.line_total ?? it.unit_price * it.qty)}</span>
                        </div>
                      ))}
                  </div>
                )}

                <div className="px-3 py-2.5 bg-[#FFF8EF] border-t border-[#EBDCCB] flex items-center justify-between">
                  <span className="font-bold text-sm text-[#5C3D2E]">Total</span>
                  <span className="font-display text-2xl font-extrabold text-[#9B2B1B]">
                    {formatBRL(selectedOrder.total)}
                  </span>
                </div>
              </div>

              {selectedOrder.notes && (
                <div className="rounded-xl bg-amber-100/80 border border-amber-300 p-3 text-sm font-bold text-amber-950">
                  📝 Observação: {selectedOrder.notes}
                </div>
              )}

              {/* Ações Principais conforme Etapa */}
              <div className="space-y-2 pt-1">
                {selectedOrder.status === 'ready' && (
                  <button
                    type="button"
                    onClick={() => handleCopyReadyMessage(selectedOrder)}
                    className="w-full py-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {copiedReadyId === selectedOrder.id ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-700" />
                        <span>Mensagem copiada! Agora só colar no WhatsApp</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copiar mensagem pronta ("Pedido {formatOrderNumber(selectedOrder.order_number)} pronto")</span>
                      </>
                    )}
                  </button>
                )}

                {selectedOrder.customer_whatsapp && (
                  <button
                    type="button"
                    onClick={() =>
                      handleOpenWhatsApp(selectedOrder, selectedOrder.status === 'ready')
                    }
                    className="w-full py-3 rounded-xl bg-[#1F9D55] hover:bg-[#178245] text-white font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>
                      {selectedOrder.status === 'ready'
                        ? notifiedMap[selectedOrder.id]
                          ? `Avisado às ${formatTimeBR(notifiedMap[selectedOrder.id])} — Enviar novamente (F4)`
                          : 'Avisar no WhatsApp que está PRONTO (F4)'
                        : `Abrir conversa WhatsApp — ${selectedOrder.customer_whatsapp} (F4)`}
                    </span>
                  </button>
                )}

                {['awaiting_pix', 'pix_reported'].includes(selectedOrder.status) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleConfirmAndPrint(selectedOrder, true)}
                      className="py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Confirmar e Imprimir (F6)</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleConfirmAndPrint(selectedOrder, false)}
                      className="py-3.5 px-4 rounded-xl bg-[#3A2218] hover:bg-[#25130C] text-white font-bold text-xs cursor-pointer"
                    >
                      Confirmar sem imprimir (F7)
                    </button>
                  </div>
                )}

                {selectedOrder.status === 'preparing' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => triggerPrint(selectedOrder, true)}
                      className="py-3 rounded-xl bg-[#FBF3E7] hover:bg-[#EFE2D2] text-[#3A2218] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Reimprimir (F6)</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleMarkReady(selectedOrder)}
                      className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Marcar como PRONTO</span>
                    </button>
                  </div>
                )}

                {selectedOrder.status === 'ready' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => triggerPrint(selectedOrder, true)}
                      className="py-3 rounded-xl bg-[#FBF3E7] hover:bg-[#EFE2D2] text-[#3A2218] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Reimprimir (F6)</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleMarkDelivered(selectedOrder)}
                      className="py-3 rounded-xl bg-[#3A2218] hover:bg-[#24130C] text-white font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Registrar Entrega</span>
                    </button>
                  </div>
                )}

                {['delivered', 'cancelled', 'expired'].includes(selectedOrder.status) && (
                  <button
                    type="button"
                    onClick={() => triggerPrint(selectedOrder, true)}
                    className="w-full py-2.5 rounded-xl bg-[#FBF3E7] text-[#3A2218] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Reimprimir comanda (F6)</span>
                  </button>
                )}

                {/* Opções seguras de cancelamento */}
                {!['cancelled', 'delivered'].includes(selectedOrder.status) && (
                  <div className="pt-2 border-t border-[#EFE2D2] grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleCancel(selectedOrder, true)}
                      className="py-2 px-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Cancelar + Devolver estoque</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleCancel(selectedOrder, false)}
                      className="py-2 px-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold cursor-pointer"
                    >
                      Cancelar (sem devolver)
                    </button>
                  </div>
                )}
              </div>

              {/* Histórico Auditável do Pedido */}
              {selectedOrder.events?.length > 0 && (
                <div className="pt-3 border-t border-[#EFE2D2]">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#7A5948] mb-2">
                    Histórico do pedido
                  </p>
                  <div className="space-y-1">
                    {selectedOrder.events.map((ev, i) => (
                      <div key={i} className="text-[11px] text-[#5C3D2E] flex items-start gap-2">
                        <span className="font-mono text-[#8C6D5A] shrink-0">
                          {formatTimeBR(ev.at)}
                        </span>
                        <span>{ev.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function KanbanColumn({ title, subtitle, count, headerBg, emptyText, children }) {
  return (
    <div className="rounded-2xl bg-white/70 border border-[#E5D5C3] overflow-hidden flex flex-col shadow-xs">
      <div className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${headerBg}`}>
        <div>
          <h2 className="font-display font-extrabold text-sm leading-tight">{title}</h2>
          <p className="text-[11px] opacity-80">{subtitle}</p>
        </div>
        <span className="min-w-7 h-7 px-2 rounded-full bg-white/75 text-[#3A2218] font-extrabold text-sm flex items-center justify-center">
          {count}
        </span>
      </div>
      <div className="p-2.5 space-y-2.5 min-h-[220px]">
        {count === 0 ? (
          <div className="text-center py-10 px-4 text-xs text-[#9C8272] font-medium">
            {emptyText}
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

function OrderCard({
  order,
  nowMs,
  focusMode = false,
  accentClass,
  onSelect,
  extraBadge,
  quickActions,
}) {
  return (
    <div
      onClick={onSelect}
      className={`rounded-2xl border border-[#E5D5C3] p-3.5 shadow-xs hover:shadow-md transition cursor-pointer ${accentClass}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`font-display font-extrabold text-[#9B2B1B] leading-none ${
                focusMode ? 'text-2xl' : 'text-xl'
              }`}
            >
              {formatOrderNumber(order.order_number)}
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#FBF3E7] text-[#5C3D2E]">
              {order.origin === 'balcao' ? '🏪 Balcão' : '📱 Online'}
            </span>
          </div>
          <p
            className={`font-extrabold text-[#3A2218] truncate mt-1 ${
              focusMode ? 'text-base' : 'text-sm'
            }`}
          >
            {order.customer_name}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="font-extrabold text-sm text-[#3A2218]">{formatBRL(order.total)}</p>
          <p className="text-[11px] text-[#7A5948] flex items-center justify-end gap-0.5">
            <Clock className="w-3 h-3" />
            {formatElapsed(order.created_at, nowMs)}
          </p>
        </div>
      </div>

      {extraBadge && <div className="mt-2">{extraBadge}</div>}

      {/* Resumo compacto dos itens */}
      <div className="mt-2.5 space-y-0.5 text-xs text-[#4E3427]">
        {(order.items || []).map((it, i) => (
          <div key={i} className="font-semibold truncate">
            • {it.qty}x {it.name}
            {it.flavor ? ` (${it.flavor})` : ''}
          </div>
        ))}
      </div>

      {order.notes && (
        <div className="mt-2 text-[11px] font-bold bg-amber-100/75 text-amber-950 px-2 py-1 rounded-lg line-clamp-2">
          📝 {order.notes}
        </div>
      )}

      {quickActions}
    </div>
  );
}
