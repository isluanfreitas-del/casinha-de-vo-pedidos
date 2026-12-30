import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Minus,
  Pencil,
  Copy,
  Trash2,
  Layers,
  X,
  Check,
  ChefHat,
  Store,
  Search,
  Globe,
  Package,
  Infinity as InfinityIcon,
  AlertTriangle,
  CheckSquare,
  Square,
  Tag,
  PauseCircle,
  Eye,
} from 'lucide-react';
import {
  bulkUpdateProducts,
  createStockPool,
  deleteProduct,
  encodeProductDescription,
  getProductCode,
  getProductCodesMap,
  parseProductFlavors,
  parseProductMeta,
  quickUpdateProduct,
  saveProduct,
  setProductCode,
  updateStockPool,
} from '../lib/store';
import { formatBRL } from '../lib/format';
import JuiceFlavorsPanel from './JuiceFlavorsPanel';

const EMPTY_FORM = {
  id: null,
  custom_code: '',
  balcao_only: false,
  min_stock: 3,
  name: '',
  description: '',
  category: 'Pastéis',
  emoji: '🍽️',
  normal_price: '10.00',
  promo_price: '8.00',
  stock_mode: 'individual',
  stock_qty: 10,
  stock_pool_id: '',
  is_available: true,
  is_active: true,
  prep_station: 'cozinha',
  flavorsText: '',
  sort_order: 100,
};

