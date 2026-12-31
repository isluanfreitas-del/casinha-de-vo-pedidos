import { supabase, isSupabaseConfigured } from './supabase';
import { getBahiaParts, getPromoStatus } from './format';

// ============================================================================
// DADOS PADRÃO (USADOS NO MODO DEMO LOCAL ANTES DE CONECTAR AO SUPABASE)
// ============================================================================
const STORAGE_KEY = 'casinha_de_vo_demo_db_v1';
const CHANNEL_NAME = 'casinha_de_vo_demo_sync';

export const DEFAULT_SETTINGS = {
  id: 1,
  store_name: 'Casinha de Vó',
  subtitle: 'Restaurante e Cafeteria',
  address: 'Rua Leolinda Bacelar Lima, 246, Centro, Feira de Santana - BA',
  whatsapp: '5575983577835',
  pix_key: '58335388000161',
  pix_key_display: '58.335.388/0001-61',
  pix_merchant_name: 'RESTAURANTE CASINHA DE VO',
  pix_merchant_city: 'FEIRA SANTANA',
  pix_bank_name: 'Banco Cora',
  is_open: true,
  orders_paused: false,
  pause_message: 'Pausa rápida para organizar a cozinha! Voltamos em instantes.',
  promo_enabled: true,
  promo_cutoff_time: '20:00',
  reservation_minutes: 6,
  printer_width: '80mm',
  print_prices: true,
  print_copies: 1,
  caixa_pin: import.meta.env.VITE_CAIXA_PIN || '7788',
};

const DEFAULT_POOLS = [
  { id: 'pool_beijus', name: 'Beijus (massa compartilhada)', stock_qty: 20, initial_qty: 20 },
];

const DEFAULT_PRODUCTS = [
  { id: 'p-pastel-frango', name: 'Pastel de Frango', description: 'Frito na hora, bem recheado e crocante', category: 'Pastéis', emoji: '🥟', normal_price: 8.5, promo_price: 7.0, stock_mode: 'individual', stock_qty: 10, initial_qty: 10, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'cozinha', flavors: [], sort_order: 10 },
  { id: 'p-pastel-carne', name: 'Pastel de Carne', description: 'Frito na hora, carne moída temperada', category: 'Pastéis', emoji: '🥟', normal_price: 11.0, promo_price: 9.0, stock_mode: 'individual', stock_qty: 10, initial_qty: 10, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'cozinha', flavors: [], sort_order: 11 },
  { id: 'p-pastel-misto', name: 'Pastel Misto', description: 'Queijo e presunto derretidos, frito na hora', category: 'Pastéis', emoji: '🥟', normal_price: 8.5, promo_price: 7.0, stock_mode: 'individual', stock_qty: 10, initial_qty: 10, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'cozinha', flavors: [], sort_order: 12 },

  { id: 'p-beiju-manteiga', name: 'Beiju com Manteiga', description: 'Tapioca quentinha feita na chapa com manteiga', category: 'Beijus', emoji: '🥞', normal_price: 7.5, promo_price: 6.0, stock_mode: 'shared', stock_qty: 0, initial_qty: 0, stock_pool_id: 'pool_beijus', is_available: true, is_active: true, prep_station: 'cozinha', flavors: [], sort_order: 20 },
  { id: 'p-beiju-carne', name: 'Beiju de Carne', description: 'Tapioca na chapa com carne bem temperada', category: 'Beijus', emoji: '🥞', normal_price: 14.5, promo_price: 12.0, stock_mode: 'shared', stock_qty: 0, initial_qty: 0, stock_pool_id: 'pool_beijus', is_available: true, is_active: true, prep_station: 'cozinha', flavors: [], sort_order: 21 },
  { id: 'p-beiju-frango', name: 'Beiju de Frango', description: 'Tapioca na chapa com frango desfiado', category: 'Beijus', emoji: '🥞', normal_price: 12.0, promo_price: 10.0, stock_mode: 'shared', stock_qty: 0, initial_qty: 0, stock_pool_id: 'pool_beijus', is_available: true, is_active: true, prep_station: 'cozinha', flavors: [], sort_order: 22 },
  { id: 'p-beiju-queijo', name: 'Beiju com Queijo', description: 'Tapioca na chapa com queijo derretido', category: 'Beijus', emoji: '🥞', normal_price: 10.0, promo_price: 8.0, stock_mode: 'shared', stock_qty: 0, initial_qty: 0, stock_pool_id: 'pool_beijus', is_available: true, is_active: true, prep_station: 'cozinha', flavors: [], sort_order: 23 },
  { id: 'p-beiju-frango-queijo', name: 'Beiju Frango com Queijo', description: 'Tapioca na chapa com frango desfiado e queijo', category: 'Beijus', emoji: '🥞', normal_price: 14.5, promo_price: 12.0, stock_mode: 'shared', stock_qty: 0, initial_qty: 0, stock_pool_id: 'pool_beijus', is_available: true, is_active: true, prep_station: 'cozinha', flavors: [], sort_order: 24 },

  { id: 'p-empanada-frango', name: 'Empanada de Frango (Fatia)', description: 'Fatia generosa servida na embalagem', category: 'Salgados', emoji: '🥧', normal_price: 9.0, promo_price: 7.5, stock_mode: 'individual', stock_qty: 20, initial_qty: 20, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 30 },

  { id: 'p-empada-doce', name: 'Empada Doce', description: 'Massa que derrete na boca com leite condensado', category: 'Doces', emoji: '🥧', normal_price: 3.0, promo_price: 2.0, stock_mode: 'individual', stock_qty: 49, initial_qty: 49, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 40 },
  { id: 'p-bolo-choc', name: 'Bolo de Chocolate (Fatia)', description: 'Fatia fofinha já embalada pronta para retirar', category: 'Doces', emoji: '🍰', normal_price: 11.0, promo_price: 7.0, stock_mode: 'individual', stock_qty: 8, initial_qty: 8, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 41 },

  { id: 'p-cafe-preto-p', name: 'Café Preto P (100 ml)', description: 'Passado na hora, quentinho', category: 'Cafés', emoji: '☕', normal_price: 2.5, promo_price: 2.0, stock_mode: 'manual', stock_qty: 0, initial_qty: 0, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 50 },
  { id: 'p-cafe-leite-p', name: 'Café com Leite P (100 ml)', description: 'Cremoso e quentinho', category: 'Cafés', emoji: '☕', normal_price: 3.0, promo_price: 2.5, stock_mode: 'manual', stock_qty: 0, initial_qty: 0, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 51 },
  { id: 'p-cafe-preto-g', name: 'Café Preto G (200 ml)', description: 'Copo grande para dar energia na aula', category: 'Cafés', emoji: '☕', normal_price: 4.25, promo_price: 3.5, stock_mode: 'manual', stock_qty: 0, initial_qty: 0, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 52 },
  { id: 'p-cafe-leite-g', name: 'Café com Leite G (200 ml)', description: 'Copo grande cremoso', category: 'Cafés', emoji: '☕', normal_price: 5.0, promo_price: 4.0, stock_mode: 'manual', stock_qty: 0, initial_qty: 0, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 53 },

  { id: 'p-coca', name: 'Coca-Cola (Lata)', description: 'Bem gelada 350 ml', category: 'Bebidas', emoji: '🥤', normal_price: 7.5, promo_price: 6.0, stock_mode: 'individual', stock_qty: 24, initial_qty: 24, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 60 },
  { id: 'p-coca-zero', name: 'Coca-Cola Zero (Lata)', description: 'Bem gelada 350 ml', category: 'Bebidas', emoji: '🥤', normal_price: 7.5, promo_price: 6.0, stock_mode: 'individual', stock_qty: 12, initial_qty: 12, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 61 },
  { id: 'p-guarana', name: 'Guaraná Antarctica (Lata)', description: 'Bem gelado 350 ml', category: 'Bebidas', emoji: '🥤', normal_price: 6.75, promo_price: 5.5, stock_mode: 'individual', stock_qty: 18, initial_qty: 18, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 62 },
  { id: 'p-fanta', name: 'Fanta Laranja (Lata)', description: 'Bem gelada 350 ml', category: 'Bebidas', emoji: '🥤', normal_price: 6.75, promo_price: 5.5, stock_mode: 'individual', stock_qty: 12, initial_qty: 12, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: [], sort_order: 63 },
  { id: 'p-suco', name: 'Suco Natural (300 ml)', description: 'Escolha o sabor disponível hoje', category: 'Bebidas', emoji: '🧃', normal_price: 7.0, promo_price: 6.0, stock_mode: 'manual', stock_qty: 0, initial_qty: 0, stock_pool_id: null, is_available: true, is_active: true, prep_station: 'balcao', flavors: ['Acerola', 'Goiaba', 'Maracujá'], sort_order: 64 },
];

