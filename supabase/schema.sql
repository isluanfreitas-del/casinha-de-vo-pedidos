-- ============================================================================
-- CASINHA DE VÓ — CENTRAL DE PEDIDOS EXPRESS (SUPABASE / POSTGRESQL)
-- Cole TODO este arquivo no SQL Editor do Supabase e clique em "Run".
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. CONFIGURAÇÕES DA LOJA (editável pelo painel /caixa)
create table if not exists public.store_settings (
  id integer primary key default 1 check (id = 1),
  store_name text not null default 'Casinha de Vó',
  subtitle text not null default 'Restaurante e Cafeteria',
  address text not null default 'Rua Leolinda Bacelar Lima, 246, Centro, Feira de Santana - BA',
  whatsapp text not null default '5575983577835',
  pix_key text not null default '58335388000161',
  pix_key_display text not null default '58.335.388/0001-61',
  pix_merchant_name text not null default 'RESTAURANTE CASINHA DE VO',
  pix_merchant_city text not null default 'FEIRA SANTANA',
  pix_bank_name text not null default 'Banco Cora',
  is_open boolean not null default true,
  orders_paused boolean not null default false,
  pause_message text not null default 'Pausa rápida para organizar a cozinha! Voltamos em instantes.',
  promo_enabled boolean not null default true,
  promo_cutoff_time text not null default '20:00',
  reservation_minutes integer not null default 6 check (reservation_minutes between 1 and 60),
  printer_width text not null default '80mm' check (printer_width in ('58mm', '80mm')),
  print_prices boolean not null default true,
  print_copies integer not null default 1 check (print_copies between 1 and 2),
  caixa_pin text not null default '7788',
  updated_at timestamptz not null default now()
);

-- 2. ESTOQUES COMPARTILHADOS (ex.: 20 massas de beiju compartilhadas entre sabores)
create table if not exists public.stock_pools (
  id text primary key,
  name text not null,
  stock_qty integer not null default 0 check (stock_qty >= 0),
  initial_qty integer not null default 0 check (initial_qty >= 0),
  updated_at timestamptz not null default now()
);

-- 3. PRODUTOS DO CARDÁPIO (100% editável sem mexer em código)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  category text not null default 'Outros',
  emoji text not null default '🍽️',
  normal_price numeric(10,2) not null check (normal_price >= 0),
  promo_price numeric(10,2) not null check (promo_price >= 0),
  stock_mode text not null default 'individual' check (stock_mode in ('individual', 'shared', 'manual')),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  initial_qty integer not null default 0 check (initial_qty >= 0),
  stock_pool_id text references public.stock_pools(id) on delete set null,
  is_available boolean not null default true,
  is_active boolean not null default true,
  prep_station text not null default 'cozinha' check (prep_station in ('cozinha', 'balcao')),
  flavors text[] not null default '{}',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. CONTADOR DIÁRIO DE PEDIDOS (#001, #002, #003...)
create table if not exists public.daily_counters (
  session_date date primary key,
  last_number integer not null default 0
);

-- 5. PEDIDOS (Online + Balcão na mesma fila e numeração)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number integer not null,
  session_date date not null default ((now() at time zone 'America/Bahia')::date),
  client_token uuid not null default gen_random_uuid(),
  idempotency_key text unique,
  customer_name text not null,
  customer_whatsapp text not null default '',
  notes text not null default '',
  origin text not null default 'online' check (origin in ('online', 'balcao')),
  payment_method text not null default 'pix' check (payment_method in ('pix', 'dinheiro', 'debito', 'credito')),
  status text not null default 'awaiting_pix' check (
    status in ('awaiting_pix', 'pix_reported', 'preparing', 'ready', 'delivered', 'cancelled', 'expired')
  ),
  is_promo_applied boolean not null default false,
  subtotal numeric(10,2) not null default 0,
  discount_total numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  items jsonb not null default '[]'::jsonb,
  stock_deducted boolean not null default true,
  late_payment_flag boolean not null default false,
  reservation_expires_at timestamptz,
  pix_reported_at timestamptz,
  confirmed_at timestamptz,
  ready_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  printed_count integer not null default 0,
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_session_date on public.orders(session_date desc, order_number desc);
create index if not exists idx_orders_status on public.orders(status);
create index if not exists idx_orders_expiration on public.orders(reservation_expires_at) where status = 'awaiting_pix';

-- ============================================================================
-- FUNÇÕES ATÔMICAS (GARANTEM ESTOQUE NUNCA NEGATIVO E ZERO DUPLICIDADE)
-- ============================================================================

-- A) Liberar reservas de Pix vencidas automaticamente
create or replace function public.release_expired_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item jsonb;
  v_count integer := 0;
