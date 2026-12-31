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
  Smartphone,
  FileText,
  Archive,
  Play,
  UtensilsCrossed,
  CupSoda,
  Zap,
} from 'lucide-react';
import {
  archiveClosedRegister,
  cancelOrderAtomic,
  confirmOrderPayment,
  fetchStoreBundle,
  fetchTodayOrders,
  getActiveFlashPromo,
  getCaixaLocalPrefs,
  getClosedRegistersHistory,
  getFlashPromoQueue,
  getHeldOrders,
  getNextCashRegisterId,
  getNotifiedOrdersMap,
  getProductCodesMap,
  getTodayCashSession,
  incrementPrintCount,
  markOrderNotified,
  saveCaixaLocalPrefs,
  saveFlashPromoQueue,
  saveTodayCashSession,
  setProductFlashPromo,
  subscribeRealtime,
  updateOrderPaymentMethod,
  updateOrderStatus,
  updateStoreSettings,
} from '../lib/store';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  buildWhatsAppAwaitingPixText,
  buildWhatsAppReadyText,
  formatBRL,
  formatCountdownShort,
  formatElapsed,
  formatOrderNumber,
  formatTimeBR,
  getBahiaParts,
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
import FlashPromoModal from '../components/FlashPromoModal';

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
  const [showLateHistory, setShowLateHistory] = useState(true);

  // Modais e Impressão
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [posOpen, setPosOpen] = useState(false);
  const [posInitialView, setPosInitialView] = useState('consumer');
  const [heldCount, setHeldCount] = useState(() => getHeldOrders().length);
  const [cashSession, setCashSession] = useState(() => getTodayCashSession());
  const [closedRegisters, setClosedRegisters] = useState(() => getClosedRegistersHistory());
  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [flashModalOpen, setFlashModalOpen] = useState(false);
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

  // Agendador automático da Fila de Ofertas Relâmpago (verifica a cada 15s no horário da Bahia)
  useEffect(() => {
    if (!unlocked || !products.length) return;
    let running = false;
    const checkQueue = async () => {
      if (running) return;
      const qList = getFlashPromoQueue();
      if (!qList.length) return;
      const { dateStr, hours, minutes } = getBahiaParts();
      const nowMins = hours * 60 + minutes;
      const due = qList.filter((entry) => {
        if (!entry.autoActivate || !entry.scheduledTime) return false;
        if (entry.launchedDate === dateStr) return false;
        const [hh, mm] = String(entry.scheduledTime).split(':').map((n) => parseInt(n, 10));
        if (!Number.isFinite(hh) || !Number.isFinite(mm)) return false;
        return nowMins >= hh * 60 + mm;
      });
      if (!due.length) return;

      running = true;
      try {
        const codesMap = getProductCodesMap();
        const prodMap = Object.fromEntries(products.map((p) => [p.id, p]));
        let updatedQueue = [...qList];

        for (const entry of due) {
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
          updatedQueue = updatedQueue.map((item) =>
            item.id === entry.id
              ? { ...item, launchedDate: dateStr, launchedAt: new Date().toISOString() }
              : item
          );
        }
        saveFlashPromoQueue(updatedQueue);
        await loadAll();
      } catch (err) {
        console.error('Erro ao ativar oferta relâmpago agendada:', err);
      } finally {
        running = false;
      }
    };

    checkQueue();
    const timer = setInterval(checkQueue, 15000);
    return () => clearInterval(timer);
  }, [unlocked, products, loadAll]);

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

  function handleOpenWhatsApp(order, mode = 'plain') {
    if (!order?.customer_whatsapp) return;
    let msg = '';
    if (mode === true || mode === 'ready') {
      msg = buildWhatsAppReadyText(order);
    } else if (mode === 'awaiting_pix') {
      msg = buildWhatsAppAwaitingPixText(order);
    }
    openWhatsAppDirect(order.customer_whatsapp, msg, caixaPrefs.whatsappMode || 'app');
    if (mode === true || mode === 'ready' || mode === 'awaiting_pix') {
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
        const waMode =
          selectedOrder.status === 'ready'
            ? 'ready'
            : ['awaiting_pix', 'expired'].includes(selectedOrder.status)
            ? 'awaiting_pix'
            : 'plain';
        handleOpenWhatsApp(selectedOrder, waMode);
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

  // Histórico dedicado: pedidos com "PAGO APÓS EXPIRAR" ou que expiraram hoje
  const lateAndExpiredOrders = useMemo(
    () =>
      filteredOrders
        .filter((o) => o.late_payment_flag || o.status === 'expired')
        .sort((a, b) => {
          if (Boolean(b.late_payment_flag) !== Boolean(a.late_payment_flag)) {
            return b.late_payment_flag ? 1 : -1;
          }
          return b.order_number - a.order_number;
        }),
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

  const activeFlashCount = useMemo(
    () => products.filter((p) => Boolean(getActiveFlashPromo(p, nowMs))).length,
    [products, nowMs]
  );

  const confirmedRevenue = useMemo(() => {
    return activeSessionOrders
      .filter((o) => ['preparing', 'ready', 'delivered'].includes(o.status))
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  }, [activeSessionOrders]);

  const allTodayConfirmedStats = useMemo(() => {
    const confirmed = orders.filter((o) =>
      ['preparing', 'ready', 'delivered'].includes(o.status)
    );
    return {
      count: confirmed.length,
      total: confirmed.reduce((s, o) => s + (Number(o.total) || 0), 0),
    };
  }, [orders]);

  async function handleTogglePause() {
    if (!settings) return;
    // Bloqueia retomar pedidos online se o caixa ainda estiver fechado
    if (settings.orders_paused && !cashSession?.isOpen) {
      alert(
        'Caixa fechado! Informe o saldo inicial e clique em "Abrir Caixa" antes de retomar o recebimento de pedidos online.'
      );
      setCashModalOpen(true);
      return;
    }
    if (!settings.orders_paused) {
      if (
        !window.confirm(
          'Deseja realmente PAUSAR temporariamente o recebimento de novos pedidos online?'
        )
      ) {
        return;
      }
    }
    await updateStoreSettings({ orders_paused: !settings.orders_paused });
    await loadAll();
  }

  async function handleToggleOpen() {
    if (!settings) return;
    // Bloqueia abrir a loja online enquanto o caixa estiver fechado
    if (!settings.is_open && !cashSession?.isOpen) {
      alert(
        'Não é possível abrir a loja online com o caixa fechado! Abra o caixa primeiro para liberar o recebimento de pedidos.'
      );
      setCashModalOpen(true);
      return;
    }
    if (settings.is_open) {
      if (
        !window.confirm(
          'Deseja realmente FECHAR a loja online agora? Novos clientes não conseguirão fazer pedidos até você abrir novamente.'
        )
      ) {
        return;
      }
    }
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

  async function handleOpenRegister({
    openingCash,
    openingNote,
    alsoOpenOnline,
    includePriorTodaySales = true,
  }) {
    const updated = saveTodayCashSession({
      registerId: getNextCashRegisterId(),
      isOpen: true,
      openingCash,
      openingNote,
      openedAt: new Date().toISOString(),
      closedAt: null,
      ...(includePriorTodaySales ? { lastClosedAt: null } : {}),
    });
    setCashSession(updated);
    if (alsoOpenOnline && settings && !settings.is_open) {
      await updateStoreSettings({ is_open: true });
      await loadAll();
    }
  }

  function handleIncludeAllTodaySales() {
    const updated = saveTodayCashSession({ lastClosedAt: null });
    setCashSession(updated);
  }

  async function handleUpdateRegister({ openingCash, openingNote }) {
    const updated = saveTodayCashSession({ openingCash, openingNote });
    setCashSession(updated);
  }

  async function handleCloseRegister(snapshot = null) {
    const nowIso = new Date().toISOString();
    if (snapshot) {
      const nextHist = archiveClosedRegister({
        ...snapshot,
        registerId: snapshot.registerId || cashSession?.registerId || getNextCashRegisterId(),
        closedAt: snapshot.closedAt || nowIso,
      });
      setClosedRegisters(nextHist);
    }
    const updated = saveTodayCashSession({
      registerId: null,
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
    const names = { dinheiro: 'DINHEIRO', pix: 'PIX', debito: 'DÉBITO', credito: 'CRÉDITO' };
    if (
      !window.confirm(
        `Deseja realmente alterar a forma de pagamento do pedido ${formatOrderNumber(
          order.order_number
        )} para ${names[newMethod] || newMethod}?`
      )
    ) {
      return;
    }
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
      <div className="min-h-screen flex items-center justify-center">
        <div className="glass-card rounded-2xl px-6 py-4 flex items-center gap-3">
          <div className="w-4 h-4 rounded-full border-2 border-slate-900 border-t-transparent animate-spin" />
          <p className="font-semibold text-sm text-slate-700">Carregando Central do Caixa...</p>
        </div>
      </div>
    );
  }

  // Tela de PIN de acesso ao Caixa
  if (!unlocked) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlockSubmit}
          className="glass-card rounded-3xl p-8 max-w-sm w-full text-center space-y-5 shadow-2xl"
        >
          <img
            src="/logo.jpg"
            alt="Casinha de Vó"
            className="w-20 h-20 rounded-2xl mx-auto ring-1 ring-slate-900/10 shadow-md object-cover"
          />
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Central do Caixa
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Digite o PIN da equipe para entrar e ativar os alertas sonoros
            </p>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Digite o PIN de acesso"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-white text-center font-mono text-lg font-bold tracking-widest text-slate-900 focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
          </div>
          {pinError && <p className="text-xs font-semibold text-red-600">{pinError}</p>}
          <button
            type="submit"
            className="w-full py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm cursor-pointer shadow-md transition"
          >
            Entrar e Ativar Alertas Sonoros
          </button>
          <Link to="/" className="block text-xs font-medium text-slate-500 hover:text-slate-800 underline">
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

      <div id="app-root" className="min-h-screen text-slate-900 flex flex-col">
        {/* Banner de Alerta de Queda de Internet */}
        {!isOnline && (
          <div className="bg-red-600 text-white px-4 py-2.5 text-center text-sm font-semibold flex items-center justify-center gap-2 animate-pulse">
            <WifiOff className="w-5 h-5" />
            <span>ATENÇÃO: Sem conexão com a internet! Os pedidos online não estão atualizando.</span>
          </div>
        )}

        {/* Top Bar Operacional — Liquid Glass 2026 */}
        <header className="glass-header text-white px-4 py-3 sticky top-0 z-30">
          <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
            {/* Marca + Status */}
            <div className="flex items-center gap-3">
              <img
                src="/logo.jpg"
                alt="Casinha de Vó"
                className="w-10 h-10 rounded-xl ring-1 ring-white/20 shadow-sm object-cover"
              />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-bold tracking-tight leading-none text-white">
                    Casinha de Vó — Caixa
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                      !isOnline
                        ? 'bg-red-500/20 text-red-200 border-red-400/30'
                        : realtimeStatus === 'SUBSCRIBED'
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                        : 'bg-amber-500/20 text-amber-200 border-amber-400/30'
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
                <p className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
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

            {/* Ações Críticas */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCashModalOpen(true)}
                className={`px-3.5 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition ${
                  cashSession?.isOpen
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-rose-600 hover:bg-rose-500 text-white'
                }`}
                title="Abrir ou Fechar Caixa do dia"
              >
                <Wallet className="w-4 h-4" />
                <span className="tabular-nums">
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
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition"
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
                  className="px-3 py-2 rounded-xl bg-amber-300 hover:bg-amber-200 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                  title="Ver pedidos pausados em espera (standby)"
                >
                  <PauseCircle className="w-4 h-4" />
                  <span>Em Espera ({heldCount})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setFlashModalOpen(true)}
                className={`px-3 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition border ${
                  activeFlashCount > 0
                    ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-300 shadow-sm'
                    : 'bg-white/10 hover:bg-white/15 text-slate-100 border-white/10'
                }`}
                title="Criar ou editar Promoções Relâmpago com tempo limitado"
              >
                <Zap className="w-4 h-4" />
                <span>
                  {activeFlashCount > 0 ? `Relâmpago (${activeFlashCount})` : 'Relâmpago'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleTogglePause}
                className={`px-3 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition border ${
                  settings?.orders_paused
                    ? 'bg-red-600 hover:bg-red-500 text-white border-red-400/40 animate-pulse'
                    : 'bg-white/10 hover:bg-white/15 text-slate-100 border-white/10'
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
                className={`px-3 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition border ${
                  focusMode
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-white/10 hover:bg-white/15 text-slate-100 border-white/10'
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
                className={`p-2 rounded-xl cursor-pointer border transition ${
                  soundEnabled
                    ? 'bg-emerald-600/90 text-white border-emerald-400/30'
                    : 'bg-white/10 text-slate-400 border-white/10'
                }`}
                title={soundEnabled ? 'Alertas sonoros ativados' : 'Alertas sonoros mudos'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleCycleVoiceMode}
                className={`px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition border ${
                  caixaPrefs.voiceMode && caixaPrefs.voiceMode !== 'off'
                    ? 'bg-sky-600 hover:bg-sky-500 text-white border-sky-400/30'
                    : 'bg-white/10 hover:bg-white/15 text-slate-300 border-white/10'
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
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
                    title="Copiar link do painel da cozinha (/cozinha)"
                  >
                    {copiedKitchenLink ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <ChefHat className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">
                      {copiedKitchenLink ? 'Copiado!' : 'Link Cozinha'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
                    title="Copiar mensagem pronta com o link para o grupo do WhatsApp"
                  >
                    {copiedInvite ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Share2 className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">
                      {copiedInvite ? 'Copiado!' : 'Link p/ Grupo'}
                    </span>
                  </button>

                  <Link
                    to="/"
                    target="_blank"
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-slate-100 transition"
                    title="Abrir cardápio do cliente em nova aba"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Sub-barra Liquid Glass de Abas + Indicadores */}
        {!focusMode && (
          <div className="glass-bar px-4 py-2.5">
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
              {/* Abas */}
              <div className="flex items-center gap-1 bg-slate-200/60 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab('kanban')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                    activeTab === 'kanban'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                  <span>Pedidos ao Vivo</span>
                  {colConferir.length > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 font-bold text-[10px] tabular-nums">
                      {colConferir.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('estoque')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                    activeTab === 'estoque'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Package className="w-4 h-4" />
                  <span>Cardápio & Estoque</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('fechamento')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                    activeTab === 'fechamento'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Fechamento & Config</span>
                </button>
              </div>

              {/* Resumo rápido + Abrir/Fechar loja */}
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <div className="hidden md:flex items-center gap-3.5 glass-pill rounded-xl px-3.5 py-1.5 tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    Conferir: <strong className="text-slate-900">{colConferir.length}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-orange-500" />
                    Preparo: <strong className="text-slate-900">{colPreparing.length}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    Prontos: <strong className="text-slate-900">{colReady.length}</strong>
                  </span>
                  <span className="h-3.5 w-px bg-slate-200" />
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-bold font-mono">
                    <Wallet className="w-3.5 h-3.5" />
                    {formatBRL(confirmedRevenue)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleUpdateCaixaPrefs({
                      autoPrintOnPixConfirm: caixaPrefs.autoPrintOnPixConfirm === false,
                    })
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer transition ${
                    caixaPrefs.autoPrintOnPixConfirm !== false
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                  title="Ativar ou desativar impressão automática ao clicar em Confirmar no Conferir Pix"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    {caixaPrefs.autoPrintOnPixConfirm !== false
                      ? 'Auto-Imprimir Pix: ON'
                      : 'Auto-Imprimir Pix: OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleOpen}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer transition ${
                    settings?.is_open
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      settings?.is_open ? 'bg-emerald-500' : 'bg-red-500'
                    }`}
                  />
                  <span>{settings?.is_open ? 'Loja Aberta' : 'Loja Fechada'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => loadAll()}
                  className="p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 cursor-pointer transition"
                  title="Atualizar agora"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Banner caso o Caixa do dia ainda não tenha sido aberto */}
        {!cashSession?.isOpen && (
          <div className="bg-rose-600 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-medium">
              <Wallet className="w-4 h-4 shrink-0" />
              <span>
                {allTodayConfirmedStats.count > 0
                  ? `Caixa fechado — há ${allTodayConfirmedStats.count} vendas de hoje (${formatBRL(allTodayConfirmedStats.total)}) prontas para entrar no fechamento ao abrir o caixa.`
                  : 'Caixa de hoje fechado — abra o caixa (saldo inicial) para liberar o recebimento de pedidos online.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {settings?.is_open && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!window.confirm('Deseja realmente fechar a loja online agora?')) return;
                    await updateStoreSettings({ is_open: false });
                    await loadAll();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-900/60 hover:bg-rose-900/80 text-white font-semibold text-xs border border-white/20 cursor-pointer transition"
                >
                  Fechar Loja Online
                </button>
              )}
              <button
                type="button"
                onClick={() => setCashModalOpen(true)}
                className="px-3.5 py-1.5 rounded-lg bg-white text-rose-700 font-semibold text-xs shadow-xs flex items-center gap-1.5 cursor-pointer hover:bg-rose-50 transition"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Abrir Caixa Agora</span>
              </button>
            </div>
          </div>
        )}

        {/* CONTEÚDO PRINCIPAL */}
        <main className="flex-1 max-w-[1600px] w-full mx-auto p-4 space-y-4">
          {activeTab === 'kanban' && (
            <>
              {/* Barra de Produção Consolidada da Cozinha + Busca */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {kitchenBatch.length > 0 ? (
                  <div className="flex-1 min-w-[260px] bg-orange-50/90 border border-orange-200 rounded-2xl px-4 py-2.5 flex items-center gap-2.5 flex-wrap shadow-xs">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-900 uppercase tracking-wide">
                      <ChefHat className="w-4 h-4 text-orange-600" />
                      Produção na cozinha agora:
                    </span>
                    {kitchenBatch.map(([name, qty]) => (
                      <span
                        key={name}
                        className="px-2.5 py-0.5 rounded-lg bg-white border border-orange-200 text-xs font-bold text-orange-950 tabular-nums"
                      >
                        {qty}x {name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs font-medium text-slate-500 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <span>
                      Foque nos cartões <strong className="text-amber-700">Amarelos</strong> (conferir
                      Pix) e <strong className="text-emerald-700">Verdes</strong> (entregar).
                    </span>
                  </div>
                )}

                {!focusMode && (
                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Buscar nº ou nome..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white/90 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
                    />
                  </div>
                )}
              </div>

              {/* KANBAN POR COR FIXA */}
              <div
                className={`grid grid-cols-1 gap-4 items-start ${
                  focusMode
                    ? 'md:grid-cols-3'
                    : 'md:grid-cols-2 xl:grid-cols-4'
                }`}
              >
                {/* COLUNA 1: AGUARDANDO PIX */}
                {!focusMode && (
                  <KanbanColumn
                    title="Aguardando Pix"
                    dotClass="bg-slate-400"
                    subtitle="Cliente ainda pagando — clique p/ orientar"
                    count={colAwaiting.length}
                    headerBg="bg-slate-100/90 text-slate-800 border-slate-200"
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
                      const minsElapsed = getMinutesSince(order.created_at, nowMs);
                      const isDelayed = minsElapsed >= 2;
                      const guidedAt = notifiedMap[order.id];
                      return (
                        <OrderCard
                          key={order.id}
                          order={order}
                          nowMs={nowMs}
                          accentClass={
                            isDelayed
                              ? 'border-l-4 border-l-amber-400 bg-amber-50/25 ring-1 ring-amber-200'
                              : 'border-l-4 border-l-slate-400 bg-white/90'
                          }
                          onSelect={() => setSelectedOrderId(order.id)}
                          extraBadge={
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                                <Clock className="w-3 h-3" />
                                {formatCountdownShort(leftSec)}
                              </span>
                              {isDelayed && !guidedAt && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-full">
                                  Demorando — orientar
                                </span>
                              )}
                              {guidedAt && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                                  <Check className="w-3 h-3" />
                                  Orientado às {formatTimeBR(guidedAt)}
                                </span>
                              )}
                            </div>
                          }
                          quickActions={
                            order.customer_whatsapp ? (
                              <div className="pt-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenWhatsApp(order, 'awaiting_pix');
                                  }}
                                  className={`w-full py-2 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                                    isDelayed && !guidedAt
                                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-2xs'
                                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                                  }`}
                                  title="Enviar orientação no WhatsApp para o cliente voltar na página do pedido e enviar o comprovante"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>
                                    {guidedAt ? 'Reenviar orientação Pix' : 'Orientar no WhatsApp'}
                                  </span>
                                </button>
                              </div>
                            ) : null
                          }
                        />
                      );
                    })}
                  </KanbanColumn>
                )}

                {/* COLUNA 2: CONFERIR PIX (AMARELO) */}
                <KanbanColumn
                  title="Conferir Pix"
                  dotClass="bg-amber-500"
                  subtitle="Cliente informou pagamento — conferir"
                  count={colConferir.length}
                  headerBg="bg-amber-100/95 text-amber-950 border-amber-300"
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
                            ? 'border-l-red-600 ring-2 ring-red-200 bg-red-50/40'
                            : 'border-l-amber-500 ring-1 ring-amber-200 bg-amber-50/30'
                        }`}
                        onSelect={() => setSelectedOrderId(order.id)}
                        extraBadge={
                          order.late_payment_flag ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-red-600 text-white px-2 py-0.5 rounded-md">
                              <AlertTriangle className="w-3 h-3" />
                              PAGO APÓS EXPIRAR
                            </span>
                          ) : isUrgent ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded-md">
                              <Clock className="w-3 h-3" />
                              {minsWaiting} min esperando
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
                                handleConfirmAndPrint(
                                  order,
                                  caixaPrefs.autoPrintOnPixConfirm !== false
                                );
                              }}
                              className={`py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                                !order.customer_whatsapp ? 'col-span-2' : ''
                              }`}
                            >
                              {caixaPrefs.autoPrintOnPixConfirm !== false ? (
                                <>
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>Confirmar</span>
                                </>
                              ) : (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Confirmar</span>
                                </>
                              )}
                            </button>
                          </div>
                        }
                      />
                    );
                  })}
                </KanbanColumn>

                {/* COLUNA 3: EM PREPARO (LARANJA) */}
                <KanbanColumn
                  title="Em Preparo"
                  dotClass="bg-orange-500"
                  subtitle="Pago e enviado para a cozinha"
                  count={colPreparing.length}
                  headerBg="bg-orange-100/95 text-orange-950 border-orange-300"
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
                            className="py-2 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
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
                            className="col-span-2 py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Pronto!</span>
                          </button>
                        </div>
                      }
                    />
                  ))}
                </KanbanColumn>

                {/* COLUNA 4: PRONTO PARA RETIRADA (VERDE) */}
                <KanbanColumn
                  title="Pronto p/ Retirada"
                  dotClass="bg-emerald-500"
                  subtitle="Aguardando cliente retirar no balcão"
                  count={colReady.length}
                  headerBg="bg-emerald-100/95 text-emerald-950 border-emerald-300"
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
                          : 'border-l-4 border-l-emerald-600 bg-emerald-50/45 ring-2 ring-emerald-300'
                      }
                      onSelect={() => setSelectedOrderId(order.id)}
                      extraBadge={
                        notifiedAt ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <Check className="w-3 h-3" />
                            Avisado às {formatTimeBR(notifiedAt)}
                          </span>
                        ) : order.customer_whatsapp ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full">
                            <MessageCircle className="w-3 h-3" />
                            Falta avisar o cliente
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
                              className="py-2 px-2 rounded-xl bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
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
                                className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition ${
                                  notifiedAt
                                    ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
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
                                className="py-2 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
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
                              className="w-full py-2 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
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

              {/* Histórico Dedicado: Pagos após expirar & Expirados de Hoje */}
              {!focusMode && lateAndExpiredOrders.length > 0 && (
                <section className="glass-card rounded-2xl overflow-hidden border-rose-200/80">
                  <button
                    type="button"
                    onClick={() => setShowLateHistory((v) => !v)}
                    className="w-full px-4 py-3 bg-rose-50/70 hover:bg-rose-50 flex items-center justify-between text-xs font-bold text-rose-900 cursor-pointer transition"
                  >
                    <span className="inline-flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                      <span>
                        Histórico: Pagos após Expirar & Expirados ({lateAndExpiredOrders.length})
                      </span>
                      {lateAndExpiredOrders.some((o) => o.late_payment_flag) && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                          {lateAndExpiredOrders.filter((o) => o.late_payment_flag).length} pago(s) após expirar
                        </span>
                      )}
                    </span>
                    <span className="text-rose-700 font-semibold">
                      {showLateHistory ? 'Ocultar' : 'Mostrar'}
                    </span>
                  </button>
                  {showLateHistory && (
                    <div className="divide-y divide-slate-100 border-t border-rose-200/60 bg-white/95">
                      {lateAndExpiredOrders.map((o) => {
                        const meta = STATUS_META[o.status] || STATUS_META.expired;
                        const guidedAt = notifiedMap[o.id];
                        return (
                          <div
                            key={o.id}
                            onClick={() => setSelectedOrderId(o.id)}
                            className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50 cursor-pointer ${
                              o.late_payment_flag ? 'bg-rose-50/35' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2.5 flex-wrap min-w-[220px]">
                              <span className="font-mono font-bold text-sm text-[#9B2B1B]">
                                {formatOrderNumber(o.order_number)}
                              </span>
                              <span className="font-bold text-slate-900">{o.customer_name}</span>
                              {o.late_payment_flag && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white font-bold text-[10px]">
                                  <AlertTriangle className="w-3 h-3" />
                                  PAGO APÓS EXPIRAR
                                </span>
                              )}
                              <span className={`px-2 py-0.5 rounded-full font-semibold text-[10px] ${meta.badge}`}>
                                {meta.label}
                              </span>
                              <span className="text-slate-500 font-mono text-[11px]">
                                Criado {formatTimeBR(o.created_at)}
                                {o.pix_reported_at
                                  ? ` • Pix informado ${formatTimeBR(o.pix_reported_at)}`
                                  : ''}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-slate-900">
                                {formatBRL(o.total)}
                              </span>
                              {o.customer_whatsapp && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenWhatsApp(o, 'awaiting_pix');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                  title="Enviar orientação por WhatsApp"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>{guidedAt ? 'Reenviar aviso' : 'Orientar WhatsApp'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Histórico Recolhível de Entregues / Cancelados / Expirados */}
              {!focusMode && archivedOrders.length > 0 && (
                <section className="glass-card rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowArchive((v) => !v)}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50/80 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Archive className="w-4 h-4 text-slate-400" />
                      Histórico de hoje ({archivedOrders.length} entregues / cancelados / expirados)
                    </span>
                    <span className="text-slate-400">{showArchive ? 'Ocultar' : 'Ver histórico'}</span>
                  </button>
                  {showArchive && (
                    <div className="divide-y divide-slate-100 border-t border-slate-200/80">
                      {archivedOrders.map((o) => {
                        const meta = STATUS_META[o.status] || STATUS_META.delivered;
                        return (
                          <div
                            key={o.id}
                            onClick={() => setSelectedOrderId(o.id)}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono font-bold text-sm text-slate-900">
                                {formatOrderNumber(o.order_number)}
                              </span>
                              <span className="font-semibold text-slate-800">{o.customer_name}</span>
                              <span className={`px-2 py-0.5 rounded-full font-semibold text-[10px] ${meta.badge}`}>
                                {meta.label}
                              </span>
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                {o.origin === 'balcao' ? (
                                  <><Store className="w-3 h-3" /> Balcão</>
                                ) : (
                                  <><Smartphone className="w-3 h-3" /> Online</>
                                )}{' '}
                                • {formatTimeBR(o.created_at)}
                              </span>
                            </div>
                            <span className="font-mono font-bold text-slate-900">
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
            <StockManagerTab
              products={products}
              pools={pools}
              onRefresh={loadAll}
              onOpenFlashPromo={() => setFlashModalOpen(true)}
            />
          )}

          {activeTab === 'fechamento' && !focusMode && (
            <CashClosingTab
              orders={activeSessionOrders}
              allTodayOrders={orders}
              settings={settings}
              cashSession={cashSession}
              closedRegisters={closedRegisters}
              onCashSessionChange={setCashSession}
              onOpenCashModal={() => setCashModalOpen(true)}
              onCloseRegister={handleCloseRegister}
              onIncludeAllTodaySales={handleIncludeAllTodaySales}
              caixaPrefs={caixaPrefs}
              onCaixaPrefsChange={handleUpdateCaixaPrefs}
              onRefresh={loadAll}
              onPrintClosing={(report) => setPrintJob({ closingReport: report })}
              onReprintOrder={(o) => triggerPrint(o, true)}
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

        {/* Barra discreta de atalhos de teclado */}
        <footer className="hidden md:flex items-center justify-center flex-wrap gap-x-4 gap-y-1 px-4 py-2 glass-bar border-t border-slate-200/80 border-b-0 text-[11px] font-medium text-slate-500">
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700 shadow-2xs">F5</kbd> PDV Balcão</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700 shadow-2xs">F6</kbd> Imprimir Pedido</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700 shadow-2xs">F7</kbd> Confirmar s/ imprimir</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700 shadow-2xs">F3</kbd> Estoque</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700 shadow-2xs">F4</kbd> WhatsApp</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700 shadow-2xs">F2</kbd> Fechamento</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700 shadow-2xs">Esc</kbd> Voltar</span>
        </footer>
      </div>

      {/* Modal Promoções Relâmpago */}
      <FlashPromoModal
        open={flashModalOpen}
        onClose={() => setFlashModalOpen(false)}
        products={products}
        onRefresh={loadAll}
      />

      {/* Modal Abrir / Fechar Caixa */}
      <CashRegisterModal
        open={cashModalOpen}
        onClose={() => setCashModalOpen(false)}
        session={cashSession}
        onSessionChange={setCashSession}
        orders={activeSessionOrders}
        allTodayOrders={orders}
        products={products}
        onRefreshProducts={loadAll}
        settings={settings}
        onOpenRegister={handleOpenRegister}
        onUpdateRegister={handleUpdateRegister}
        onCloseRegister={handleCloseRegister}
        onPrintClosing={(report) => setPrintJob({ closingReport: report })}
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
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-3 overflow-hidden overscroll-none">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto overscroll-contain shadow-2xl border border-slate-200 animate-fade-up">
            {/* Cabeçalho do Modal */}
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-mono text-2xl font-bold text-[#9B2B1B]">
                  {formatOrderNumber(selectedOrder.order_number)}
                </span>
                <div>
                  <h3 className="font-bold text-base text-slate-900 leading-tight">
                    {selectedOrder.customer_name}
                  </h3>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                    {selectedOrder.origin === 'balcao' ? (
                      <><Store className="w-3.5 h-3.5" /> Venda Balcão</>
                    ) : (
                      <><Smartphone className="w-3.5 h-3.5" /> Pedido Online</>
                    )}{' '}
                    • {formatTimeBR(selectedOrder.created_at)} ({formatElapsed(selectedOrder.created_at, nowMs)})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="p-2 rounded-full hover:bg-slate-200/70 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {selectedOrder.late_payment_flag && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                  <span>
                    Atenção: este cliente clicou em "Já paguei" APÓS o tempo da reserva expirar.
                    Confira o comprovante e verifique se ainda há estoque antes de confirmar!
                  </span>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      (STATUS_META[selectedOrder.status] || STATUS_META.awaiting_pix).badge
                    }`}
                  >
                    {(STATUS_META[selectedOrder.status] || STATUS_META.awaiting_pix).label}
                  </span>
                  <span className="text-xs font-semibold text-slate-500 uppercase font-mono">
                    Impressões: {selectedOrder.printed_count || 0}x
                  </span>
                </div>

                {!['cancelled', 'expired'].includes(selectedOrder.status) && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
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
                            className={`py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                              isCur
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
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
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                {(selectedOrder.items || []).some((i) => i.prep_station !== 'balcao') && (
                  <div className="p-3 bg-orange-50/60 border-b border-slate-200">
                    <p className="text-[11px] font-bold uppercase text-orange-800 mb-1.5 flex items-center gap-1.5">
                      <UtensilsCrossed className="w-3.5 h-3.5" />
                      Cozinha (Preparar)
                    </p>
                    {(selectedOrder.items || [])
                      .filter((i) => i.prep_station !== 'balcao')
                      .map((it, idx) => (
                        <div key={idx} className="flex justify-between text-sm font-semibold py-0.5 text-slate-800">
                          <span>
                            {it.qty}x {it.name}
                            {it.flavor ? ` (${it.flavor})` : ''}
                          </span>
                          <span className="font-mono">{formatBRL(it.line_total ?? it.unit_price * it.qty)}</span>
                        </div>
                      ))}
                  </div>
                )}

                {(selectedOrder.items || []).some((i) => i.prep_station === 'balcao') && (
                  <div className="p-3 bg-sky-50/50">
                    <p className="text-[11px] font-bold uppercase text-sky-800 mb-1.5 flex items-center gap-1.5">
                      <CupSoda className="w-3.5 h-3.5" />
                      Balcão / Prontos (Separar)
                    </p>
                    {(selectedOrder.items || [])
                      .filter((i) => i.prep_station === 'balcao')
                      .map((it, idx) => (
                        <div key={idx} className="flex justify-between text-sm font-semibold py-0.5 text-slate-800">
                          <span>
                            {it.qty}x {it.name}
                            {it.flavor ? ` (${it.flavor})` : ''}
                          </span>
                          <span className="font-mono">{formatBRL(it.line_total ?? it.unit_price * it.qty)}</span>
                        </div>
                      ))}
                  </div>
                )}

                <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                  <span className="font-semibold text-sm text-slate-600">Total</span>
                  <span className="font-mono text-xl font-bold text-slate-900">
                    {formatBRL(selectedOrder.total)}
                  </span>
                </div>
              </div>

              {selectedOrder.notes && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm font-semibold text-amber-900 flex items-start gap-2">
                  <FileText className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>Observação: {selectedOrder.notes}</span>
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
                      handleOpenWhatsApp(
                        selectedOrder,
                        selectedOrder.status === 'ready'
                          ? 'ready'
                          : ['awaiting_pix', 'expired'].includes(selectedOrder.status)
                          ? 'awaiting_pix'
                          : 'plain'
                      )
                    }
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>
                      {selectedOrder.status === 'ready'
                        ? notifiedMap[selectedOrder.id]
                          ? `Avisado às ${formatTimeBR(notifiedMap[selectedOrder.id])} — Enviar novamente (F4)`
                          : 'Avisar no WhatsApp que está PRONTO (F4)'
                        : ['awaiting_pix', 'expired'].includes(selectedOrder.status)
                        ? 'Enviar orientação Pix no WhatsApp (voltar na página / comprovante) (F4)'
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

function KanbanColumn({ title, dotClass, subtitle, count, headerBg, emptyText, children }) {
  return (
    <div className="glass-card rounded-2xl overflow-hidden flex flex-col">
      <div className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${headerBg}`}>
        <div>
          <h2 className="font-bold text-sm leading-tight flex items-center gap-2">
            {dotClass && <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`} />}
            <span>{title}</span>
          </h2>
          <p className="text-[11px] opacity-75 mt-0.5">{subtitle}</p>
        </div>
        <span className="min-w-7 h-7 px-2 rounded-full bg-white/85 text-slate-900 font-mono font-bold text-xs flex items-center justify-center shadow-2xs">
          {count}
        </span>
      </div>
      <div className="p-2.5 space-y-2.5 min-h-[220px]">
        {count === 0 ? (
          <div className="text-center py-10 px-4 text-xs text-slate-400 font-medium">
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
      className={`rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs hover:shadow-md transition cursor-pointer ${accentClass}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`font-mono font-bold text-[#9B2B1B] leading-none ${
                focusMode ? 'text-2xl' : 'text-lg'
              }`}
            >
              {formatOrderNumber(order.order_number)}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
              {order.origin === 'balcao' ? (
                <><Store className="w-3 h-3" /> Balcão</>
              ) : (
                <><Smartphone className="w-3 h-3" /> Online</>
              )}
            </span>
          </div>
          <p
            className={`font-bold text-slate-900 truncate mt-1 ${
              focusMode ? 'text-base' : 'text-sm'
            }`}
          >
            {order.customer_name}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="font-mono font-bold text-sm text-slate-900">{formatBRL(order.total)}</p>
          <p className="text-[11px] text-slate-400 flex items-center justify-end gap-0.5 font-mono">
            <Clock className="w-3 h-3" />
            {formatElapsed(order.created_at, nowMs)}
          </p>
        </div>
      </div>

      {extraBadge && <div className="mt-2">{extraBadge}</div>}

      {/* Resumo compacto dos itens */}
      <div className="mt-2.5 space-y-0.5 text-xs text-slate-600">
        {(order.items || []).map((it, i) => (
          <div key={i} className="font-medium truncate">
            • {it.qty}x {it.name}
            {it.flavor ? ` (${it.flavor})` : ''}
          </div>
        ))}
      </div>

      {order.notes && (
        <div className="mt-2 text-[11px] font-semibold bg-amber-50 border border-amber-200/80 text-amber-900 px-2.5 py-1.5 rounded-lg flex items-start gap-1.5">
          <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span className="line-clamp-2">{order.notes}</span>
        </div>
      )}

      {quickActions}
    </div>
  );
}