function randomId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

let broadcastChannel = null;
function getChannel() {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
  }
  return broadcastChannel;
}

function loadDemoDb() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.settings?.caixa_pin === '2026') {
        parsed.settings.caixa_pin = DEFAULT_SETTINGS.caixa_pin;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      }
      return parsed;
    } catch {
      // reset below
    }
  }
  const initial = {
    settings: { ...DEFAULT_SETTINGS },
    pools: DEFAULT_POOLS.map((p) => ({ ...p })),
    products: DEFAULT_PRODUCTS.map((p) => ({ ...p })),
    orders: [],
    counters: {},
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  return initial;
}

function saveDemoDb(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  getChannel()?.postMessage({ type: 'sync', at: Date.now() });
}

function releaseExpiredDemo(db) {
  const nowMs = Date.now();
  let changed = false;
  for (const order of db.orders) {
    if (
      order.status === 'awaiting_pix' &&
      order.stock_deducted &&
      order.reservation_expires_at &&
      new Date(order.reservation_expires_at).getTime() < nowMs
    ) {
      for (const item of order.items || []) {
        if (item.stock_mode === 'individual') {
          const prod = db.products.find((p) => p.id === item.product_id);
          if (prod) prod.stock_qty += item.qty;
        } else if (item.stock_mode === 'shared' && item.stock_pool_id) {
          const pool = db.pools.find((p) => p.id === item.stock_pool_id);
          if (pool) pool.stock_qty += item.qty;
        }
      }
      order.status = 'expired';
      order.stock_deducted = false;
      order.updated_at = new Date().toISOString();
      order.events = [
        ...(order.events || []),
        { at: order.updated_at, type: 'expired', label: 'Reserva expirada — estoque devolvido automaticamente' },
      ];
      changed = true;
    }
  }
  if (changed) saveDemoDb(db);
  return changed;
}

// ============================================================================
// API UNIFICADA (SUPABASE EM PRODUÇÃO | LOCALSTORAGE EM MODO DEMO)
// ============================================================================

export async function fetchStoreBundle() {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    releaseExpiredDemo(db);
    return {
      settings: db.settings,
      pools: db.pools,
      products: [...db.products].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    };
  }

  try {
    await supabase.rpc('release_expired_orders');
  } catch {
    // silencioso
  }

  const [settingsRes, poolsRes, productsRes] = await Promise.all([
    supabase.from('store_settings').select('*').eq('id', 1).single(),
    supabase.from('stock_pools').select('*').order('name'),
    supabase.from('products').select('*').order('sort_order', { ascending: true }).order('name', { ascending: true }),
  ]);

  if (settingsRes.error) throw settingsRes.error;
  if (poolsRes.error) throw poolsRes.error;
  if (productsRes.error) throw productsRes.error;

  return {
    settings: settingsRes.data,
    pools: poolsRes.data || [],
    products: productsRes.data || [],
  };
}

export async function fetchTodayOrders() {
  const { dateStr } = getBahiaParts();

  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    releaseExpiredDemo(db);
    return db.orders
      .filter((o) => o.session_date === dateStr)
      .sort((a, b) => b.order_number - a.order_number);
  }

  try {
    await supabase.rpc('release_expired_orders');
  } catch {
    // silencioso
  }

  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('session_date', dateStr)
    .order('order_number', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function fetchOrdersByDateRange(startDateStr, endDateStr) {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    releaseExpiredDemo(db);
    return db.orders
      .filter((o) => o.session_date >= startDateStr && o.session_date <= endDateStr)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .gte('session_date', startDateStr)
    .lte('session_date', endDateStr)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) throw error;
  return data || [];
}

export async function fetchOrderByToken(orderId, clientToken) {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    releaseExpiredDemo(db);
    const found = db.orders.find((o) => o.id === orderId && (!clientToken || o.client_token === clientToken));
    if (!found) throw new Error('Pedido não encontrado.');
    return found;
  }

  try {
    await supabase.rpc('release_expired_orders');
  } catch {
    // silencioso
  }

  const { data, error } = await supabase.rpc('get_order_by_token', {
    p_order_id: orderId,
    p_client_token: clientToken,
  });

  if (error) throw error;
  if (!data || !data.id) throw new Error('Pedido não encontrado.');
  return data;
}