begin
  for v_order in
    select *
    from public.orders
    where status = 'awaiting_pix'
      and stock_deducted = true
      and reservation_expires_at is not null
      and reservation_expires_at < now()
    for update skip locked
  loop
    for v_item in select * from jsonb_array_elements(v_order.items)
    loop
      if (v_item->>'stock_mode') = 'individual' then
        update public.products
        set stock_qty = stock_qty + (v_item->>'qty')::integer,
            updated_at = now()
        where id = (v_item->>'product_id')::uuid;
      elsif (v_item->>'stock_mode') = 'shared' and nullif(v_item->>'stock_pool_id', '') is not null then
        update public.stock_pools
        set stock_qty = stock_qty + (v_item->>'qty')::integer,
            updated_at = now()
        where id = (v_item->>'stock_pool_id');
      end if;
    end loop;

    update public.orders
    set status = 'expired',
        stock_deducted = false,
        updated_at = now(),
        events = events || jsonb_build_array(
          jsonb_build_object(
            'at', now(),
            'type', 'expired',
            'label', 'Reserva expirada — estoque devolvido automaticamente'
          )
        )
    where id = v_order.id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- B) Criar pedido atomicamente (Online ou Balcão)
create or replace function public.create_order_atomic(
  p_idempotency_key text,
  p_customer_name text,
  p_customer_whatsapp text default '',
  p_notes text default '',
  p_origin text default 'online',
  p_payment_method text default 'pix',
  p_items jsonb default '[]'::jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.orders;
  v_settings public.store_settings;
  v_bahia_now timestamp;
  v_session_date date;
  v_cutoff_time time;
  v_is_promo boolean := false;
  v_item jsonb;
  v_prod public.products;
  v_pool public.stock_pools;
  v_qty integer;
  v_unit_price numeric(10,2);
  v_normal_price numeric(10,2);
  v_subtotal numeric(10,2) := 0;
  v_discount numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_snapshot jsonb := '[]'::jsonb;
  v_order_num integer;
  v_order public.orders;
  v_pool_totals jsonb := '{}'::jsonb;
  v_pool_id text;
  v_pool_needed integer;
  v_initial_status text;
  v_expires_at timestamptz;
  v_events jsonb;
begin
  -- 1. Evitar duplicidade por clique duplo
  if nullif(trim(p_idempotency_key), '') is not null then
    select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
    if found then
      return v_existing;
    end if;
  end if;

  -- 2. Liberar reservas vencidas antes de validar estoque
  perform public.release_expired_orders();

  -- 3. Carregar configurações
  select * into v_settings from public.store_settings where id = 1;
  if not found then
    raise exception 'Configurações da loja não encontradas.';
  end if;

  if p_origin = 'online' then
    if not v_settings.is_open then
      raise exception 'O restaurante está fechado no momento.';
    end if;
    if v_settings.orders_paused then
      raise exception '%', coalesce(nullif(v_settings.pause_message, ''), 'Pedidos pausados temporariamente.');
    end if;
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Adicione pelo menos um item ao pedido.';
  end if;

  -- 4. Horário oficial da Bahia (UTC-3) para preço promocional até as 20h
  v_bahia_now := now() at time zone 'America/Bahia';
  v_session_date := v_bahia_now::date;
  v_cutoff_time := (v_settings.promo_cutoff_time)::time;
  v_is_promo := v_settings.promo_enabled and (v_bahia_now::time < v_cutoff_time);

  -- 5. Validar produtos, travar estoque individual e acumular demanda por pool compartilhado
  for v_item in
    select *
    from jsonb_array_elements(p_items)
    order by (value->>'product_id')
  loop
    v_qty := greatest(coalesce((v_item->>'qty')::integer, 0), 0);
    if v_qty <= 0 then
      continue;
    end if;

    select * into v_prod
    from public.products
    where id = (v_item->>'product_id')::uuid
    for update;

    if not found or not v_prod.is_active then
      raise exception 'Um produto do carrinho não está mais disponível no cardápio.';
    end if;

    if not v_prod.is_available then
      raise exception 'Esgotado: % não está disponível no momento.', v_prod.name;
    end if;

    if v_prod.stock_mode = 'individual' then
      if v_prod.stock_qty < v_qty then
        if v_prod.stock_qty = 0 then
          raise exception 'Esgotado: % acabou agora mesmo!', v_prod.name;
        else
          raise exception 'Restam apenas % unidade(s) de %.', v_prod.stock_qty, v_prod.name;
        end if;
      end if;

      update public.products
      set stock_qty = stock_qty - v_qty,
          updated_at = now()
      where id = v_prod.id;

    elsif v_prod.stock_mode = 'shared' and v_prod.stock_pool_id is not null then
      v_pool_id := v_prod.stock_pool_id;
      v_pool_needed := coalesce((v_pool_totals->>v_pool_id)::integer, 0) + v_qty;
      v_pool_totals := jsonb_set(v_pool_totals, array[v_pool_id], to_jsonb(v_pool_needed), true);
    end if;

    v_normal_price := v_prod.normal_price;
    v_unit_price := case when v_is_promo then v_prod.promo_price else v_prod.normal_price end;

    v_subtotal := v_subtotal + (v_normal_price * v_qty);
    v_total := v_total + (v_unit_price * v_qty);
    v_discount := v_discount + ((v_normal_price - v_unit_price) * v_qty);

    v_snapshot := v_snapshot || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_prod.id,
        'name', v_prod.name,
        'emoji', v_prod.emoji,
        'category', v_prod.category,
        'flavor', coalesce(v_item->>'flavor', ''),
        'qty', v_qty,
        'normal_price', v_normal_price,
        'unit_price', v_unit_price,
        'line_total', v_unit_price * v_qty,
        'prep_station', v_prod.prep_station,
        'stock_mode', v_prod.stock_mode,
        'stock_pool_id', v_prod.stock_pool_id
      )
    );
  end loop;

  if jsonb_array_length(v_snapshot) = 0 then
    raise exception 'Nenhum item válido no pedido.';
  end if;

  -- 6. Validar e descontar estoques compartilhados (ex.: 20 beijus)
  for v_pool_id, v_pool_needed in
    select key, value::integer
    from jsonb_each_text(v_pool_totals)
    order by key
  loop
    select * into v_pool
    from public.stock_pools
    where id = v_pool_id
    for update;

    if not found then
      raise exception 'Estoque compartilhado (%) não encontrado.', v_pool_id;
    end if;

    if v_pool.stock_qty < v_pool_needed then
      if v_pool.stock_qty = 0 then
        raise exception 'Esgotado: % acabou agora mesmo!', v_pool.name;
      else
        raise exception 'Restam apenas % unidade(s) disponíveis de %.', v_pool.stock_qty, v_pool.name;
      end if;
    end if;

    update public.stock_pools
    set stock_qty = stock_qty - v_pool_needed,
        updated_at = now()
    where id = v_pool.id;
  end loop;

  -- 7. Gerar número sequencial do dia (#001, #002...)
  insert into public.daily_counters (session_date, last_number)
  values (v_session_date, 1)
  on conflict (session_date)
  do update set last_number = public.daily_counters.last_number + 1
  returning last_number into v_order_num;

  -- 8. Definir status inicial
  if p_origin = 'balcao' then
    v_initial_status := 'preparing';
    v_expires_at := null;
    v_events := jsonb_build_array(
      jsonb_build_object('at', now(), 'type', 'created', 'label', 'Venda presencial criada no balcão — pago (' || upper(p_payment_method) || ')')
    );
  else
    v_initial_status := 'awaiting_pix';
    v_expires_at := now() + make_interval(mins => v_settings.reservation_minutes);
    v_events := jsonb_build_array(
      jsonb_build_object('at', now(), 'type', 'created', 'label', 'Pedido online criado e estoque reservado')
    );
  end if;

  insert into public.orders (
    order_number,
    session_date,
    idempotency_key,
    customer_name,
    customer_whatsapp,
    notes,
    origin,
    payment_method,
    status,
    is_promo_applied,
    subtotal,
    discount_total,
    total,
    items,
    stock_deducted,
    reservation_expires_at,
    confirmed_at,
    events
  ) values (
    v_order_num,
    v_session_date,
    nullif(trim(p_idempotency_key), ''),
    coalesce(nullif(trim(p_customer_name), ''), 'Cliente'),
    coalesce(trim(p_customer_whatsapp), ''),
    coalesce(trim(p_notes), ''),
    p_origin,
    case when p_origin = 'online' then 'pix' else p_payment_method end,
    v_initial_status,
    v_is_promo,
    v_subtotal,
    greatest(v_discount, 0),
    v_total,
    v_snapshot,
    true,
    v_expires_at,
    case when p_origin = 'balcao' then now() else null end,
    v_events
  )
  returning * into v_order;

  return v_order;
end;
$$;

-- C) Cliente informa que realizou o Pix (antes de abrir o WhatsApp)
create or replace function public.report_pix_payment(
  p_order_id uuid,
  p_client_token uuid
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  select * into v_order
  from public.orders
  where id = p_order_id and client_token = p_client_token
  for update;

  if not found then
    raise exception 'Pedido não encontrado.';
  end if;

  if v_order.status in ('preparing', 'ready', 'delivered', 'pix_reported') then
    return v_order;
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'Este pedido foi cancelado.';
  end if;

  if v_order.status = 'expired' then
    -- Pagamento informado após expiração: vai para conferência com alerta no caixa!
    update public.orders
    set status = 'pix_reported',
        late_payment_flag = true,
        pix_reported_at = now(),
        updated_at = now(),
        events = events || jsonb_build_array(
          jsonb_build_object('at', now(), 'type', 'pix_reported_late', 'label', 'Cliente informou Pix APÓS expiração — conferir estoque e extrato!')
        )
    where id = v_order.id
    returning * into v_order;
    return v_order;
  end if;

  update public.orders
  set status = 'pix_reported',
      pix_reported_at = now(),
      updated_at = now(),
      events = events || jsonb_build_array(
        jsonb_build_object('at', now(), 'type', 'pix_reported', 'label', 'Cliente clicou em Já Paguei e abriu o WhatsApp')
      )
  where id = v_order.id
  returning * into v_order;

  return v_order;
end;
$$;

-- D) Caixa confirma pagamento (idempotente)
create or replace function public.confirm_order_payment(p_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_item jsonb;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido não encontrado.';
  end if;

  if v_order.status in ('preparing', 'ready', 'delivered') then
    return v_order;
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'Não é possível confirmar um pedido cancelado.';
  end if;

  -- Se o pedido havia expirado (estoque devolvido), tenta descontar novamente se houver saldo
  if not v_order.stock_deducted then
    for v_item in select * from jsonb_array_elements(v_order.items)
    loop
      if (v_item->>'stock_mode') = 'individual' then
        update public.products
        set stock_qty = greatest(stock_qty - (v_item->>'qty')::integer, 0),
            updated_at = now()
        where id = (v_item->>'product_id')::uuid;
      elsif (v_item->>'stock_mode') = 'shared' and nullif(v_item->>'stock_pool_id', '') is not null then
        update public.stock_pools
        set stock_qty = greatest(stock_qty - (v_item->>'qty')::integer, 0),
            updated_at = now()
        where id = (v_item->>'stock_pool_id');
      end if;
    end loop;
  end if;

  update public.orders
  set status = 'preparing',
      stock_deducted = true,
      confirmed_at = coalesce(confirmed_at, now()),
      updated_at = now(),
      events = events || jsonb_build_array(
        jsonb_build_object('at', now(), 'type', 'confirmed', 'label', 'Pagamento confirmado pelo caixa — liberado para preparo')
      )
  where id = v_order.id
  returning * into v_order;

  return v_order;
end;
$$;

-- E) Cancelar pedido (com opção de devolver ou não o estoque)
create or replace function public.cancel_order_atomic(
  p_order_id uuid,
  p_restock boolean default true,
  p_reason text default 'Cancelado pelo caixa'
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_item jsonb;
  v_did_restock boolean := false;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido não encontrado.';
  end if;

  if v_order.status = 'cancelled' then
    return v_order;
  end if;

  if p_restock and v_order.stock_deducted then
    for v_item in select * from jsonb_array_elements(v_order.items)
    loop
      if (v_item->>'stock_mode') = 'individual' then
        update public.products
        set stock_qty = stock_qty + (v_item->>'qty')::integer,
            updated_at = now()
        where id = (v_item->>'product_id')::uuid;
      elsif (v_item->>'stock_mode') = 'shared' and nullif(v_item->>'stock_pool_id', '') is not null then
        update public.stock_pools
        set stock_qty = stock_qty + (v_item->>'qty')::integer,
            updated_at = now()
        where id = (v_item->>'stock_pool_id');
      end if;
    end loop;
    v_did_restock := true;
  end if;

  update public.orders
  set status = 'cancelled',
      stock_deducted = case when v_did_restock then false else stock_deducted end,
      cancelled_at = now(),
      updated_at = now(),
      events = events || jsonb_build_array(
        jsonb_build_object(
          'at', now(),
          'type', 'cancelled',
          'label', p_reason || case when v_did_restock then ' (estoque devolvido)' else ' (sem devolução de estoque)' end
        )
      )
  where id = v_order.id
  returning * into v_order;

  return v_order;
end;
$$;

-- F) Buscar pedido individual do cliente via token seguro
create or replace function public.get_order_by_token(
  p_order_id uuid,
  p_client_token uuid
)
returns public.orders
language sql
security definer
set search_path = public
as $$
  select * from public.orders
  where id = p_order_id and client_token = p_client_token
  limit 1;
