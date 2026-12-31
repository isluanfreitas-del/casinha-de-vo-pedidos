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
  CircleDollarSign,
  CheckCircle2,
  XCircle,
  Zap,
  Table as TableIcon,
  LayoutGrid,
  ArrowUpDown,
  Download,
  Boxes,
} from 'lucide-react';
import {
  bulkUpdateProducts,
  createStockPool,
  deleteProduct,
  encodeProductDescription,
  getActiveFlashPromo,
  getProductCode,
  getProductCodesMap,
  parseProductFlavors,
  parseProductMeta,
  quickUpdateProduct,
  saveProduct,
  setProductCode,
  updateStockPool,
} from '../lib/store';
import { formatBRL, formatCountdownLong } from '../lib/format';
import JuiceFlavorsPanel from './JuiceFlavorsPanel';
import ProductAvatar from './ProductAvatar';

const EMPTY_FORM = {
  id: null,
  custom_code: '',
  balcao_only: false,
  min_stock: 3,
  cost_price: '0.00',
  unit: 'un',
  name: '',
  description: '',
  category: 'Pastéis',
  emoji: '',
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

export default function StockManagerTab({ products, pools, onRefresh, onOpenFlashPromo }) {
  const [viewLayout, setViewLayout] = useState('table'); // 'table' | 'cards'
  const [selectedRowId, setSelectedRowId] = useState(null);
  const [sortBy, setSortBy] = useState({ field: 'category', dir: 'asc' });

  const [editing, setEditing] = useState(null);
  const [stockModalProd, setStockModalProd] = useState(null);
  const [stockOpMode, setStockOpMode] = useState('compra'); // compra | correcao | saida
  const [stockOpQty, setStockOpQty] = useState('0');
  const [stockOpUnitCost, setStockOpUnitCost] = useState('0.00');
  const [stockOpUpdateCost, setStockOpUpdateCost] = useState(true);
  const [stockOpNote, setStockOpNote] = useState('Compra de novos itens');

  const [codesMap, setCodesMap] = useState(() => getProductCodesMap());
  const [searchTerm, setSearchTerm] = useState('');
  const [catFilter, setCatFilter] = useState('Todas');
  const [statusFilter, setStatusFilter] = useState('all');
  const [saving, setSaving] = useState(false);

  const [newPoolName, setNewPoolName] = useState('');
  const [newPoolQty, setNewPoolQty] = useState(20);
  const [showNewPool, setShowNewPool] = useState(false);

  const [inlinePriceId, setInlinePriceId] = useState(null);
  const [inlinePromo, setInlinePromo] = useState('');
  const [inlineNormal, setInlineNormal] = useState('');
  const [inlineQty, setInlineQty] = useState('');

  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkQtyInput, setBulkQtyInput] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    if (!editing && !stockModalProd) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [editing, stockModalProd]);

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
      costPrice: meta.costPrice > 0 ? meta.costPrice : null,
      unit: meta.unit,
      flashPrice: meta.flashPrice,
      flashExpiresAt: meta.flashExpiresAt,
    });
    await quickUpdateProduct(prod.id, { description: nextDesc });
    onRefresh();
  }

  function openStockMovementModal(prod) {
    if (!prod) return;
    const meta = parseProductMeta(prod);
    setStockModalProd(prod);
    setStockOpMode('compra');
    setStockOpQty('0');
    setStockOpUnitCost(meta.costPrice > 0 ? meta.costPrice.toFixed(2) : '0.00');
    setStockOpUpdateCost(true);
    setStockOpNote('Compra de novos itens');
  }

  const stockPreview = useMemo(() => {
    if (!stockModalProd) return { newQty: 0, newAvgCost: 0 };
    const meta = parseProductMeta(stockModalProd);
    const curQty = Math.max(0, Number(stockModalProd.stock_qty) || 0);
    const curCost = Math.max(0, Number(meta.costPrice) || 0);
    const qtyInput = Math.max(0, parseInt(stockOpQty, 10) || 0);
    const unitCostInput = Math.max(0, Number(String(stockOpUnitCost).replace(',', '.')) || 0);

    let newQty = curQty;
    if (stockOpMode === 'compra') newQty = curQty + qtyInput;
    else if (stockOpMode === 'correcao') newQty = qtyInput;
    else if (stockOpMode === 'saida') newQty = Math.max(0, curQty - qtyInput);

    let newAvgCost = curCost;
    if (stockOpMode === 'compra' && stockOpUpdateCost && qtyInput > 0 && unitCostInput > 0) {
      if (curQty === 0 || curCost === 0) {
        newAvgCost = unitCostInput;
      } else {
        newAvgCost = (curQty * curCost + qtyInput * unitCostInput) / (curQty + qtyInput);
      }
    } else if (stockOpMode === 'correcao' && stockOpUpdateCost && unitCostInput > 0) {
      newAvgCost = unitCostInput;
    }

    return { newQty, newAvgCost };
  }, [stockModalProd, stockOpMode, stockOpQty, stockOpUnitCost, stockOpUpdateCost]);

  async function handleSaveStockMovement(e) {
    e.preventDefault();
    if (!stockModalProd || saving) return;
    setSaving(true);
    try {
      const meta = parseProductMeta(stockModalProd);
      const code = getProductCode(stockModalProd, codesMap);
      const patch = {
        stock_mode: stockModalProd.stock_mode === 'shared' ? 'shared' : 'individual',
        stock_qty: stockPreview.newQty,
        initial_qty: stockPreview.newQty,
      };
      if (stockOpUpdateCost && stockPreview.newAvgCost > 0) {
        patch.description = encodeProductDescription(meta.cleanDescription, {
          balcaoOnly: meta.balcaoOnly,
          code,
          minStock: meta.hasCustomMin ? meta.minStock : null,
          costPrice: stockPreview.newAvgCost,
          unit: meta.unit,
          flashPrice: meta.flashPrice,
          flashExpiresAt: meta.flashExpiresAt,
        });
      }
      await quickUpdateProduct(stockModalProd.id, patch);
      setStockModalProd(null);
      onRefresh();
    } finally {
      setSaving(false);
    }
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
      cost_price: meta.costPrice > 0 ? meta.costPrice.toFixed(2) : '0.00',
      unit: meta.unit || 'un',
      name: prod.name,
      description: meta.cleanDescription,
      category: prod.category,
      emoji: prod.emoji || '',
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
      cost_price: meta.costPrice > 0 ? meta.costPrice.toFixed(2) : '0.00',
      unit: meta.unit || 'un',
      name: `${prod.name} (Cópia)`,
      description: meta.cleanDescription,
      category: prod.category,
      emoji: prod.emoji || '',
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
      const existingProd = editing.id ? products.find((p) => p.id === editing.id) : null;
      const existingMeta = existingProd ? parseProductMeta(existingProd) : null;
      const costVal = Math.max(0, Number(String(editing.cost_price).replace(',', '.')) || 0);
      const encodedDesc = encodeProductDescription(editing.description, {
        balcaoOnly: Boolean(editing.balcao_only),
        code: editing.custom_code,
        minStock: editing.min_stock,
        costPrice: costVal > 0 ? costVal : null,
        unit: editing.unit || 'un',
        flashPrice: existingMeta?.flashPrice ?? null,
        flashExpiresAt: existingMeta?.flashExpiresAt ?? null,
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
    if (selectedRowId === prod.id) setSelectedRowId(null);
    setEditing(null);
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

  function exportProductsCsv() {
    const header = [
      'Cod Busca',
      'Categoria',
      'Nome',
      'Preco Custo',
      'Preco Original',
      'Preco c/ Desconto',
      'Medida',
      'Estoque',
      'Estoque Min',
      'Sit Estoque',
      'Canal',
      'Status Venda',
    ];
    const rows = sortedProducts.map((p) => {
      const m = parseProductMeta(p);
      const code = getProductCode(p, codesMap) || '0';
      const qty =
        p.stock_mode === 'shared'
          ? pools.find((pl) => pl.id === p.stock_pool_id)?.stock_qty ?? 0
          : p.stock_qty;
      const sit =
        p.stock_mode === 'individual'
          ? 'Controlado'
          : p.stock_mode === 'shared'
          ? 'Compartilhado'
          : 'Sem controle';
      return [
        `"${code}"`,
        `"${p.category}"`,
        `"${(p.name || '').replace(/"/g, '""')}"`,
        Number(m.costPrice || 0).toFixed(2).replace('.', ','),
        Number(p.normal_price || 0).toFixed(2).replace('.', ','),
        Number(p.promo_price || 0).toFixed(2).replace('.', ','),
        m.unit || 'un',
        qty,
        m.minStock,
        sit,
        m.balcaoOnly ? 'So Balcao' : 'Online+PDV',
        p.is_active ? 'Ativo' : 'Pausado',
      ];
    });
    const csv = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `produtos-estoque-casinha-de-vo.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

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

  const sortedProducts = useMemo(() => {
    const list = [...filteredProducts];
    const dir = sortBy.dir === 'desc' ? -1 : 1;
    list.sort((a, b) => {
      const mA = parseProductMeta(a);
      const mB = parseProductMeta(b);
      if (sortBy.field === 'code') {
        return getProductCode(a, codesMap).localeCompare(getProductCode(b, codesMap)) * dir;
      }
      if (sortBy.field === 'name') return a.name.localeCompare(b.name) * dir;
      if (sortBy.field === 'cost') return (mA.costPrice - mB.costPrice) * dir;
      if (sortBy.field === 'normal') return (Number(a.normal_price) - Number(b.normal_price)) * dir;
      if (sortBy.field === 'promo') return (Number(a.promo_price) - Number(b.promo_price)) * dir;
      if (sortBy.field === 'stock') return ((Number(a.stock_qty) || 0) - (Number(b.stock_qty) || 0)) * dir;
      if (sortBy.field === 'status') return ((a.is_active ? 1 : 0) - (b.is_active ? 1 : 0)) * dir;
      const catCmp = a.category.localeCompare(b.category);
      if (catCmp !== 0) return catCmp * dir;
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [filteredProducts, sortBy, codesMap]);

  const tableFooter = useMemo(() => {
    const count = sortedProducts.length;
    if (!count) return { count: 0, avgCost: 0, avgNormal: 0, totalQty: 0 };
    let sumCost = 0;
    let sumNormal = 0;
    let totalQty = 0;
    for (const p of sortedProducts) {
      sumCost += parseProductMeta(p).costPrice || 0;
      sumNormal += Number(p.normal_price) || 0;
      if (p.stock_mode === 'individual') totalQty += Number(p.stock_qty) || 0;
    }
    return {
      count,
      avgCost: sumCost / count,
      avgNormal: sumNormal / count,
      totalQty,
    };
  }, [sortedProducts]);

  const grouped = useMemo(() => {
    const res = [];
    const catMap = {};
    for (const p of sortedProducts) {
      if (!catMap[p.category]) {
        catMap[p.category] = [];
        res.push({ category: p.category, items: catMap[p.category] });
      }
      catMap[p.category].push(p);
    }
    return res;
  }, [sortedProducts]);

  function toggleSort(field) {
    setSortBy((prev) =>
      prev.field === field
        ? { field, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { field, dir: 'asc' }
    );
  }

  function toggleSelect(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleSelectAllVisible() {
    const visibleIds = sortedProducts.map((p) => p.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...visibleIds])));
    }
  }

  async function runBulkPatch(patch, excludeShared = false) {
    if (!selectedIds.length) return;
    if (patch.is_active === false) {
      if (
        !window.confirm(
          `Deseja realmente PAUSAR ${selectedIds.length} produto(s) selecionado(s)? Eles ficarão ocultos no cardápio.`
        )
      ) {
        return;
      }
    }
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
    if (
      !window.confirm(
        `Deseja alterar o canal de ${selectedIds.length} produto(s) selecionado(s) para "${
          balcaoOnlyVal ? 'Só Balcão (oculto online)' : 'Online + PDV'
        }"?`
      )
    ) {
      return;
    }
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
          costPrice: meta.costPrice > 0 ? meta.costPrice : null,
          unit: meta.unit,
          flashPrice: meta.flashPrice,
          flashExpiresAt: meta.flashExpiresAt,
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
    if (
      !window.confirm(
        `Deseja definir o estoque de ${selectedIds.length} produto(s) selecionado(s) para ${qty} unidade(s)?`
      )
    ) {
      return;
    }
    await runBulkPatch({ stock_mode: 'individual', stock_qty: qty, initial_qty: qty }, true);
    setBulkQtyInput('');
  }

  const selectedRowProd = products.find((p) => p.id === selectedRowId) || null;
  const allVisibleSelected =
    sortedProducts.length > 0 && sortedProducts.every((p) => selectedIds.includes(p.id));

  const filterChips = [
    { id: 'all', label: `Todos (${stats.total})`, Icon: null },
    { id: 'low', label: `Zerado/Baixo (${stats.low})`, Icon: AlertTriangle, warn: stats.low > 0 },
    { id: 'noprice', label: `Sem Preço (${stats.noprice})`, Icon: CircleDollarSign, highlight: stats.noprice > 0 },
    { id: 'controlled', label: `Controlado (${stats.controlled})`, Icon: Package },
    { id: 'uncontrolled', label: `Sem Controle (${stats.uncontrolled})`, Icon: InfinityIcon },
    { id: 'balcao', label: `Só Balcão (${stats.balcao})`, Icon: Store },
    { id: 'paused', label: `Pausados (${stats.paused})`, Icon: PauseCircle },
  ];

  return (
    <div className="space-y-5">
      {/* Estoques Compartilhados */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-900/5 border border-slate-200/80 flex items-center justify-center text-slate-700 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-slate-900">
                Estoques Compartilhados (Mesma Base)
              </h3>
              <p className="text-xs text-slate-500">
                Qualquer sabor vinculado desconta deste saldo único (ex: massas de beiju).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowNewPool((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 cursor-pointer transition"
          >
            + Novo estoque compartilhado
          </button>
        </div>

        {showNewPool && (
          <form
            onSubmit={handleCreatePool}
            className="flex flex-wrap items-end gap-2 bg-slate-50/90 p-3 rounded-xl border border-slate-200/80"
          >
            <div className="flex-1 min-w-[180px]">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nome do grupo</label>
              <input
                type="text"
                required
                value={newPoolName}
                onChange={(e) => setNewPoolName(e.target.value)}
                placeholder="Ex: Tapiocas / Caldos"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-sm bg-white"
              />
            </div>
            <div className="w-28">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Qtd inicial</label>
              <input
                type="number"
                min={0}
                value={newPoolQty}
                onChange={(e) => setNewPoolQty(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-sm bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Criar
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {pools.map((pool) => (
            <div
              key={pool.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80"
            >
              <div className="flex items-center gap-3">
                <ProductAvatar product={{ name: pool.name, category: 'Beijus' }} size="sm" />
                <div>
                  <p className="font-semibold text-sm text-slate-900">{pool.name}</p>
                  <p className="text-[11px] font-mono text-slate-400">{pool.id}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustPool(pool, -1)}
                  className="w-8 h-8 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min={0}
                  value={pool.stock_qty}
                  onChange={(e) => setPoolExact(pool, e.target.value)}
                  className="w-16 text-center font-bold text-sm py-1.5 rounded-lg border border-slate-200 bg-white text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => adjustPool(pool, 1)}
                  className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => adjustPool(pool, 5)}
                  className="px-2.5 h-8 rounded-lg bg-slate-200/80 hover:bg-slate-300/80 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  +5
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Sabores de Suco do Dia */}
      <JuiceFlavorsPanel products={products} onRefresh={onRefresh} />

      {/* Barra de Ferramentas Profissional do Estoque */}
      <div className="glass-card rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-base text-slate-900">
              Produtos & Controle de Estoque{' '}
              <span className="text-slate-400 font-medium text-sm tabular-nums">
                ({sortedProducts.length} de {products.length})
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              Clique na linha para selecionar, <strong>duplo clique para editar</strong> ou use{' '}
              <strong>Lançar Estoque</strong> para compras, correções e saídas com custo médio.
            </p>
          </div>

          {/* Botões de Ação Estilo Barra de Gestão */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Alternador Tabela / Cartões */}
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setViewLayout('table')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition ${
                  viewLayout === 'table'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>Tabela</span>
              </button>
              <button
                type="button"
                onClick={() => setViewLayout('cards')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition ${
                  viewLayout === 'cards'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cartões</span>
              </button>
            </div>

            <button
              type="button"
              onClick={exportProductsCsv}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              title="Exportar produtos e estoque para Excel (CSV)"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Excel</span>
            </button>

            <button
              type="button"
              disabled={!selectedRowProd || selectedRowProd.stock_mode === 'shared'}
              onClick={() => openStockMovementModal(selectedRowProd)}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-800 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              title="Lançar compra, correção ou saída no estoque do item selecionado"
            >
              <Boxes className="w-3.5 h-3.5 text-emerald-700" />
              <span>Estoque</span>
            </button>

            <button
              type="button"
              disabled={!selectedRowProd}
              onClick={() => selectedRowProd && openEditModal(selectedRowProd)}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-800 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Editar</span>
            </button>

            {onOpenFlashPromo && (
              <button
                type="button"
                onClick={onOpenFlashPromo}
                className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-amber-600" />
                <span>Relâmpago</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setBulkMode((v) => {
                  if (v) setSelectedIds([]);
                  return !v;
                });
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer transition ${
                bulkMode
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>{bulkMode ? 'Sair Lote' : 'Em Lote'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setEditing({
                  ...EMPTY_FORM,
                  stock_pool_id: pools[0]?.id || '',
                })
              }
              className="px-4 py-2 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              <span>Novo</span>
            </button>
          </div>
        </div>

        {/* Filtros de Situação */}
        <div className="flex flex-wrap items-center gap-1.5">
          {filterChips.map(({ id, label, Icon, warn, highlight }) => {
            const active = statusFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition border tabular-nums ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : highlight
                    ? 'bg-amber-50/90 text-amber-800 border-amber-200 hover:bg-amber-100/80'
                    : warn
                    ? 'bg-red-50/90 text-red-700 border-red-200 hover:bg-red-100/80'
                    : 'bg-white/80 text-slate-600 border-slate-200/90 hover:bg-slate-50'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5" />}
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Busca + Categorias */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Pesquisar por código rápido (ex: bb, 11z, pc), nome ou categoria..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-white/90 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {allCategories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                  catFilter === c
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Barra de Alteração em Lote */}
        {(bulkMode || selectedIds.length > 0) && (
          <div className="p-3 rounded-xl glass-dark-card text-white flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {allVisibleSelected ? (
                  <CheckSquare className="w-4 h-4 text-amber-400" />
                ) : (
                  <Square className="w-4 h-4" />
                )}
                <span>
                  {allVisibleSelected
                    ? 'Desmarcar visíveis'
                    : `Selecionar visíveis (${sortedProducts.length})`}
                </span>
              </button>
              <span className="text-xs font-bold text-amber-300 tabular-nums">
                {selectedIds.length} selecionado(s)
              </span>
            </div>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkPatch({ stock_mode: 'individual' }, true)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>Controlar</span>
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkPatch({ stock_mode: 'manual' }, true)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-600 hover:bg-slate-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <InfinityIcon className="w-3.5 h-3.5" />
                  <span>Sem Controle</span>
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkPatch({ is_active: true, is_available: true })}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Ativar</span>
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkPatch({ is_active: false })}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <PauseCircle className="w-3.5 h-3.5" />
                  <span>Pausar</span>
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkBalcao(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>Só Balcão</span>
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkBalcao(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Online+PDV</span>
                </button>
                <div className="flex items-center gap-1 bg-white/10 rounded-lg px-2 py-1">
                  <input
                    type="number"
                    min={0}
                    value={bulkQtyInput}
                    onChange={(e) => setBulkQtyInput(e.target.value)}
                    placeholder="Qtd"
                    className="w-14 px-1.5 py-0.5 rounded bg-white text-slate-900 text-xs font-bold text-center"
                  />
                  <button
                    type="button"
                    disabled={bulkBusy || bulkQtyInput === ''}
                    onClick={runBulkSetQty}
                    className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[11px] font-bold cursor-pointer disabled:opacity-40"
                  >
                    Aplicar Qtd
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* VISÃO 1: TABELA / PLANILHA PROFISSIONAL (PADRÃO)                  */}
      {/* ================================================================= */}
      {sortedProducts.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-500">
          Nenhum produto encontrado com esses filtros.
        </div>
      ) : viewLayout === 'table' ? (
        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/95 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide select-none">
                  {bulkMode && (
                    <th className="py-2.5 px-3 w-9 text-center">
                      <button type="button" onClick={toggleSelectAllVisible} className="cursor-pointer">
                        {allVisibleSelected ? (
                          <CheckSquare className="w-4 h-4 text-slate-900" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </th>
                  )}
                  <th
                    onClick={() => toggleSort('code')}
                    className="py-2.5 px-3 cursor-pointer hover:text-slate-900 whitespace-nowrap"
                  >
                    <span className="inline-flex items-center gap-1">
                      Cód. Busca <ArrowUpDown className="w-3 h-3 opacity-50" />
                    </span>
                  </th>
                  <th
                    onClick={() => toggleSort('category')}
                    className="py-2.5 px-3 cursor-pointer hover:text-slate-900 whitespace-nowrap"
                  >
                    <span className="inline-flex items-center gap-1">
                      Categoria <ArrowUpDown className="w-3 h-3 opacity-50" />
                    </span>
                  </th>
                  <th
                    onClick={() => toggleSort('name')}
                    className="py-2.5 px-3 cursor-pointer hover:text-slate-900 min-w-[200px]"
                  >
                    <span className="inline-flex items-center gap-1">
                      Nome <ArrowUpDown className="w-3 h-3 opacity-50" />
                    </span>
                  </th>
                  <th
                    onClick={() => toggleSort('cost')}
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-slate-900 whitespace-nowrap"
                  >
                    Custo
                  </th>
                  <th
                    onClick={() => toggleSort('normal')}
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-slate-900 whitespace-nowrap"
                  >
                    Original
                  </th>
                  <th
                    onClick={() => toggleSort('promo')}
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-slate-900 whitespace-nowrap"
                  >
                    c/ Desc.
                  </th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Med.</th>
                  <th
                    onClick={() => toggleSort('stock')}
                    className="py-2.5 px-3 text-right cursor-pointer hover:text-slate-900 whitespace-nowrap"
                  >
                    Estoque
                  </th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Mín</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Sit. Estoque</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Canal</th>
                  <th
                    onClick={() => toggleSort('status')}
                    className="py-2.5 px-3 cursor-pointer hover:text-slate-900 whitespace-nowrap"
                  >
                    Status Venda
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedProducts.map((prod) => {
                  const meta = parseProductMeta(prod);
                  const code = getProductCode(prod, codesMap);
                  const flash = getActiveFlashPromo(prod);
                  const isRowSelected = selectedRowId === prod.id;
                  const isBulkSelected = selectedIds.includes(prod.id);
                  const isControlled = prod.stock_mode === 'individual';
                  const displayQty =
                    prod.stock_mode === 'shared'
                      ? pools.find((pl) => pl.id === prod.stock_pool_id)?.stock_qty ?? 0
                      : prod.stock_qty;
                  const isZeroStock = isControlled && (Number(prod.stock_qty) || 0) === 0;
                  const isLowStock =
                    isControlled && !isZeroStock && (Number(prod.stock_qty) || 0) <= meta.minStock;
                  const isZeroPrice = Number(prod.normal_price) === 0 && Number(prod.promo_price) === 0;

                  return (
                    <tr
                      key={prod.id}
                      onClick={() => setSelectedRowId(prod.id)}
                      onDoubleClick={() => openEditModal(prod)}
                      className={`transition cursor-pointer ${
                        isRowSelected
                          ? 'bg-sky-50/90'
                          : isBulkSelected
                          ? 'bg-amber-50/60'
                          : !prod.is_active
                          ? 'bg-slate-50/70 text-slate-400'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      {bulkMode && (
                        <td
                          className="py-2 px-3 text-center"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelect(prod.id);
                          }}
                        >
                          {isBulkSelected ? (
                            <CheckSquare className="w-4 h-4 text-slate-900 mx-auto" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300 mx-auto" />
                          )}
                        </td>
                      )}
                      <td className="py-2 px-3 font-mono font-bold whitespace-nowrap">
                        {code ? (
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 text-[11px]">
                            {code}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-semibold text-slate-500 uppercase text-[11px] whitespace-nowrap">
                        {prod.category}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2.5">
                          <ProductAvatar
                            product={prod}
                            size="xs"
                            className={!prod.is_active ? 'opacity-45 grayscale' : ''}
                          />
                          <div className="min-w-0">
                            <span
                              className={`font-semibold ${
                                !prod.is_active ? 'text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {prod.name}
                            </span>
                            {flash && (
                              <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.2 rounded">
                                <Zap className="w-2.5 h-2.5 text-amber-600" />
                                {formatBRL(flash.price)}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700/80 whitespace-nowrap">
                        {meta.costPrice > 0 ? formatBRL(meta.costPrice) : '0,00'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {isZeroPrice ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(prod);
                            }}
                            className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded cursor-pointer"
                          >
                            Definir
                          </button>
                        ) : (
                          formatBRL(prod.normal_price)
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                        {formatBRL(prod.promo_price)}
                      </td>
                      <td className="py-2 px-2 text-center text-slate-500 uppercase text-[10px] font-bold">
                        {meta.unit || 'un'}
                      </td>
                      <td
                        className="py-2 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (prod.stock_mode !== 'shared') openStockMovementModal(prod);
                        }}
                        title="Clique para lançar compra, correção ou saída no estoque"
                      >
                        <span
                          className={`px-2 py-0.5 rounded-md ${
                            isZeroStock
                              ? 'bg-red-100 text-red-700'
                              : isLowStock
                              ? 'bg-amber-100 text-amber-800'
                              : 'text-slate-900 hover:bg-slate-200/70'
                          }`}
                        >
                          {prod.stock_mode === 'manual' ? '∞' : displayQty}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-slate-400 tabular-nums">
                        {isControlled ? meta.minStock : '—'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {prod.stock_mode === 'shared' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                            <span className="w-2 h-2 rounded-full bg-indigo-500" />
                            Compartilhado
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleStockControl(prod);
                            }}
                            className="inline-flex items-center gap-1.5 text-[11px] font-semibold hover:underline cursor-pointer"
                            title="Clique para alternar entre Controlado e Sem controle"
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                isControlled ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            />
                            <span className={isControlled ? 'text-emerald-800' : 'text-slate-500'}>
                              {isControlled ? 'Controlado' : 'Sem controle'}
                            </span>
                          </button>
                        )}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleBalcaoOnly(prod);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${
                            meta.balcaoOnly
                              ? 'bg-purple-50 text-purple-800 border-purple-200'
                              : 'bg-sky-50 text-sky-800 border-sky-200'
                          }`}
                        >
                          {meta.balcaoOnly ? 'Só Balcão' : 'Online+PDV'}
                        </button>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleField(prod, 'is_active');
                          }}
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer"
                          title="Clique para Ativar ou Pausar"
                        >
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              prod.is_active ? 'bg-emerald-500' : 'bg-amber-400'
                            }`}
                          />
                          <span className={prod.is_active ? 'text-emerald-800' : 'text-amber-700'}>
                            {prod.is_active ? 'Ativo' : 'Pausado'}
                          </span>
                        </button>
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {prod.stock_mode !== 'shared' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openStockMovementModal(prod);
                              }}
                              className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                              title="Lançar no Estoque (Compra / Correção / Saída)"
                            >
                              <Boxes className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDuplicateModal(prod);
                            }}
                            className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                            title="Duplicar"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(prod);
                            }}
                            className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                            title="Editar"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {/* Rodapé Totalizador */}
              <tfoot>
                <tr className="bg-slate-100/95 border-t border-slate-200 text-xs font-bold text-slate-800 tabular-nums">
                  {bulkMode && <td />}
                  <td colSpan={3} className="py-2.5 px-3">
                    Total Itens = {tableFooter.count}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-rose-700">
                    Média {formatBRL(tableFooter.avgCost)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">
                    Média {formatBRL(tableFooter.avgNormal)}
                  </td>
                  <td colSpan={2} />
                  <td className="py-2.5 px-3 text-right font-mono text-emerald-800">
                    {tableFooter.totalQty} un.
                  </td>
                  <td colSpan={5} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        /* ================================================================= */
        /* VISÃO 2: CARTÕES POR CATEGORIA (MODO ALTERNATIVO)                 */
        /* ================================================================= */
        <div className="space-y-4">
          {grouped.map(({ category, items }) => (
            <div key={category} className="glass-card rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-200/75 flex items-center justify-between">
                <span className="font-semibold text-xs uppercase tracking-wider text-slate-600">
                  {category} <span className="text-slate-400 font-mono">({items.length})</span>
                </span>
              </div>
              <div className="divide-y divide-slate-100">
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
                      className={`px-4 py-3 transition hover:bg-slate-50/60 ${
                        isSelected ? 'bg-sky-50/60' : !prod.is_active ? 'bg-slate-50/70' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-[240px] flex-1">
                          {bulkMode && (
                            <button
                              type="button"
                              onClick={() => toggleSelect(prod.id)}
                              className="p-1 text-slate-900 cursor-pointer"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-5 h-5" />
                              ) : (
                                <Square className="w-5 h-5 text-slate-300" />
                              )}
                            </button>
                          )}
                          <ProductAvatar
                            product={prod}
                            size="md"
                            className={!prod.is_active ? 'opacity-50 grayscale' : ''}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {code && (
                                <span className="font-mono text-[11px] font-bold bg-slate-900 text-slate-100 px-2 py-0.5 rounded-md">
                                  {code}
                                </span>
                              )}
                              <span
                                className={`font-semibold text-sm ${
                                  !prod.is_active ? 'text-slate-400' : 'text-slate-900'
                                }`}
                              >
                                {prod.name}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                  prod.prep_station === 'cozinha'
                                    ? 'bg-orange-50 text-orange-700 border-orange-200/80'
                                    : 'bg-sky-50 text-sky-700 border-sky-200/80'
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
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full">
                                  <PauseCircle className="w-3 h-3" /> Pausado
                                </span>
                              )}
                              {isZeroStock && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded-full">
                                  <AlertTriangle className="w-3 h-3" /> Zerado
                                </span>
                              )}
                              {isLowStock && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full">
                                  Baixo (mín {meta.minStock})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 flex-wrap mt-0.5">
                              {isZeroPrice ? (
                                <button
                                  type="button"
                                  onClick={() => openInlinePrice(prod)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-md cursor-pointer"
                                >
                                  <Tag className="w-3 h-3" /> Definir preço e ativar
                                </button>
                              ) : (
                                <p className="text-xs text-slate-500 tabular-nums flex items-center gap-1.5 flex-wrap">
                                  <span>
                                    Original:{' '}
                                    <strong className="text-slate-900 font-semibold">
                                      {formatBRL(prod.normal_price)}
                                    </strong>
                                  </span>
                                  <span>•</span>
                                  <span>
                                    c/ Desconto:{' '}
                                    <strong className="text-emerald-700 font-semibold">
                                      {formatBRL(prod.promo_price)}
                                    </strong>
                                  </span>
                                  {getActiveFlashPromo(prod) && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full">
                                      <Zap className="w-3 h-3 text-amber-600" />
                                      Relâmpago: {formatBRL(getActiveFlashPromo(prod).price)} (
                                      {formatCountdownLong(getActiveFlashPromo(prod).secondsRemaining)})
                                    </span>
                                  )}
                                  {prod.flavors?.length > 0 && (
                                    <span>
                                      • Sabores:{' '}
                                      {parseProductFlavors(prod)
                                        .map((f) => (f.available ? f.name : `${f.name} (verificar)`))
                                        .join(', ')}
                                    </span>
                                  )}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {prod.stock_mode === 'shared' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1.5 rounded-lg tabular-nums">
                              <Layers className="w-3 h-3 text-slate-500" />
                              Compartilhado (
                              {pools.find((pl) => pl.id === prod.stock_pool_id)?.stock_qty ?? 0} un.)
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleStockControl(prod)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer border transition ${
                                isControlled
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/80'
                                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70'
                              }`}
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

                          {isControlled && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => adjustProductStock(prod, -1)}
                                className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={prod.stock_qty}
                                onChange={(e) => setProductStockExact(prod, e.target.value)}
                                className={`w-14 text-center font-bold text-xs py-1.5 rounded-lg border bg-white ${
                                  isZeroStock
                                    ? 'border-red-300 text-red-700'
                                    : isLowStock
                                    ? 'border-amber-300 text-amber-800'
                                    : 'border-slate-200 text-slate-900'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => adjustProductStock(prod, 1)}
                                className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => adjustProductStock(prod, 5)}
                                className="px-2 h-7 rounded-lg bg-slate-200/80 hover:bg-slate-300/80 text-slate-800 text-[11px] font-bold cursor-pointer"
                              >
                                +5
                              </button>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => toggleField(prod, 'is_available')}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer border transition ${
                              prod.is_available
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                            }`}
                          >
                            {prod.is_available ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Disponível</span>
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Esgotado</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleField(prod, 'is_active')}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer border transition ${
                              prod.is_active
                                ? 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                            }`}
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
                            onClick={() => openEditModal(prod)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                            title="Editar produto"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isInlineEditing && (
                        <div className="mt-3 p-3 rounded-xl bg-amber-50/90 border border-amber-200 flex flex-wrap items-end gap-2.5">
                          <div>
                            <label className="block text-[10px] font-bold text-amber-900 mb-1">
                              Preço Original (R$)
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
                              className="w-24 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-amber-900 mb-1">
                              Preço c/ Desconto (R$)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={inlinePromo}
                              onChange={(e) => setInlinePromo(e.target.value)}
                              className="w-24 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-bold"
                            />
                          </div>
                          {isControlled && (
                            <div>
                              <label className="block text-[10px] font-bold text-amber-900 mb-1">
                                Estoque inicial
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={inlineQty}
                                onChange={(e) => setInlineQty(e.target.value)}
                                className="w-20 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-bold"
                              />
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => saveInlinePrice(prod, true)}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Salvar e Ativar
                          </button>
                          <button
                            type="button"
                            onClick={() => setInlinePriceId(null)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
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

      {/* ================================================================= */}
      {/* MODAL LANÇAR NO ESTOQUE (COMPRA / CORREÇÃO / SAÍDA + CUSTO MÉDIO) */}
      {/* ================================================================= */}
      {stockModalProd && (() => {
        const meta = parseProductMeta(stockModalProd);
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-3 overflow-hidden overscroll-none">
            <form
              onSubmit={handleSaveStockMovement}
              className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-up"
            >
              <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Boxes className="w-5 h-5 text-amber-400" />
                  <h3 className="font-bold text-base">Lançar no Estoque</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setStockModalProd(null)}
                  className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                  <ProductAvatar product={stockModalProd} size="md" />
                  <div>
                    <p className="font-bold text-sm text-slate-900">{stockModalProd.name}</p>
                    <div className="flex items-center gap-4 text-xs text-slate-500 mt-0.5 tabular-nums">
                      <span>
                        Qtd Atual:{' '}
                        <strong className="font-mono text-slate-900">
                          {stockModalProd.stock_qty} {meta.unit}
                        </strong>
                      </span>
                      <span>
                        Custo Atual:{' '}
                        <strong className="font-mono text-slate-900">
                          {formatBRL(meta.costPrice)}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-600 mb-2">Lançar no estoque como:</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'compra', label: 'Compra (+)', note: 'Compra de novos itens' },
                      { id: 'correcao', label: 'Correção (=)', note: 'Correção de estoque atual' },
                      { id: 'saida', label: 'Saída (-)', note: 'Saída / perda de estoque' },
                    ].map((op) => (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => {
                          setStockOpMode(op.id);
                          setStockOpNote(op.note);
                        }}
                        className={`py-2 px-2 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                          stockOpMode === op.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {op.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {stockOpMode === 'compra'
                        ? 'Adicionar qtd'
                        : stockOpMode === 'correcao'
                        ? 'Nova qtd exata'
                        : 'Retirar qtd'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      autoFocus
                      onFocus={(e) => e.target.select()}
                      value={stockOpQty}
                      onChange={(e) => setStockOpQty(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-base font-bold text-right"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Custo por Unidade (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={stockOpUnitCost}
                      onChange={(e) => setStockOpUnitCost(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-base font-bold text-right"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 border border-slate-200 p-3">
                  <div>
                    <p className="text-[11px] font-semibold text-sky-700">Nova quantidade</p>
                    <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                      {stockPreview.newQty} {meta.unit}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-sky-700">Novo custo médio</p>
                    <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                      {formatBRL(stockPreview.newAvgCost)}
                    </p>
                  </div>
                </div>

                {stockOpMode !== 'saida' && (
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stockOpUpdateCost}
                      onChange={(e) => setStockOpUpdateCost(e.target.checked)}
                      className="w-4 h-4 accent-slate-900"
                    />
                    <span>Atualizar custo do produto pelo custo médio</span>
                  </label>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Observações</label>
                  <input
                    type="text"
                    value={stockOpNote}
                    onChange={(e) => setStockOpNote(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setStockModalProd(null)}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{saving ? 'Salvando...' : 'Salvar Estoque'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        );
      })()}

      {/* ================================================================= */}
      {/* MODAL CRIAR / EDITAR PRODUTO                                      */}
      {/* ================================================================= */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-3 overflow-hidden overscroll-none">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto overscroll-contain shadow-2xl border border-slate-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <ProductAvatar product={editing} size="sm" />
                <h3 className="font-bold text-base text-slate-900">
                  {editing.id
                    ? `Editar — ${editing.name}`
                    : editing.isDuplicate
                    ? 'Duplicar Produto'
                    : 'Cadastrar Novo Produto'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-full hover:bg-slate-200/70 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-5 space-y-4">
              <div className="grid grid-cols-5 gap-3">
                <div className="col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome do produto *
                  </label>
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
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Código Personalizado
                  </label>
                  <input
                    type="text"
                    value={editing.custom_code || ''}
                    onChange={(e) => setEditing({ ...editing, custom_code: e.target.value })}
                    placeholder="Ex: bb, 3, 11z"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono font-bold focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Categoria</label>
                  <input
                    type="text"
                    list="categories-datalist"
                    value={editing.category}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Medida</label>
                  <select
                    value={editing.unit || 'un'}
                    onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="un">Unidade (UN)</option>
                    <option value="kg">Quilo (KG)</option>
                    <option value="l">Litro (L)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Preparo</label>
                  <select
                    value={editing.prep_station}
                    onChange={(e) => setEditing({ ...editing, prep_station: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="cozinha">Cozinha</option>
                    <option value="balcao">Balcão</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Preço de Custo (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editing.cost_price}
                    onChange={(e) => setEditing({ ...editing, cost_price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Preço Original (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editing.normal_price}
                    onChange={(e) => setEditing({ ...editing, normal_price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    c/ Desconto (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editing.promo_price}
                    onChange={(e) => setEditing({ ...editing, promo_price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Descrição</label>
                <input
                  type="text"
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  placeholder="Ex: Frito na hora, bem recheado"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className={editing.stock_mode === 'manual' ? 'col-span-3' : 'col-span-3 sm:col-span-1'}>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Situação de Estoque
                  </label>
                  <select
                    value={editing.stock_mode}
                    onChange={(e) => setEditing({ ...editing, stock_mode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="individual">Controlado (desconta)</option>
                    <option value="manual">Sem controle (livre)</option>
                    <option value="shared">Compartilhado (Beijus)</option>
                  </select>
                </div>

                {editing.stock_mode === 'individual' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Estoque atual
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editing.stock_qty}
                        onChange={(e) => setEditing({ ...editing, stock_qty: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Estoque mín.
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editing.min_stock ?? 3}
                        onChange={(e) => setEditing({ ...editing, min_stock: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                  </>
                )}

                {editing.stock_mode === 'shared' && (
                  <div className="col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Estoque compartilhado
                    </label>
                    <select
                      value={editing.stock_pool_id}
                      onChange={(e) => setEditing({ ...editing, stock_pool_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sabores opcionais (separados por vírgula)
                </label>
                <input
                  type="text"
                  value={editing.flavorsText}
                  onChange={(e) => setEditing({ ...editing, flavorsText: e.target.value })}
                  placeholder="Deixe vazio ou ex: Manga, Goiaba, Umbu"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editing.balcao_only)}
                  onChange={(e) => setEditing({ ...editing, balcao_only: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-slate-900"
                />
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">
                    Vender somente no Balcão / PDV (ocultar do cardápio online)
                  </div>
                  <div className="text-slate-500">
                    Ideal para controlar estoque de bala, Trident, Baton e itens avulsos só no caixa.
                  </div>
                </div>
              </label>

              <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5">
                  {editing.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDelete(editing)}
                        className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Excluir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const orig = products.find((p) => p.id === editing.id);
                          if (orig) openDuplicateModal(orig);
                        }}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Duplicar</span>
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2.5 rounded-xl bg-[#9B2B1B] hover:bg-[#822214] text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>{saving ? 'Salvando...' : 'Salvar'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