export async function createOrderAtomic({
  idempotencyKey,
  customerName,
  customerWhatsapp = '',
  notes = '',
  origin = 'online',
  paymentMethod = 'pix',
  items = [],
}) {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    releaseExpiredDemo(db);

    if (idempotencyKey) {
      const existing = db.orders.find((o) => o.idempotency_key === idempotencyKey);
      if (existing) return existing;
    }

    if (origin === 'online') {
      if (!db.settings.is_open) throw new Error('O restaurante está fechado no momento.');
      if (db.settings.orders_paused) {
        throw new Error(db.settings.pause_message || 'Pedidos pausados temporariamente.');
      }
    }

    if (!items.length) throw new Error('Adicione pelo menos um item ao pedido.');

    const promo = getPromoStatus(db.settings);
    const poolDemand = {};

    // Validar todos antes de descontar
    for (const item of items) {
      const prod = db.products.find((p) => p.id === item.product_id);
      if (!prod || !prod.is_active) throw new Error('Um produto do carrinho não está mais no cardápio.');
      if (!prod.is_available) throw new Error(`Esgotado: ${prod.name} não está disponível no momento.`);
      if (prod.stock_mode === 'individual' && prod.stock_qty < item.qty) {
        throw new Error(
          prod.stock_qty === 0
            ? `Esgotado: ${prod.name} acabou agora mesmo!`
            : `Restam apenas ${prod.stock_qty} unidade(s) de ${prod.name}.`
        );
      }
      if (prod.stock_mode === 'shared' && prod.stock_pool_id) {
        poolDemand[prod.stock_pool_id] = (poolDemand[prod.stock_pool_id] || 0) + item.qty;
      }
    }

    for (const [poolId, needed] of Object.entries(poolDemand)) {
      const pool = db.pools.find((p) => p.id === poolId);
      if (!pool || pool.stock_qty < needed) {
        throw new Error(
          !pool || pool.stock_qty === 0
            ? `Esgotado: ${pool?.name || 'Beijus'} acabou agora mesmo!`
            : `Restam apenas ${pool.stock_qty} unidade(s) disponíveis de ${pool.name}.`
        );
      }
    }

    // Descontar e montar snapshot
    let subtotal = 0;
    let total = 0;
    const snapshot = [];
    for (const item of items) {
      const prod = db.products.find((p) => p.id === item.product_id);
      if (prod.stock_mode === 'individual') {
        prod.stock_qty -= item.qty;
      }
      const normalPrice = Number(prod.normal_price);
      const unitPrice = promo.active ? Number(prod.promo_price) : normalPrice;
      subtotal += normalPrice * item.qty;
      total += unitPrice * item.qty;
      snapshot.push({
        product_id: prod.id,
        name: prod.name,
        emoji: prod.emoji,
        category: prod.category,
        flavor: item.flavor || '',
        qty: item.qty,
        normal_price: normalPrice,
        unit_price: unitPrice,
        line_total: unitPrice * item.qty,
        prep_station: prod.prep_station,
        stock_mode: prod.stock_mode,
        stock_pool_id: prod.stock_pool_id,
      });
    }
    for (const [poolId, needed] of Object.entries(poolDemand)) {
      const pool = db.pools.find((p) => p.id === poolId);
      if (pool) pool.stock_qty -= needed;
    }

    const { dateStr } = getBahiaParts();
    const nextNum = (db.counters[dateStr] || 0) + 1;
    db.counters[dateStr] = nextNum;

    const nowIso = new Date().toISOString();
    const expiresAt =
      origin === 'online'
        ? new Date(Date.now() + (db.settings.reservation_minutes || 6) * 60000).toISOString()
        : null;

    const order = {
      id: randomId(),
      order_number: nextNum,
      session_date: dateStr,
      client_token: randomId(),
      idempotency_key: idempotencyKey || null,
      customer_name: customerName?.trim() || 'Cliente',
      customer_whatsapp: customerWhatsapp?.trim() || '',
      notes: notes?.trim() || '',
      origin,
      payment_method: origin === 'online' ? 'pix' : paymentMethod,
      status: origin === 'balcao' ? 'preparing' : 'awaiting_pix',
      is_promo_applied: promo.active,
      subtotal,
      discount_total: Math.max(subtotal - total, 0),
      total,
      items: snapshot,
      stock_deducted: true,
      late_payment_flag: false,
      reservation_expires_at: expiresAt,
      pix_reported_at: null,
      confirmed_at: origin === 'balcao' ? nowIso : null,
      ready_at: null,
      delivered_at: null,
      cancelled_at: null,
      printed_count: 0,
      events: [
        {
          at: nowIso,
          type: 'created',
          label:
            origin === 'balcao'
              ? `Venda presencial criada no balcão — pago (${paymentMethod.toUpperCase()})`
              : 'Pedido online criado e estoque reservado',
        },
      ],
      created_at: nowIso,
      updated_at: nowIso,
    };

    db.orders.unshift(order);
    saveDemoDb(db);
    return order;
  }

  const { data, error } = await supabase.rpc('create_order_atomic', {
    p_idempotency_key: idempotencyKey,
    p_customer_name: customerName,
    p_customer_whatsapp: customerWhatsapp,
    p_notes: notes,
    p_origin: origin,
    p_payment_method: paymentMethod,
    p_items: items,
  });

  if (error) throw new Error(error.message || 'Erro ao criar pedido.');
  return data;
}