export default function StockManagerTab({ products, pools, onRefresh }) {
  const [editing, setEditing] = useState(null);
  const [codesMap, setCodesMap] = useState(() => getProductCodesMap());
  const [searchTerm, setSearchTerm] = useState('');
  const [catFilter, setCatFilter] = useState('Todas');
  const [statusFilter, setStatusFilter] = useState('all'); // all | low | controlled | uncontrolled | balcao | paused | noprice
  const [saving, setSaving] = useState(false);

  // Pools
  const [newPoolName, setNewPoolName] = useState('');
  const [newPoolQty, setNewPoolQty] = useState(20);
  const [showNewPool, setShowNewPool] = useState(false);

  // Edição rápida de preço na linha (ideal para itens recém-cadastrados com R$ 0,00)
  const [inlinePriceId, setInlinePriceId] = useState(null);
  const [inlinePromo, setInlinePromo] = useState('');
  const [inlineNormal, setInlineNormal] = useState('');
  const [inlineQty, setInlineQty] = useState('');

  // Alterar em Lote
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkQtyInput, setBulkQtyInput] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    if (!editing) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [editing]);

  async function adjustPool(pool, delta) {
    const next = Math.max(0, (Number(pool.stock_qty) || 0) + delta);
    await updateStockPool(pool.id, { stock_qty: next });
    onRefresh();
  }

  async function setPoolExact(pool, value) {
    const next = Math.max(0, parseInt(value, 10) || 0);
    await updateStockPool(pool.id, { stock_qty: next, initial_qty: next });
    onRefresh();
  }

  async function adjustProductStock(prod, delta) {
    const next = Math.max(0, (Number(prod.stock_qty) || 0) + delta);
    await quickUpdateProduct(prod.id, { stock_qty: next });
    onRefresh();
  }

  async function setProductStockExact(prod, value) {
    const next = Math.max(0, parseInt(value, 10) || 0);
    await quickUpdateProduct(prod.id, { stock_qty: next, initial_qty: next });
    onRefresh();
  }

  async function toggleField(prod, field) {
    await quickUpdateProduct(prod.id, { [field]: !prod[field] });
    onRefresh();
  }

  async function toggleStockControl(prod) {
    if (prod.stock_mode === 'shared') return;
    const nextMode = prod.stock_mode === 'individual' ? 'manual' : 'individual';
    await quickUpdateProduct(prod.id, { stock_mode: nextMode });
    onRefresh();
  }

  async function toggleBalcaoOnly(prod) {
    const meta = parseProductMeta(prod);
    const code = getProductCode(prod, codesMap);
    const nextDesc = encodeProductDescription(meta.cleanDescription, {
      balcaoOnly: !meta.balcaoOnly,
      code,
      minStock: meta.hasCustomMin ? meta.minStock : null,
    });
    await quickUpdateProduct(prod.id, { description: nextDesc });
    onRefresh();
  }

  function openInlinePrice(prod) {
    setInlinePriceId(prod.id);
    setInlinePromo(prod.promo_price > 0 ? String(prod.promo_price) : '');
    setInlineNormal(prod.normal_price > 0 ? String(prod.normal_price) : '');
    setInlineQty(String(prod.stock_qty ?? 0));
  }

  async function saveInlinePrice(prod, alsoActivate = true) {
    const normalVal = Math.max(0, Number(String(inlineNormal).replace(',', '.')) || 0);
    const promoVal =
      inlinePromo.trim() !== ''
        ? Math.max(0, Number(String(inlinePromo).replace(',', '.')) || 0)
        : normalVal;
    const qtyVal = Math.max(0, parseInt(inlineQty, 10) || 0);

    const patch = {
      normal_price: normalVal,
      promo_price: promoVal,
    };
    if (prod.stock_mode === 'individual') {
      patch.stock_qty = qtyVal;
      patch.initial_qty = qtyVal;
    }
    if (alsoActivate && (normalVal > 0 || promoVal > 0)) {
      patch.is_active = true;
      patch.is_available = true;
    }
    await quickUpdateProduct(prod.id, patch);
    setInlinePriceId(null);
    onRefresh();
  }

  function openEditModal(prod) {
    const meta = parseProductMeta(prod);
    setEditing({
      id: prod.id,
      isDuplicate: false,
      custom_code: getProductCode(prod, codesMap),
      balcao_only: meta.balcaoOnly,
      min_stock: meta.minStock,
      name: prod.name,
      description: meta.cleanDescription,
      category: prod.category,
      emoji: prod.emoji || '🍽️',
      normal_price: String(prod.normal_price),
      promo_price: String(prod.promo_price),
      stock_mode: prod.stock_mode,
      stock_qty: prod.stock_qty,
      stock_pool_id: prod.stock_pool_id || pools[0]?.id || '',
      is_available: prod.is_available,
      is_active: prod.is_active,
      prep_station: prod.prep_station || 'cozinha',
      flavorsText: (prod.flavors || []).join(', '),
      sort_order: prod.sort_order ?? 100,
    });
  }

  function openDuplicateModal(prod) {
    const meta = parseProductMeta(prod);
    setEditing({
      id: null,
      isDuplicate: true,
      custom_code: '',
      balcao_only: meta.balcaoOnly,
      min_stock: meta.minStock,
      name: `${prod.name} (Cópia)`,
      description: meta.cleanDescription,
      category: prod.category,
      emoji: prod.emoji || '🍽️',
      normal_price: String(prod.normal_price),
      promo_price: String(prod.promo_price),
      stock_mode: prod.stock_mode,
      stock_qty: prod.stock_qty,
      stock_pool_id: prod.stock_pool_id || pools[0]?.id || '',
      is_available: true,
      is_active: true,
      prep_station: prod.prep_station || 'cozinha',
      flavorsText: (prod.flavors || []).join(', '),
      sort_order: (prod.sort_order ?? 100) + 1,
    });
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    if (!editing?.name?.trim()) return;
    setSaving(true);
    try {
      const encodedDesc = encodeProductDescription(editing.description, {
        balcaoOnly: Boolean(editing.balcao_only),
        code: editing.custom_code,
        minStock: editing.min_stock,
      });
      const saved = await saveProduct({
        ...editing,
        description: encodedDesc,
        normal_price: Number(String(editing.normal_price).replace(',', '.')) || 0,
        promo_price: Number(String(editing.promo_price).replace(',', '.')) || 0,
        stock_qty: Number(editing.stock_qty) || 0,
        flavors: editing.flavorsText
          ? editing.flavorsText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [],
      });
      if (saved?.id) {
        const nextMap = setProductCode(saved.id, editing.custom_code);
        if (nextMap) setCodesMap({ ...nextMap });
      }
      setEditing(null);
      onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(prod) {
    if (!window.confirm(`Remover "${prod.name}" do cardápio permanentemente?`)) return;
    await deleteProduct(prod.id);
    onRefresh();
  }

  async function handleCreatePool(e) {
    e.preventDefault();
    if (!newPoolName.trim()) return;
    await createStockPool(newPoolName.trim(), newPoolQty);
    setNewPoolName('');
    setNewPoolQty(20);
    setShowNewPool(false);
    onRefresh();
  }

  // Contadores de filtros rápidos
  const stats = useMemo(() => {
    let low = 0;
    let controlled = 0;
    let uncontrolled = 0;
    let balcao = 0;
    let paused = 0;
    let noprice = 0;

    for (const p of products) {
      const meta = parseProductMeta(p);
      if (p.stock_mode === 'individual') {
        controlled++;
        if ((Number(p.stock_qty) || 0) <= meta.minStock) low++;
      } else if (p.stock_mode === 'manual') {
        uncontrolled++;
      }
      if (meta.balcaoOnly) balcao++;
      if (!p.is_active) paused++;
      if (Number(p.normal_price) === 0 && Number(p.promo_price) === 0) noprice++;
    }
    return { total: products.length, low, controlled, uncontrolled, balcao, paused, noprice };
  }, [products]);

  const allCategories = useMemo(() => {
    const cats = ['Todas'];
    for (const p of products) {
      if (!cats.includes(p.category)) cats.push(p.category);
    }
    return cats;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'Todas' && p.category !== catFilter) return false;
      const meta = parseProductMeta(p);
      if (statusFilter === 'low') {
        if (p.stock_mode !== 'individual' || (Number(p.stock_qty) || 0) > meta.minStock) return false;
      } else if (statusFilter === 'controlled') {
        if (p.stock_mode !== 'individual') return false;
      } else if (statusFilter === 'uncontrolled') {
        if (p.stock_mode !== 'manual') return false;
      } else if (statusFilter === 'balcao') {
        if (!meta.balcaoOnly) return false;
      } else if (statusFilter === 'paused') {
        if (p.is_active) return false;
      } else if (statusFilter === 'noprice') {
        if (!(Number(p.normal_price) === 0 && Number(p.promo_price) === 0)) return false;
      }

      if (!q) return true;
      const code = getProductCode(p, codesMap).toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        code.includes(q)
      );
    });
  }, [products, catFilter, statusFilter, searchTerm, codesMap]);

  const grouped = useMemo(() => {
    const res = [];
    const catMap = {};
    for (const p of filteredProducts) {
      if (!catMap[p.category]) {
        catMap[p.category] = [];
        res.push({ category: p.category, items: catMap[p.category] });
      }
      catMap[p.category].push(p);
    }
    return res;
  }, [filteredProducts]);

  // Ações em Lote
  function toggleSelect(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleSelectAllVisible() {
    const visibleIds = filteredProducts.map((p) => p.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...visibleIds])));
    }
  }

  async function runBulkPatch(patch, excludeShared = false) {
    if (!selectedIds.length) return;
    setBulkBusy(true);
    try {
      const targetIds = excludeShared
        ? selectedIds.filter((id) => {
            const p = products.find((x) => x.id === id);
            return p && p.stock_mode !== 'shared';
          })
        : selectedIds;
      if (targetIds.length) {
        await bulkUpdateProducts(targetIds, patch);
        onRefresh();
      }
    } finally {
      setBulkBusy(false);
    }
  }

  async function runBulkBalcao(balcaoOnlyVal) {
    if (!selectedIds.length) return;
    setBulkBusy(true);
    try {
      for (const id of selectedIds) {
        const prod = products.find((p) => p.id === id);
        if (!prod) continue;
        const meta = parseProductMeta(prod);
        const code = getProductCode(prod, codesMap);
        const nextDesc = encodeProductDescription(meta.cleanDescription, {
          balcaoOnly: balcaoOnlyVal,
          code,
          minStock: meta.hasCustomMin ? meta.minStock : null,
        });
        await quickUpdateProduct(prod.id, { description: nextDesc });
      }
      onRefresh();
    } finally {
      setBulkBusy(false);
    }
  }

  async function runBulkSetQty() {
    const qty = Math.max(0, parseInt(bulkQtyInput, 10) || 0);
    await runBulkPatch({ stock_mode: 'individual', stock_qty: qty, initial_qty: qty }, true);
    setBulkQtyInput('');
  }

  const allVisibleSelected =
    filteredProducts.length > 0 && filteredProducts.every((p) => selectedIds.includes(p.id));

  return (
    <div className="space-y-6">
      {/* Estoques Compartilhados (Ex: Beijus) */}
      <section className="bg-white rounded-2xl border border-[#EBDCCB] p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#9B2B1B]" />
            <div>
              <h3 className="font-display text-base font-bold text-[#3A2218]">
                Estoques Compartilhados (Mesma Base)
              </h3>
              <p className="text-xs text-[#7A5948]">
                Qualquer sabor vinculado desconta deste saldo único (ex: 20 massas de beiju).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowNewPool((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-[#FBF3E7] hover:bg-[#F3E5D3] text-[#9B2B1B] text-xs font-bold border border-[#E5D3BE] cursor-pointer"
          >
            + Novo estoque compartilhado
          </button>
        </div>

        {showNewPool && (
          <form
            onSubmit={handleCreatePool}
            className="flex flex-wrap items-end gap-2 bg-[#FFFBF5] p-3 rounded-xl border border-[#EBDCCB]"
          >
            <div className="flex-1 min-w-[180px]">
              <label className="block text-[11px] font-bold text-[#5C3D2E] mb-1">Nome do grupo</label>
              <input
                type="text"
                required
                value={newPoolName}
                onChange={(e) => setNewPoolName(e.target.value)}
                placeholder="Ex: Tapiocas / Caldos"
                className="w-full px-3 py-1.5 rounded-lg border border-[#DFCBB4] text-sm bg-white"
              />
            </div>
            <div className="w-28">
              <label className="block text-[11px] font-bold text-[#5C3D2E] mb-1">Qtd inicial</label>
              <input
                type="number"
                min={0}
                value={newPoolQty}
                onChange={(e) => setNewPoolQty(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-[#DFCBB4] text-sm bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#9B2B1B] text-white text-xs font-bold cursor-pointer"
            >
              Criar
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {pools.map((pool) => (
            <div
              key={pool.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FFF8EF] border border-[#F0DCC3]"
            >
              <div>
                <p className="font-bold text-sm text-[#3A2218]">{pool.name}</p>
                <p className="text-xs text-[#7A5948]">ID: {pool.id}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustPool(pool, -1)}
                  className="w-8 h-8 rounded-lg bg-white border border-[#E5D3BE] flex items-center justify-center text-[#9B2B1B] cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min={0}
                  value={pool.stock_qty}
                  onChange={(e) => setPoolExact(pool, e.target.value)}
                  className="w-16 text-center font-extrabold text-base py-1 rounded-lg border border-[#DFCBB4] bg-white"
                />
                <button
                  type="button"
                  onClick={() => adjustPool(pool, 1)}
                  className="w-8 h-8 rounded-lg bg-[#9B2B1B] text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => adjustPool(pool, 5)}
                  className="px-2.5 h-8 rounded-lg bg-[#3A2218] text-white text-xs font-bold cursor-pointer"
                >
                  +5
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Sabores de Suco do Dia (sincroniza 200ml, 300ml e 500ml em 1 clique) */}
      <JuiceFlavorsPanel products={products} onRefresh={onRefresh} />

      {/* Cabeçalho Produtos + Filtros Rápidos + Alterar em Lote */}
      <div className="bg-white rounded-2xl border border-[#EBDCCB] p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#3A2218]">
              Produtos & Controle de Estoque ({filteredProducts.length} de {products.length} itens)
            </h3>
            <p className="text-xs text-[#7A5948]">
              Alterne em 1 clique entre <strong>Estoque Controlado</strong> (desconta por venda) e <strong>Sem Controle</strong> (venda livre), ou use <strong>Alterar em Lote</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setBulkMode((v) => {
                  if (v) setSelectedIds([]);
                  return !v;
                });
              }}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border cursor-pointer transition ${
                bulkMode
                  ? 'bg-[#3A2218] text-[#F4B942] border-[#3A2218]'
                  : 'bg-[#FBF3E7] hover:bg-[#EFE2D2] text-[#3A2218] border-[#DFCBB4]'
              }`}
            >
              <CheckSquare className="w-4 h-4" />
              <span>{bulkMode ? 'Sair do Lote' : 'Alterar em Lote'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setEditing({
                  ...EMPTY_FORM,
                  category: 'Doces',
                  emoji: '🍬',
                  prep_station: 'balcao',
                  balcao_only: true,
                  normal_price: '2.50',
                  promo_price: '2.50',
                  stock_mode: 'individual',
                  stock_qty: 30,
                  stock_pool_id: pools[0]?.id || '',
                })
              }
              className="px-3.5 py-2.5 rounded-xl bg-[#FBF3E7] hover:bg-[#EFE2D2] text-[#3A2218] border border-[#DFCBB4] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <span>🍬 + Item Só Balcão</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setEditing({
                  ...EMPTY_FORM,
                  stock_pool_id: pools[0]?.id || '',
                })
              }
              className="px-4 py-2.5 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Produto</span>
            </button>
          </div>
        </div>

        {/* Filtros de Situação de Estoque */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `Todos (${stats.total})` },
            { id: 'low', label: `⚠️ Zerado/Baixo (${stats.low})`, warn: stats.low > 0 },
            { id: 'noprice', label: `💲 Sem Preço (${stats.noprice})`, highlight: stats.noprice > 0 },
            { id: 'controlled', label: `📦 Controlado (${stats.controlled})` },
            { id: 'uncontrolled', label: `♾️ Sem Controle (${stats.uncontrolled})` },
            { id: 'balcao', label: `🏪 Só Balcão (${stats.balcao})` },
            { id: 'paused', label: `⏸️ Pausados (${stats.paused})` },
          ].map((f) => {
            const active = statusFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition border ${
                  active
                    ? 'bg-[#9B2B1B] text-white border-[#9B2B1B] shadow-xs'
                    : f.highlight
                    ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                    : f.warn
                    ? 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                    : 'bg-[#FFFBF5] text-[#5C3D2E] border-[#E5D3BE] hover:bg-[#FBF3E7]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Barra de pesquisa + Categorias */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#9C8272] absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Pesquisar por código rápido (ex: 11z, pc, tt), nome ou categoria..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-[#DFCBB4] bg-[#FFFBF5] text-xs font-semibold focus:outline-none focus:border-[#9B2B1B]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-2 text-[#9C8272] hover:text-[#3A2218] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {allCategories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                  catFilter === c
                    ? 'bg-[#3A2218] text-white'
                    : 'bg-[#FBF3E7] text-[#5C3D2E] hover:bg-[#EFE2D2]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Barra de Alteração em Lote */}
        {(bulkMode || selectedIds.length > 0) && (
          <div className="p-3 rounded-xl bg-[#2A1710] text-white flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {allVisibleSelected ? (
                  <CheckSquare className="w-4 h-4 text-[#F4B942]" />
                ) : (
                  <Square className="w-4 h-4" />
                )}
                <span>{allVisibleSelected ? 'Desmarcar visíveis' : `Selecionar visíveis (${filteredProducts.length})`}</span>
              </button>
              <span className="text-xs font-extrabold text-[#F4B942]">
                {selectedIds.length} selecionado(s)
              </span>
            </div>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkPatch({ stock_mode: 'individual' }, true)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  📦 Controlar Estoque
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkPatch({ stock_mode: 'manual' }, true)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-600 hover:bg-slate-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  ♾️ Sem Controle
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkPatch({ is_active: true, is_available: true })}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  👁️ Ativar
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkPatch({ is_active: false })}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  ⏸️ Pausar
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkBalcao(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  🏪 Só Balcão
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkBalcao(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  🌐 Online+PDV
                </button>
                <div className="flex items-center gap-1 bg-white/10 rounded-lg px-2 py-1">
                  <input
                    type="number"
                    min={0}
                    value={bulkQtyInput}
                    onChange={(e) => setBulkQtyInput(e.target.value)}
                    placeholder="Qtd"
                    className="w-14 px-1.5 py-0.5 rounded bg-white text-[#2A1710] text-xs font-extrabold text-center"
                  />
                  <button
                    type="button"
                    disabled={bulkBusy || bulkQtyInput === ''}
                    onClick={runBulkSetQty}
                    className="px-2 py-0.5 rounded bg-[#F4B942] text-[#2A1710] text-[11px] font-extrabold cursor-pointer disabled:opacity-40"
                  >
                    Aplicar Qtd
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lista por Categoria */}
      {grouped.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EBDCCB] p-8 text-center text-sm text-[#7A5948]">
          Nenhum produto encontrado com esses filtros.
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(({ category, items }) => (
            <div
              key={category}
              className="bg-white rounded-2xl border border-[#EBDCCB] overflow-hidden shadow-xs"
            >
              <div className="px-4 py-2.5 bg-[#FBF3E7] border-b border-[#EBDCCB] flex items-center justify-between">
                <span className="font-display font-bold text-sm text-[#3A2218]">
                  {category} ({items.length})
                </span>
              </div>
              <div className="divide-y divide-[#F3E9DC]">
                {items.map((prod) => {
                  const meta = parseProductMeta(prod);
                  const code = getProductCode(prod, codesMap);
                  const isZeroPrice = Number(prod.normal_price) === 0 && Number(prod.promo_price) === 0;
                  const isControlled = prod.stock_mode === 'individual';
                  const isZeroStock = isControlled && (Number(prod.stock_qty) || 0) === 0;
                  const isLowStock =
                    isControlled && !isZeroStock && (Number(prod.stock_qty) || 0) <= meta.minStock;
                  const isSelected = selectedIds.includes(prod.id);
                  const isInlineEditing = inlinePriceId === prod.id;

                  return (
                    <div
                      key={prod.id}
                      className={`p-3.5 transition ${
                        isSelected
                          ? 'bg-amber-50/70'
                          : !prod.is_active
                          ? 'bg-stone-50/80'
                          : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-[230px] flex-1">
                          {bulkMode && (
                            <button
                              type="button"
                              onClick={() => toggleSelect(prod.id)}
                              className="p-1 text-[#9B2B1B] cursor-pointer"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-5 h-5" />
                              ) : (
                                <Square className="w-5 h-5 text-[#B49A86]" />
                              )}
                            </button>
                          )}
                          <span className={`text-2xl ${!prod.is_active ? 'opacity-60' : ''}`}>
                            {prod.emoji}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {code && (
                                <span className="font-mono text-[11px] font-extrabold bg-[#3A2218] text-[#F4B942] px-2 py-0.5 rounded-md">
                                  {code}
                                </span>
                              )}
                              <span
                                className={`font-bold text-sm ${
                                  !prod.is_active ? 'text-[#7A5948]' : 'text-[#3A2218]'
                                }`}
                              >
                                {prod.name}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  prod.prep_station === 'cozinha'
                                    ? 'bg-orange-100 text-orange-800'
                                    : 'bg-sky-100 text-sky-800'
                                }`}
                              >
                                {prod.prep_station === 'cozinha' ? (
                                  <>
                                    <ChefHat className="w-3 h-3" /> Cozinha
                                  </>
                                ) : (
                                  <>
                                    <Store className="w-3 h-3" /> Balcão
                                  </>
                                )}
                              </span>
                              {!prod.is_active && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                                  <PauseCircle className="w-3 h-3" /> Pausado
                                </span>
                              )}
                              {isZeroStock && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
                                  <AlertTriangle className="w-3 h-3" /> Zerado
                                </span>
                              )}
                              {isLowStock && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                                  Baixo (mín {meta.minStock})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 flex-wrap mt-0.5">
                              {isZeroPrice ? (
                                <button
                                  type="button"
                                  onClick={() => openInlinePrice(prod)}
                                  className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2 py-0.5 rounded-md cursor-pointer"
                                >
                                  <Tag className="w-3 h-3" /> Definir preço e ativar
                                </button>
                              ) : (
                                <p className="text-xs text-[#7A5948]">
                                  Até 20h:{' '}
                                  <strong className="text-[#9B2B1B]">{formatBRL(prod.promo_price)}</strong> •
                                  Normal: <strong>{formatBRL(prod.normal_price)}</strong>
                                  {prod.flavors?.length > 0 &&
                                    ` • Sabores: ${parseProductFlavors(prod)
                                      .map((f) => (f.available ? f.name : `${f.name} (verificar)`))
                                      .join(', ')}`}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Controles de Estoque + Situação */}
                        <div className="flex items-center gap-2 flex-wrap">
                          {/* Alternar Estoque Controlado ↔ Sem Controle */}
                          {prod.stock_mode === 'shared' ? (
                            <span className="text-[11px] font-bold text-[#7A5948] bg-[#FFF4E4] border border-[#F0DCC3] px-2.5 py-1.5 rounded-lg">
                              Compartilhado ({pools.find((pl) => pl.id === prod.stock_pool_id)?.stock_qty ?? 0} un.)
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleStockControl(prod)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 cursor-pointer border transition ${
                                isControlled
                                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                                  : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
                              }`}
                              title={
                                isControlled
                                  ? 'Estoque controlado ativo (desconta a cada venda). Clique para deixar Sem Controle.'
                                  : 'Sem controle de estoque (venda livre). Clique para ativar Estoque Controlado.'
                              }
                            >
                              {isControlled ? (
                                <>
                                  <Package className="w-3.5 h-3.5" />
                                  <span>Controlado</span>
                                </>
                              ) : (
                                <>
                                  <InfinityIcon className="w-3.5 h-3.5" />
                                  <span>Sem controle</span>
                                </>
                              )}
                            </button>
                          )}

                          {/* Quantidade quando Estoque Controlado */}
                          {isControlled && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => adjustProductStock(prod, -1)}
                                className="w-7 h-7 rounded-lg bg-[#FBF3E7] border border-[#E5D3BE] flex items-center justify-center text-[#9B2B1B] cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={prod.stock_qty}
                                onChange={(e) => setProductStockExact(prod, e.target.value)}
                                className={`w-14 text-center font-extrabold text-sm py-1 rounded-lg border bg-white ${
                                  isZeroStock
                                    ? 'border-red-400 text-red-700'
                                    : isLowStock
                                    ? 'border-amber-400 text-amber-800'
                                    : 'border-[#DFCBB4] text-[#3A2218]'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => adjustProductStock(prod, 1)}
                                className="w-7 h-7 rounded-lg bg-[#9B2B1B] text-white flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustProductStock(prod, 5)}
                                className="px-2 h-7 rounded-lg bg-[#3A2218] text-white text-[11px] font-bold cursor-pointer"
                              >
                                +5
                              </button>
                            </div>
                          )}

                          {/* Disponível / Esgotado */}
                          <button
                            type="button"
                            onClick={() => toggleField(prod, 'is_available')}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                              prod.is_available
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-red-100 text-red-700 hover:bg-red-200'
                            }`}
                          >
                            {prod.is_available ? '🟢 Disponível' : '🔴 Esgotado'}
                          </button>

                          {/* Online+PDV vs Só Balcão */}
                          <button
                            type="button"
                            onClick={() => toggleBalcaoOnly(prod)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition ${
                              meta.balcaoOnly
                                ? 'bg-purple-100 text-purple-900 border border-purple-300'
                                : 'bg-sky-50 text-sky-900 border border-sky-200'
                            }`}
                            title="Alternar entre aparecer no cardápio online ou vender somente no balcão (PDV)"
                          >
                            {meta.balcaoOnly ? (
                              <>
                                <Store className="w-3 h-3" />
                                <span>Só Balcão</span>
                              </>
                            ) : (
                              <>
                                <Globe className="w-3 h-3" />
                                <span>Online+PDV</span>
                              </>
                            )}
                          </button>

                          {/* Ativo / Pausado */}
                          <button
                            type="button"
                            onClick={() => toggleField(prod, 'is_active')}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                              prod.is_active
                                ? 'bg-[#FBF3E7] text-[#5C3D2E] hover:bg-[#EFE2D2]'
                                : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                            }`}
                            title="Ativar ou pausar item"
                          >
                            {prod.is_active ? (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                <span>Ativo</span>
                              </>
                            ) : (
                              <>
                                <PauseCircle className="w-3.5 h-3.5" />
                                <span>Pausado</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openDuplicateModal(prod)}
                            className="p-2 rounded-lg hover:bg-[#FBF3E7] text-[#5C3D2E] cursor-pointer"
                            title="Duplicar produto"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(prod)}
                            className="p-2 rounded-lg hover:bg-[#FBF3E7] text-[#5C3D2E] cursor-pointer"
                            title="Editar produto"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(prod)}
                            className="p-2 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"
                            title="Excluir produto"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Edição rápida inline de Preço + Estoque */}
                      {isInlineEditing && (
                        <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-end gap-2.5">
                          <div>
                            <label className="block text-[10px] font-extrabold text-amber-950 mb-1">
                              Preço Normal (R$)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              autoFocus
                              value={inlineNormal}
                              onChange={(e) => {
                                setInlineNormal(e.target.value);
                                if (!inlinePromo) setInlinePromo(e.target.value);
                              }}
                              placeholder="Ex: 3.00"
                              className="w-24 px-2.5 py-1.5 rounded-lg border border-amber-400 bg-white text-xs font-extrabold"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-extrabold text-amber-950 mb-1">
                              Preço até 20h (R$)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={inlinePromo}
                              onChange={(e) => setInlinePromo(e.target.value)}
                              placeholder="Igual ao normal"
                              className="w-24 px-2.5 py-1.5 rounded-lg border border-amber-400 bg-white text-xs font-extrabold"
                            />
                          </div>
                          {isControlled && (
                            <div>
                              <label className="block text-[10px] font-extrabold text-amber-950 mb-1">
                                Estoque inicial
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={inlineQty}
                                onChange={(e) => setInlineQty(e.target.value)}
                                className="w-20 px-2.5 py-1.5 rounded-lg border border-amber-400 bg-white text-xs font-extrabold"
                              />
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => saveInlinePrice(prod, true)}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Salvar e Ativar
                          </button>
                          <button
                            type="button"
                            onClick={() => setInlinePriceId(null)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Criar / Editar Produto */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 overflow-hidden overscroll-none">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto overscroll-contain shadow-2xl border border-[#EBDCCB]">
            <div className="px-5 py-4 bg-[#FBF3E7] border-b border-[#EBDCCB] flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#3A2218]">
                {editing.id
                  ? 'Editar Produto'
                  : editing.isDuplicate
                  ? 'Duplicar Produto'
                  : 'Cadastrar Novo Produto'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-full hover:bg-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-5 space-y-4">
              <div className="grid grid-cols-6 gap-3">
                <div className="col-span-3">
                  <label className="block text-xs font-bold mb-1">Nome do produto *</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    onFocus={(e) => {
                      if (editing.isDuplicate) e.target.select();
                    }}
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="Ex: Pastel de Carne"
                    className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold mb-1">Código rápido (PDV)</label>
                  <input
                    type="text"
                    value={editing.custom_code || ''}
                    onChange={(e) => setEditing({ ...editing, custom_code: e.target.value })}
                    placeholder="Ex: 3, 11z, pc"
                    className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Emoji</label>
                  <input
                    type="text"
                    value={editing.emoji}
                    onChange={(e) => setEditing({ ...editing, emoji: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm text-center"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Descrição curta</label>
                <input
                  type="text"
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  placeholder="Ex: Frito na hora, bem recheado"
                  className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Categoria</label>
                  <input
                    type="text"
                    list="categories-datalist"
                    value={editing.category}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm"
                  />
                  <datalist id="categories-datalist">
                    <option value="Pastéis" />
                    <option value="Beijus" />
                    <option value="Salgados" />
                    <option value="Lanches" />
                    <option value="Doces" />
                    <option value="Cafés" />
                    <option value="Bebidas" />
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Onde é preparado?</label>
                  <select
                    value={editing.prep_station}
                    onChange={(e) => setEditing({ ...editing, prep_station: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm bg-white"
                  >
                    <option value="cozinha">Cozinha (fritar/preparar)</option>
                    <option value="balcao">Balcão (bebidas/prontos)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Preço até 20h (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editing.promo_price}
                    onChange={(e) => setEditing({ ...editing, promo_price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Preço normal (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editing.normal_price}
                    onChange={(e) => setEditing({ ...editing, normal_price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className={editing.stock_mode === 'manual' ? 'col-span-3' : 'col-span-3 sm:col-span-1'}>
                  <label className="block text-xs font-bold mb-1">Situação de Estoque</label>
                  <select
                    value={editing.stock_mode}
                    onChange={(e) => setEditing({ ...editing, stock_mode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm bg-white"
                  >
                    <option value="individual">Controlado (desconta)</option>
                    <option value="manual">Sem controle (livre)</option>
                    <option value="shared">Compartilhado (Beijus)</option>
                  </select>
                </div>

                {editing.stock_mode === 'individual' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold mb-1">Estoque atual</label>
                      <input
                        type="number"
                        min={0}
                        value={editing.stock_qty}
                        onChange={(e) => setEditing({ ...editing, stock_qty: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1">Estoque mín. (alerta)</label>
                      <input
                        type="number"
                        min={0}
                        value={editing.min_stock ?? 3}
                        onChange={(e) => setEditing({ ...editing, min_stock: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm"
                      />
                    </div>
                  </>
                )}

                {editing.stock_mode === 'shared' && (
                  <div className="col-span-2">
                    <label className="block text-xs font-bold mb-1">Estoque compartilhado</label>
                    <select
                      value={editing.stock_pool_id}
                      onChange={(e) => setEditing({ ...editing, stock_pool_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm bg-white"
                    >
                      {pools.map((pl) => (
                        <option key={pl.id} value={pl.id}>
                          {pl.name} ({pl.stock_qty} un.)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  Sabores opcionais (separados por vírgula)
                </label>
                <input
                  type="text"
                  value={editing.flavorsText}
                  onChange={(e) => setEditing({ ...editing, flavorsText: e.target.value })}
                  placeholder="Deixe vazio ou ex: Acerola, Goiaba, Maracujá"
                  className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-purple-50 border border-purple-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editing.balcao_only)}
                  onChange={(e) => setEditing({ ...editing, balcao_only: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-purple-700"
                />
                <div className="text-xs">
                  <div className="font-extrabold text-purple-950">
                    Vender somente no Balcão / PDV (ocultar do cardápio online)
                  </div>
                  <div className="text-purple-800/80">
                    Ideal para controlar estoque de bala, Trident, Baton, Halls e itens avulsos só no caixa.
                  </div>
                </div>
              </label>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2.5 rounded-xl bg-[#FBF3E7] text-[#5C3D2E] font-bold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? 'Salvando...' : 'Salvar Produto'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