$$;

-- G) Zerar numeração do dia (se desejar recomeçar os pedidos do #001)
create or replace function public.reset_daily_counter()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.daily_counters (session_date, last_number)
  values ((now() at time zone 'America/Bahia')::date, 0)
  on conflict (session_date) do update set last_number = 0;
$$;

-- ============================================================================
-- PERMISSÕES E REALTIME
-- ============================================================================
alter table public.store_settings enable row level security;
alter table public.stock_pools enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.daily_counters enable row level security;

-- Leitura e operação direta (proteção do painel /caixa feita via PIN ou Auth)
drop policy if exists "public_all_store_settings" on public.store_settings;
create policy "public_all_store_settings" on public.store_settings for all using (true) with check (true);

drop policy if exists "public_all_stock_pools" on public.stock_pools;
create policy "public_all_stock_pools" on public.stock_pools for all using (true) with check (true);

drop policy if exists "public_all_products" on public.products;
create policy "public_all_products" on public.products for all using (true) with check (true);

drop policy if exists "public_all_orders" on public.orders;
create policy "public_all_orders" on public.orders for all using (true) with check (true);

drop policy if exists "public_all_counters" on public.daily_counters;
create policy "public_all_counters" on public.daily_counters for all using (true) with check (true);

-- Ativar Realtime do Supabase
do $$
begin
  alter publication supabase_realtime add table public.store_settings;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.stock_pools;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.products;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null;
end $$;

-- ============================================================================
-- DADOS INICIAIS — CARDÁPIO REAL DO CASINHA DE VÓ
-- ============================================================================
insert into public.store_settings (id) values (1) on conflict (id) do nothing;

insert into public.stock_pools (id, name, stock_qty, initial_qty)
values ('pool_beijus', 'Beijus (massa compartilhada)', 20, 20)
on conflict (id) do nothing;

-- Só insere produtos iniciais se a tabela estiver vazia
do $$
begin
  if not exists (select 1 from public.products limit 1) then
    insert into public.products (name, description, category, emoji, normal_price, promo_price, stock_mode, stock_qty, initial_qty, stock_pool_id, is_available, is_active, prep_station, flavors, sort_order) values
    -- PASTÉIS
    ('Pastel de Frango', 'Frito na hora, bem recheado e crocante', 'Pastéis', '🥟', 8.50, 7.00, 'individual', 10, 10, null, true, true, 'cozinha', '{}', 10),
    ('Pastel de Carne', 'Frito na hora, carne moída temperada', 'Pastéis', '🥟', 11.00, 9.00, 'individual', 10, 10, null, true, true, 'cozinha', '{}', 11),
    ('Pastel Misto', 'Queijo e presunto derretidos, frito na hora', 'Pastéis', '🥟', 8.50, 7.00, 'individual', 10, 10, null, true, true, 'cozinha', '{}', 12),

    -- BEIJUS (estoque compartilhado de 20 unidades)
    ('Beiju com Manteiga', 'Tapioca quentinha feita na chapa com manteiga', 'Beijus', '🥞', 7.50, 6.00, 'shared', 0, 0, 'pool_beijus', true, true, 'cozinha', '{}', 20),
    ('Beiju de Carne', 'Tapioca na chapa com carne bem temperada', 'Beijus', '🥞', 14.50, 12.00, 'shared', 0, 0, 'pool_beijus', true, true, 'cozinha', '{}', 21),
    ('Beiju de Frango', 'Tapioca na chapa com frango desfiado', 'Beijus', '🥞', 12.00, 10.00, 'shared', 0, 0, 'pool_beijus', true, true, 'cozinha', '{}', 22),
    ('Beiju com Queijo', 'Tapioca na chapa com queijo derretido', 'Beijus', '🥞', 10.00, 8.00, 'shared', 0, 0, 'pool_beijus', true, true, 'cozinha', '{}', 23),
    ('Beiju Frango com Queijo', 'Tapioca na chapa com frango desfiado e queijo', 'Beijus', '🥞', 14.50, 12.00, 'shared', 0, 0, 'pool_beijus', true, true, 'cozinha', '{}', 24),

    -- EMPANADA / SALGADOS
    ('Empanada de Frango (Fatia)', 'Fatia generosa servida na embalagem', 'Salgados', '🥧', 9.00, 7.50, 'individual', 20, 20, null, true, true, 'balcao', '{}', 30),

    -- DOCES
    ('Empada Doce', 'Massa que derrete na boca com leite condensado', 'Doces', '🥧', 3.00, 2.00, 'individual', 49, 49, null, true, true, 'balcao', '{}', 40),
    ('Bolo de Chocolate (Fatia)', 'Fatia fofinha já embalada pronta para retirar', 'Doces', '🍰', 11.00, 7.00, 'individual', 8, 8, null, true, true, 'balcao', '{}', 41),

    -- CAFÉS (disponibilidade manual — interruptor no caixa)
    ('Café Preto P (100 ml)', 'Passado na hora, quentinho', 'Cafés', '☕', 2.50, 2.00, 'manual', 0, 0, null, true, true, 'balcao', '{}', 50),
    ('Café com Leite P (100 ml)', 'Cremoso e quentinho', 'Cafés', '☕', 3.00, 2.50, 'manual', 0, 0, null, true, true, 'balcao', '{}', 51),
    ('Café Preto G (200 ml)', 'Copo grande para dar energia na aula', 'Cafés', '☕', 4.25, 3.50, 'manual', 0, 0, null, true, true, 'balcao', '{}', 52),
    ('Café com Leite G (200 ml)', 'Copo grande cremoso', 'Cafés', '☕', 5.00, 4.00, 'manual', 0, 0, null, true, true, 'balcao', '{}', 53),

    -- BEBIDAS
    ('Coca-Cola (Lata)', 'Bem gelada 350 ml', 'Bebidas', '🥤', 7.50, 6.00, 'individual', 24, 24, null, true, true, 'balcao', '{}', 60),
    ('Coca-Cola Zero (Lata)', 'Bem gelada 350 ml', 'Bebidas', '🥤', 7.50, 6.00, 'individual', 12, 12, null, true, true, 'balcao', '{}', 61),
    ('Guaraná Antarctica (Lata)', 'Bem gelado 350 ml', 'Bebidas', '🥤', 6.75, 5.50, 'individual', 18, 18, null, true, true, 'balcao', '{}', 62),
    ('Fanta Laranja (Lata)', 'Bem gelada 350 ml', 'Bebidas', '🥤', 6.75, 5.50, 'individual', 12, 12, null, true, true, 'balcao', '{}', 63),
    ('Suco Natural (300 ml)', 'Escolha o sabor disponível hoje', 'Bebidas', '🧃', 7.00, 6.00, 'manual', 0, 0, null, true, true, 'balcao', array['Acerola', 'Goiaba', 'Maracujá'], 64);
  end if;
end $$;