export async function reportPixPayment(orderId, clientToken) {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const order = db.orders.find((o) => o.id === orderId && o.client_token === clientToken);
    if (!order) throw new Error('Pedido não encontrado.');
    if (['preparing', 'ready', 'delivered', 'pix_reported'].includes(order.status)) return order;
    if (order.status === 'cancelled') throw new Error('Este pedido foi cancelado.');

    const nowIso = new Date().toISOString();
    if (order.status === 'expired') {
      order.late_payment_flag = true;
      order.events.push({
        at: nowIso,
        type: 'pix_reported_late',
        label: 'Cliente informou Pix APÓS expiração — conferir estoque e extrato!',
      });
    } else {
      order.events.push({
        at: nowIso,
        type: 'pix_reported',
        label: 'Cliente clicou em Já Paguei e abriu o WhatsApp',
      });
    }
    order.status = 'pix_reported';
    order.pix_reported_at = nowIso;
    order.updated_at = nowIso;
    saveDemoDb(db);
    return order;
  }

  const { data, error } = await supabase.rpc('report_pix_payment', {
    p_order_id: orderId,
    p_client_token: clientToken,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function confirmOrderPayment(orderId) {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Pedido não encontrado.');
    if (['preparing', 'ready', 'delivered'].includes(order.status)) return order;

    if (!order.stock_deducted) {
      for (const item of order.items || []) {
        if (item.stock_mode === 'individual') {
          const prod = db.products.find((p) => p.id === item.product_id);
          if (prod) prod.stock_qty = Math.max(0, prod.stock_qty - item.qty);
        } else if (item.stock_mode === 'shared' && item.stock_pool_id) {
          const pool = db.pools.find((p) => p.id === item.stock_pool_id);
          if (pool) pool.stock_qty = Math.max(0, pool.stock_qty - item.qty);
        }
      }
      order.stock_deducted = true;
    }

    const nowIso = new Date().toISOString();
    order.status = 'preparing';
    order.confirmed_at = order.confirmed_at || nowIso;
    order.updated_at = nowIso;
    order.events.push({
      at: nowIso,
      type: 'confirmed',
      label: 'Pagamento confirmado pelo caixa — liberado para preparo',
    });
    saveDemoDb(db);
    return order;
  }

  const { data, error } = await supabase.rpc('confirm_order_payment', {
    p_order_id: orderId,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function cancelOrderAtomic(orderId, restock = true, reason = 'Cancelado pelo caixa') {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Pedido não encontrado.');
    if (order.status === 'cancelled') return order;

    let didRestock = false;
    if (restock && order.stock_deducted) {
      for (const item of order.items || []) {
        if (item.stock_mode === 'individual') {
          const prod = db.products.find((p) => p.id === item.product_id);
          if (prod) prod.stock_qty += item.qty;
        } else if (item.stock_mode === 'shared' && item.stock_pool_id) {
          const pool = db.pools.find((p) => p.id === item.stock_pool_id);
          if (pool) pool.stock_qty += item.qty;
        }
      }
      order.stock_deducted = false;
      didRestock = true;
    }

    const nowIso = new Date().toISOString();
    order.status = 'cancelled';
    order.cancelled_at = nowIso;
    order.updated_at = nowIso;
    order.events.push({
      at: nowIso,
      type: 'cancelled',
      label: `${reason}${didRestock ? ' (estoque devolvido)' : ' (sem devolução de estoque)'}`,
    });
    saveDemoDb(db);
    return order;
  }

  const { data, error } = await supabase.rpc('cancel_order_atomic', {
    p_order_id: orderId,
    p_restock: restock,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function updateOrderStatus(orderId, nextStatus, eventLabel) {
  const nowIso = new Date().toISOString();
  const patch = {
    status: nextStatus,
    updated_at: nowIso,
  };
  if (nextStatus === 'ready') patch.ready_at = nowIso;
  if (nextStatus === 'delivered') patch.delivered_at = nowIso;

  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Pedido não encontrado.');
    Object.assign(order, patch);
    order.events.push({ at: nowIso, type: nextStatus, label: eventLabel });
    saveDemoDb(db);
    return order;
  }

  const { data: current, error: fetchErr } = await supabase
    .from('orders')
    .select('events')
    .eq('id', orderId)
    .single();
  if (fetchErr) throw fetchErr;

  const events = [...(current?.events || []), { at: nowIso, type: nextStatus, label: eventLabel }];
  const { data, error } = await supabase
    .from('orders')
    .update({ ...patch, events })
    .eq('id', orderId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

const PAYMENT_NAMES = {
  pix: 'PIX',
  dinheiro: 'DINHEIRO',
  debito: 'DÉBITO',
  credito: 'CRÉDITO',
};

export async function updateOrderPaymentMethod(orderId, newMethod) {
  if (!PAYMENT_NAMES[newMethod]) throw new Error('Forma de pagamento inválida.');
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Pedido não encontrado.');
    if (order.payment_method === newMethod) return order;
    const oldLabel = PAYMENT_NAMES[order.payment_method] || order.payment_method;
    order.payment_method = newMethod;
    order.updated_at = nowIso;
    order.events = [
      ...(order.events || []),
      {
        at: nowIso,
        type: 'payment_changed',
        label: `Pagamento corrigido de ${oldLabel} para ${PAYMENT_NAMES[newMethod]} pelo caixa`,
      },
    ];
    saveDemoDb(db);
    return order;
  }

  const { data: current, error: fetchErr } = await supabase
    .from('orders')
    .select('payment_method, events')
    .eq('id', orderId)
    .single();
  if (fetchErr) throw fetchErr;
  if (current?.payment_method === newMethod) return current;

  const oldLabel = PAYMENT_NAMES[current?.payment_method] || current?.payment_method || '?';
  const events = [
    ...(current?.events || []),
    {
      at: nowIso,
      type: 'payment_changed',
      label: `Pagamento corrigido de ${oldLabel} para ${PAYMENT_NAMES[newMethod]} pelo caixa`,
    },
  ];

  const { data, error } = await supabase
    .from('orders')
    .update({ payment_method: newMethod, events, updated_at: nowIso })
    .eq('id', orderId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function applyOrderAdjustment(orderId, { discount = 0, fee = 0, note = '' }) {
  const disc = Math.max(0, Number(discount) || 0);
  const extraFee = Math.max(0, Number(fee) || 0);
  if (disc === 0 && extraFee === 0) return null;
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return null;
    const nextTotal = Math.max(0, Number(order.total) - disc + extraFee);
    order.discount_total = (Number(order.discount_total) || 0) + disc;
    order.total = nextTotal;
    if (note) order.notes = order.notes ? `${order.notes} | ${note}` : note;
    order.updated_at = nowIso;
    order.events = [
      ...(order.events || []),
      {
        at: nowIso,
        type: 'adjustment',
        label: `Ajuste no PDV: desconto R$ ${disc.toFixed(2)} / taxa R$ ${extraFee.toFixed(2)}`,
      },
    ];
    saveDemoDb(db);
    return order;
  }

  const { data: cur, error: fetchErr } = await supabase
    .from('orders')
    .select('total, discount_total, notes, events')
    .eq('id', orderId)
    .single();
  if (fetchErr || !cur) return null;

  const nextTotal = Math.max(0, Number(cur.total) - disc + extraFee);
  const nextDiscount = (Number(cur.discount_total) || 0) + disc;
  const nextNotes = note ? (cur.notes ? `${cur.notes} | ${note}` : note) : cur.notes;
  const events = [
    ...(cur.events || []),
    {
      at: nowIso,
      type: 'adjustment',
      label: `Ajuste no PDV: desconto R$ ${disc.toFixed(2)} / taxa R$ ${extraFee.toFixed(2)}`,
    },
  ];

  const { data, error } = await supabase
    .from('orders')
    .update({
      total: nextTotal,
      discount_total: nextDiscount,
      notes: nextNotes,
      events,
      updated_at: nowIso,
    })
    .eq('id', orderId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function syncOrderPricing(
  orderId,
  { items, subtotal, discountTotal, total, isPromoApplied, note = '', eventLabel = '' }
) {
  const nowIso = new Date().toISOString();
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeDiscount = Math.max(0, Number(discountTotal) || 0);

  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return null;
    if (Array.isArray(items) && items.length > 0) order.items = items;
    order.subtotal = safeSubtotal;
    order.discount_total = safeDiscount;
    order.total = safeTotal;
    if (typeof isPromoApplied === 'boolean') order.is_promo_applied = isPromoApplied;
    if (note) order.notes = order.notes ? `${order.notes} | ${note}` : note;
    order.updated_at = nowIso;
    if (eventLabel) {
      order.events = [...(order.events || []), { at: nowIso, type: 'pricing_sync', label: eventLabel }];
    }
    saveDemoDb(db);
    return order;
  }

  const { data: cur, error: fetchErr } = await supabase
    .from('orders')
    .select('notes, events')
    .eq('id', orderId)
    .single();
  if (fetchErr || !cur) return null;

  const nextNotes = note ? (cur.notes ? `${cur.notes} | ${note}` : note) : cur.notes;
  const events = eventLabel
    ? [...(cur.events || []), { at: nowIso, type: 'pricing_sync', label: eventLabel }]
    : cur.events || [];

  const patch = {
    subtotal: Number(safeSubtotal.toFixed(2)),
    discount_total: Number(safeDiscount.toFixed(2)),
    total: Number(safeTotal.toFixed(2)),
    notes: nextNotes,
    events,
    updated_at: nowIso,
  };
  if (Array.isArray(items) && items.length > 0) patch.items = items;
  if (typeof isPromoApplied === 'boolean') patch.is_promo_applied = isPromoApplied;

  const { data, error } = await supabase
    .from('orders')
    .update(patch)
    .eq('id', orderId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

// Sessão de Abertura/Fechamento do Caixa do Dia
const CASH_SESSION_PREFIX = 'casinha_de_vo_cash_session_';
const CASH_SEQ_KEY = 'casinha_de_vo_cash_seq_v1';

export function getNextCashRegisterId() {
  try {
    const raw = localStorage.getItem(CASH_SEQ_KEY);
    const cur = raw ? parseInt(raw, 10) : 1000;
    const next = Number.isFinite(cur) && cur >= 1000 ? cur + 1 : 1001;
    localStorage.setItem(CASH_SEQ_KEY, String(next));
    return next;
  } catch {
    return 1001;
  }
}

export function getTodayCashSession() {
  const { dateStr } = getBahiaParts();
  const key = `${CASH_SESSION_PREFIX}${dateStr}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        date: dateStr,
        registerId: parsed.registerId || null,
        isOpen: false,
        openingCash: 0,
        openingNote: '',
        openedAt: null,
        closedAt: null,
        lastClosedAt: null,
        movements: [],
        ...parsed,
        movements: Array.isArray(parsed.movements) ? parsed.movements : [],
      };
    }
  } catch {
    // ignore
  }
  return {
    date: dateStr,
    registerId: null,
    isOpen: false,
    openingCash: 0,
    openingNote: '',
    openedAt: null,
    closedAt: null,
    lastClosedAt: null,
    movements: [],
  };
}

const CLOSED_REGISTERS_KEY = 'casinha_de_vo_closed_registers_v1';

export function getClosedRegistersHistory() {
  try {
    const raw = localStorage.getItem(CLOSED_REGISTERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function archiveClosedRegister(snapshot) {
  if (!snapshot) return getClosedRegistersHistory();
  const list = getClosedRegistersHistory();
  const compactOrders = Array.isArray(snapshot.confirmedOrders)
    ? snapshot.confirmedOrders.map((o) => ({
        id: o.id,
        order_number: o.order_number,
        customer_name: o.customer_name,
        origin: o.origin,
        payment_method: o.payment_method,
        total: Number(o.total) || 0,
        created_at: o.created_at,
      }))
    : [];
  const entry = {
    id: `close-${Date.now()}`,
    registerId: snapshot.registerId || getNextCashRegisterId(),
    closedAt: snapshot.closedAt || new Date().toISOString(),
    ...snapshot,
    confirmedOrders: compactOrders,
  };
  const next = [entry, ...list].slice(0, 90);
  try {
    localStorage.setItem(CLOSED_REGISTERS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function saveTodayCashSession(patch) {
  const current = getTodayCashSession();
  const next = {
    ...current,
    ...patch,
    movements: Array.isArray(patch.movements) ? patch.movements : current.movements || [],
    date: getBahiaParts().dateStr,
  };
  try {
    localStorage.setItem(`${CASH_SESSION_PREFIX}${next.date}`, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function addCashMovement({ type, label, amount, paymentMethod = 'dinheiro', note = '' }) {
  const current = getTodayCashSession();
  const entry = {
    id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: type === 'saida' ? 'saida' : 'entrada', // entrada (Acréscimo) | saida (Sangria/Despesa)
    label: label || (type === 'saida' ? 'Saída - Sangria' : 'Entrada - Acréscimo'),
    amount: Math.max(0, Number(amount) || 0),
    paymentMethod,
    note: note.trim(),
    at: new Date().toISOString(),
  };
  return saveTodayCashSession({
    movements: [...(current.movements || []), entry],
  });
}

export function removeCashMovement(movementId) {
  const current = getTodayCashSession();
  return saveTodayCashSession({
    movements: (current.movements || []).filter((m) => m.id !== movementId),
  });
}

// ============================================================================
// CÓDIGOS PERSONALIZADOS DE PRODUTOS NO PDV (IGUAL CONSUMER: 3, 11, 11z, 22...)
// ============================================================================
const PRODUCT_CODES_KEY = 'casinha_de_vo_product_codes_v1';

// Padrões pré-mapeados conforme a tabela de códigos já usada no balcão
const DEFAULT_CODES_BY_NAME = [
  { match: 'café preto g', code: '3' },
  { match: 'cafe preto g', code: '3' },
  { match: 'café com leite p', code: '4' },
  { match: 'cafe com leite p', code: '4' },
  { match: 'café com leite g', code: '5' },
  { match: 'cafe com leite g', code: '5' },
  { match: 'suco natural (200', code: '6' },
  { match: 'suco natural (300', code: '33' },
  { match: 'suco natural (500', code: '55' },
  { match: 'suco de laranja', code: '19' },
  { match: 'coca-cola zero', code: '11z' },
  { match: 'coca cola zero', code: '11z' },
  { match: 'coca-cola (lata)', code: '11' },
  { match: 'coca cola (lata)', code: '11' },
  { match: 'fanta laranja zero', code: '12z' },
  { match: 'fanta laranja (lata)', code: '12' },
  { match: 'guaraná antarctica', code: '13' },
  { match: 'guarana antarctica', code: '13' },
  { match: 'guaraná antártica', code: '13' },
  { match: 'agua s/ gás', code: '16' },
  { match: 'água s/ gás', code: '16' },
  { match: 'agua c/ gás', code: '17' },
  { match: 'água c/ gás', code: '17' },
  { match: 'café preto p', code: '22' },
  { match: 'cafe preto p', code: '22' },
  { match: 'pastel de carne', code: 'pc' },
  { match: 'pastel de frango', code: 'PF' },
  { match: 'pastel misto', code: 'PM' },
];

export function getProductCodesMap() {
  try {
    const raw = localStorage.getItem(PRODUCT_CODES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function setProductCode(productId, code) {
  if (!productId) return;
  const map = getProductCodesMap();
  const clean = String(code || '').trim();
  if (!clean) {
    delete map[productId];
  } else {
    map[productId] = clean;
  }
  try {
    localStorage.setItem(PRODUCT_CODES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  return map;
}

export function parseProductMeta(product) {
  const rawDesc = String(product?.description || '');
  const balcaoOnly = /\[SO_BALCAO\]/i.test(rawDesc);
  const codeMatch = rawDesc.match(/\[COD:([^\]]+)\]/i);
  const cloudCode = codeMatch ? codeMatch[1].trim() : '';
  const minMatch = rawDesc.match(/\[MIN:(\d+)\]/i);
  const minStock = minMatch ? Math.max(0, parseInt(minMatch[1], 10)) : 3;
  const hasCustomMin = Boolean(minMatch);
  const costMatch = rawDesc.match(/\[CUSTO:([0-9]+(?:\.[0-9]+)?)\]/i);
  const costPrice = costMatch ? Number(costMatch[1]) : 0;
  const unitMatch = rawDesc.match(/\[MED:([A-Za-z]+)\]/i);
  const unit = unitMatch ? unitMatch[1].toLowerCase() : 'un';
  const flashMatch = rawDesc.match(/\[FLASH:([0-9]+(?:\.[0-9]+)?):(\d+)\]/i);
  const flashPrice = flashMatch ? Number(flashMatch[1]) : null;
  const flashExpiresAt = flashMatch ? Number(flashMatch[2]) : null;
  const cleanDescription = rawDesc
    .replace(/\s*\[SO_BALCAO\]\s*/gi, ' ')
    .replace(/\s*\[COD:[^\]]+\]\s*/gi, ' ')
    .replace(/\s*\[MIN:\d+\]\s*/gi, ' ')
    .replace(/\s*\[CUSTO:[0-9.]+\]\s*/gi, ' ')
    .replace(/\s*\[MED:[A-Za-z]+\]\s*/gi, ' ')
    .replace(/\s*\[FLASH:[0-9.]+:\d+\]\s*/gi, ' ')
    .trim();
  return {
    balcaoOnly,
    cloudCode,
    minStock,
    hasCustomMin,
    costPrice,
    unit,
    flashPrice,
    flashExpiresAt,
    cleanDescription,
  };
}

export function encodeProductDescription(
  cleanDesc,
  {
    balcaoOnly = false,
    code = '',
    minStock = null,
    costPrice = null,
    unit = 'un',
    flashPrice = null,
    flashExpiresAt = null,
  } = {}
) {
  const base = String(cleanDesc || '')
    .replace(/\s*\[SO_BALCAO\]\s*/gi, ' ')
    .replace(/\s*\[COD:[^\]]+\]\s*/gi, ' ')
    .replace(/\s*\[MIN:\d+\]\s*/gi, ' ')
    .replace(/\s*\[CUSTO:[0-9.]+\]\s*/gi, ' ')
    .replace(/\s*\[MED:[A-Za-z]+\]\s*/gi, ' ')
    .replace(/\s*\[FLASH:[0-9.]+:\d+\]\s*/gi, ' ')
    .trim();
  const tags = [];
  if (balcaoOnly) tags.push('[SO_BALCAO]');
  if (String(code || '').trim()) tags.push(`[COD:${String(code).trim()}]`);
  if (minStock !== null && minStock !== undefined && minStock !== '' && Number(minStock) !== 3) {
    const num = Math.max(0, parseInt(minStock, 10) || 0);
    tags.push(`[MIN:${num}]`);
  }
  if (costPrice !== null && costPrice !== undefined && Number(costPrice) > 0) {
    tags.push(`[CUSTO:${Number(costPrice).toFixed(2)}]`);
  }
  const cleanUnit = String(unit || 'un').trim().toLowerCase();
  if (cleanUnit && cleanUnit !== 'un') {
    tags.push(`[MED:${cleanUnit}]`);
  }
  if (
    flashPrice !== null &&
    flashPrice !== undefined &&
    Number.isFinite(Number(flashPrice)) &&
    Number(flashPrice) > 0 &&
    flashExpiresAt &&
    Number(flashExpiresAt) > 0
  ) {
    tags.push(`[FLASH:${Number(flashPrice).toFixed(2)}:${Math.floor(Number(flashExpiresAt))}]`);
  }
  return [base, ...tags].filter(Boolean).join(' ').trim();
}

export function getActiveFlashPromo(product, nowMs = Date.now()) {
  if (!product) return null;
  const meta = parseProductMeta(product);
  if (
    meta.flashPrice !== null &&
    meta.flashPrice > 0 &&
    meta.flashExpiresAt &&
    meta.flashExpiresAt > nowMs
  ) {
    return {
      price: meta.flashPrice,
      expiresAt: meta.flashExpiresAt,
      secondsRemaining: Math.max(0, Math.floor((meta.flashExpiresAt - nowMs) / 1000)),
    };
  }
  return null;
}

export function getProductEffectivePrice(
  product,
  { priceMode = 'promo', allowFlash = true, nowMs = Date.now() } = {}
) {
  const normalPrice = Number(product?.normal_price) || 0;
  const promoPrice = Number(product?.promo_price) || normalPrice;
  const flash = allowFlash ? getActiveFlashPromo(product, nowMs) : null;

  if (flash && priceMode !== 'original') {
    const pct = normalPrice > 0 ? Math.max(0, Math.round(((normalPrice - flash.price) / normalPrice) * 100)) : 0;
    return {
      unitPrice: flash.price,
      normalPrice,
      promoPrice,
      flash,
      isFlash: true,
      isDiscounted: flash.price < normalPrice,
      discountPct: pct,
    };
  }

  const useDiscount = priceMode === 'promo';
  const unitPrice = useDiscount ? promoPrice : normalPrice;
  const pct = normalPrice > 0 ? Math.max(0, Math.round(((normalPrice - unitPrice) / normalPrice) * 100)) : 0;

  return {
    unitPrice,
    normalPrice,
    promoPrice,
    flash,
    isFlash: false,
    isDiscounted: unitPrice < normalPrice,
    discountPct: pct,
  };
}

export async function setProductFlashPromo(product, { flashPrice, expiresAtMs }, customCodesMap = null) {
  const meta = parseProductMeta(product);
  const code = getProductCode(product, customCodesMap);
  const nextDesc = encodeProductDescription(meta.cleanDescription, {
    balcaoOnly: meta.balcaoOnly,
    code,
    minStock: meta.hasCustomMin ? meta.minStock : null,
    costPrice: meta.costPrice > 0 ? meta.costPrice : null,
    unit: meta.unit,
    flashPrice,
    flashExpiresAt: expiresAtMs,
  });
  return quickUpdateProduct(product.id, { description: nextDesc });
}

export async function clearProductFlashPromo(product, customCodesMap = null) {
  const meta = parseProductMeta(product);
  const code = getProductCode(product, customCodesMap);
  const nextDesc = encodeProductDescription(meta.cleanDescription, {
    balcaoOnly: meta.balcaoOnly,
    code,
    minStock: meta.hasCustomMin ? meta.minStock : null,
    costPrice: meta.costPrice > 0 ? meta.costPrice : null,
    unit: meta.unit,
    flashPrice: null,
    flashExpiresAt: null,
  });
  return quickUpdateProduct(product.id, { description: nextDesc });
}

// ============================================================================
// FILA E AGENDAMENTO DE OFERTAS RELÂMPAGO DO DIA
// ============================================================================
const FLASH_QUEUE_KEY = 'casinha_de_vo_flash_queue_v1';

export function getFlashPromoQueue() {
  try {
    const raw = localStorage.getItem(FLASH_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFlashPromoQueue(list) {
  const safe = Array.isArray(list) ? list : [];
  try {
    localStorage.setItem(FLASH_QUEUE_KEY, JSON.stringify(safe));
  } catch {
    // ignore
  }
  return safe;
}

export function getProductCode(product, customMap = null) {
  if (!product) return '';
  const meta = parseProductMeta(product);
  if (meta.cloudCode) return meta.cloudCode;
  const map = customMap || getProductCodesMap();
  if (Object.prototype.hasOwnProperty.call(map, product.id)) {
    return map[product.id] || '';
  }
  const lower = String(product.name || '').toLowerCase();
  const found = DEFAULT_CODES_BY_NAME.find((entry) => lower.includes(entry.match));
  return found ? found.code : '';
}

// ============================================================================
// PREFERÊNCIAS LOCAIS DO CAIXA (VOZ EM FILA, WHATSAPP APP/WEB, AVISOS ENVIADOS)
// ============================================================================
const CAIXA_PREFS_KEY = 'casinha_de_vo_caixa_prefs_v1';
const NOTIFIED_PREFIX = 'casinha_de_vo_notified_';

export function getCaixaLocalPrefs() {
  try {
    const raw = localStorage.getItem(CAIXA_PREFS_KEY);
    if (raw) {
      return {
        voiceMode: 'ready_only', // off | ready_only | pix_only | all
        whatsappMode: 'app', // app (WhatsApp Desktop Windows sem abrir abas) | web (aba única)
        autoPrintOnPixConfirm: true, // imprimir automaticamente ao clicar em Confirmar Pix
        ...JSON.parse(raw),
      };
    }
  } catch {
    // ignore
  }
  return {
    voiceMode: 'off',
    whatsappMode: 'app',
    autoPrintOnPixConfirm: true,
  };
}

export function saveCaixaLocalPrefs(patch) {
  const next = { ...getCaixaLocalPrefs(), ...patch };
  try {
    localStorage.setItem(CAIXA_PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getNotifiedOrdersMap() {
  const key = `${NOTIFIED_PREFIX}${getBahiaParts().dateStr}`;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function markOrderNotified(orderId) {
  if (!orderId) return getNotifiedOrdersMap();
  const key = `${NOTIFIED_PREFIX}${getBahiaParts().dateStr}`;
  const map = getNotifiedOrdersMap();
  map[orderId] = new Date().toISOString();
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore
  }
  return { ...map };
}

// ============================================================================
// PEDIDOS EM ESPERA / STANDBY NO PDV (RASCUNHOS SEM BAIXAR ESTOQUE)
// ============================================================================
const HELD_ORDERS_PREFIX = 'casinha_de_vo_held_orders_';

export function getHeldOrders() {
  const key = `${HELD_ORDERS_PREFIX}${getBahiaParts().dateStr}`;
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHeldOrder(draft) {
  const key = `${HELD_ORDERS_PREFIX}${getBahiaParts().dateStr}`;
  const list = getHeldOrders();
  const entry = {
    id: draft.id || `hold-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    customerName: draft.customerName || 'Cliente em Espera',
    notes: draft.notes || '',
    cart: draft.cart || {},
    itemDiscounts: draft.itemDiscounts || {},
    discountReais: draft.discountReais || '',
    discountPercent: draft.discountPercent || '',
    extraFeeReais: draft.extraFeeReais || '',
    itemCount: draft.itemCount || 0,
    totalPreview: draft.totalPreview || 0,
    savedAt: new Date().toISOString(),
  };
  const next = [entry, ...list.filter((h) => h.id !== entry.id)];
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function removeHeldOrder(id) {
  const key = `${HELD_ORDERS_PREFIX}${getBahiaParts().dateStr}`;
  const next = getHeldOrders().filter((h) => h.id !== id);
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearHeldOrders() {
  const key = `${HELD_ORDERS_PREFIX}${getBahiaParts().dateStr}`;
  try {
    localStorage.setItem(key, JSON.stringify([]));
  } catch {
    // ignore
  }
  return [];
}

export async function incrementPrintCount(orderId) {
  const nowIso = new Date().toISOString();
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return null;
    order.printed_count = (order.printed_count || 0) + 1;
    order.events.push({
      at: nowIso,
      type: 'printed',
      label: order.printed_count === 1 ? 'Comanda enviada para impressão' : `Reimpressão #${order.printed_count} enviada`,
    });
    saveDemoDb(db);
    return order;
  }

  const { data: current } = await supabase
    .from('orders')
    .select('printed_count, events')
    .eq('id', orderId)
    .single();

  const nextCount = (current?.printed_count || 0) + 1;
  const events = [
    ...(current?.events || []),
    {
      at: nowIso,
      type: 'printed',
      label: nextCount === 1 ? 'Comanda enviada para impressão' : `Reimpressão #${nextCount} enviada`,
    },
  ];
  const { data } = await supabase
    .from('orders')
    .update({ printed_count: nextCount, events, updated_at: nowIso })
    .eq('id', orderId)
    .select('*')
    .single();
  return data;
}

// ============================================================================
// GESTÃO DE CONFIGURAÇÕES, ESTOQUE E PRODUTOS
// ============================================================================

export async function updateStoreSettings(patch) {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    db.settings = { ...db.settings, ...patch, updated_at: new Date().toISOString() };
    saveDemoDb(db);
    return db.settings;
  }

  const { data, error } = await supabase
    .from('store_settings')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', 1)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function updateStockPool(poolId, patch) {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const pool = db.pools.find((p) => p.id === poolId);
    if (pool) Object.assign(pool, patch, { updated_at: new Date().toISOString() });
    saveDemoDb(db);
    return pool;
  }

  const { data, error } = await supabase
    .from('stock_pools')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', poolId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function createStockPool(name, stockQty) {
  const id =
    'pool_' +
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .slice(0, 24) +
    '_' +
    Math.floor(Math.random() * 999);

  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const pool = { id, name, stock_qty: Number(stockQty) || 0, initial_qty: Number(stockQty) || 0 };
    db.pools.push(pool);
    saveDemoDb(db);
    return pool;
  }

  const { data, error } = await supabase
    .from('stock_pools')
    .insert({ id, name, stock_qty: Number(stockQty) || 0, initial_qty: Number(stockQty) || 0 })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function saveProduct(product) {
  const payload = {
    name: product.name.trim(),
    description: (product.description || '').trim(),
    category: (product.category || 'Outros').trim(),
    emoji: (product.emoji || '🍽️').trim(),
    normal_price: Number(product.normal_price) || 0,
    promo_price: Number(product.promo_price) || 0,
    stock_mode: product.stock_mode || 'individual',
    stock_qty: Math.max(0, Number(product.stock_qty) || 0),
    initial_qty: Math.max(0, Number(product.initial_qty ?? product.stock_qty) || 0),
    stock_pool_id: product.stock_mode === 'shared' ? product.stock_pool_id || null : null,
    is_available: product.is_available !== false,
    is_active: product.is_active !== false,
    prep_station: product.prep_station === 'balcao' ? 'balcao' : 'cozinha',
    flavors: Array.isArray(product.flavors)
      ? product.flavors.map((f) => f.trim()).filter(Boolean)
      : [],
    sort_order: Number(product.sort_order) || 100,
    updated_at: new Date().toISOString(),
  };

  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    if (product.id) {
      const idx = db.products.findIndex((p) => p.id === product.id);
      if (idx >= 0) {
        db.products[idx] = { ...db.products[idx], ...payload };
        saveDemoDb(db);
        return db.products[idx];
      }
    }
    const created = { id: randomId(), ...payload };
    db.products.push(created);
    saveDemoDb(db);
    return created;
  }

  if (product.id) {
    const { data, error } = await supabase
      .from('products')
      .update(payload)
      .eq('id', product.id)
      .select('*')
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('products')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function quickUpdateProduct(productId, patch) {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const prod = db.products.find((p) => p.id === productId);
    if (prod) Object.assign(prod, patch, { updated_at: new Date().toISOString() });
    saveDemoDb(db);
    return prod;
  }

  const { data, error } = await supabase
    .from('products')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', productId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function bulkUpdateProducts(productIds, patch) {
  const ids = Array.isArray(productIds) ? productIds.filter(Boolean) : [];
  if (!ids.length) return [];
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const updated = [];
    for (const prod of db.products) {
      if (ids.includes(prod.id)) {
        Object.assign(prod, patch, { updated_at: nowIso });
        updated.push(prod);
      }
    }
    saveDemoDb(db);
    return updated;
  }

  const { data, error } = await supabase
    .from('products')
    .update({ ...patch, updated_at: nowIso })
    .in('id', ids)
    .select('*');
  if (error) throw error;
  return data || [];
}

// ============================================================================
// SABORES DE SUCO DO DIA (DISPONÍVEL vs VERIFICAR DISPONIBILIDADE) E COPO/JARRA
// ============================================================================
export const DEFAULT_JUICE_FLAVORS = [
  'Manga',
  'Goiaba',
  'Umbu',
  'Caju',
  'Acerola',
  'Maracujá',
];

export function parseProductFlavors(product) {
  const list = Array.isArray(product?.flavors) ? product.flavors : [];
  return list
    .map((raw) => {
      const str = String(raw || '').trim();
      if (!str) return null;
      const unavailable = str.startsWith('~');
      const name = unavailable ? str.slice(1).trim() : str;
      if (!name) return null;
      return { name, available: !unavailable, raw: str };
    })
    .filter(Boolean);
}

export function encodeFlavorList(entries) {
  const seen = new Set();
  const out = [];
  for (const item of entries || []) {
    const name = String(item?.name || '').trim().replace(/^~+/, '');
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item.available === false ? `~${name}` : name);
  }
  return out;
}

export function isNaturalJuiceProduct(product) {
  const n = String(product?.name || '').toLowerCase();
  return n.includes('suco') && n.includes('natural');
}

export function hasContainerChoice(product) {
  const n = String(product?.name || '').toLowerCase();
  return n.includes('suco') && n.includes('500');
}

export function formatJuiceVariant(flavorName = '', container = '') {
  const f = String(flavorName || '').trim();
  const c = String(container || '').trim();
  if (f && c) return `${f} • ${c}`;
  return f || c || '';
}

export async function syncNaturalJuiceFlavors(products, flavorEntries) {
  const juiceIds = (products || [])
    .filter((p) => isNaturalJuiceProduct(p))
    .map((p) => p.id);
  if (!juiceIds.length) return [];
  const encoded = encodeFlavorList(flavorEntries);
  return bulkUpdateProducts(juiceIds, { flavors: encoded });
}

export async function deleteProduct(productId) {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    db.products = db.products.filter((p) => p.id !== productId);
    saveDemoDb(db);
    return;
  }

  const { error } = await supabase.from('products').delete().eq('id', productId);
  if (error) throw error;
}

export async function resetDailyCounter() {
  if (!isSupabaseConfigured) {
    const db = loadDemoDb();
    const { dateStr } = getBahiaParts();
    db.counters[dateStr] = 0;
    saveDemoDb(db);
    return;
  }
  await supabase.rpc('reset_daily_counter');
}

// ============================================================================
// ASSINATURA EM TEMPO REAL (SUPABASE REALTIME + BROADCASTCHANNEL NO DEMO)
// ============================================================================

export function subscribeRealtime(onChange, onStatusChange) {
  if (!isSupabaseConfigured) {
    const ch = getChannel();
    const handler = () => onChange({ source: 'demo' });
    const storageHandler = (e) => {
      if (e.key === STORAGE_KEY) onChange({ source: 'demo' });
    };
    ch?.addEventListener('message', handler);
    window.addEventListener('storage', storageHandler);
    onStatusChange?.('DEMO_LOCAL');
    return () => {
      ch?.removeEventListener('message', handler);
      window.removeEventListener('storage', storageHandler);
    };
  }

  const channel = supabase
    .channel('casinha-de-vo-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, (p) =>
      onChange({ table: 'products', payload: p })
    )
    .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_pools' }, (p) =>
      onChange({ table: 'stock_pools', payload: p })
    )
    .on('postgres_changes', { event: '*', schema: 'public', table: 'store_settings' }, (p) =>
      onChange({ table: 'store_settings', payload: p })
    )
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (p) =>
      onChange({ table: 'orders', payload: p })
    )
    .subscribe((status) => {
      onStatusChange?.(status);
    });

  return () => {
    supabase.removeChannel(channel);
  };
}
