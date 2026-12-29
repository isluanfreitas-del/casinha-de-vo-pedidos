import React, { useState } from 'react';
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
} from 'lucide-react';
import {
  createStockPool,
  deleteProduct,
  getProductCode,
  getProductCodesMap,
  quickUpdateProduct,
  saveProduct,
  setProductCode,
  updateStockPool,
} from '../lib/store';
import { formatBRL } from '../lib/format';

const EMPTY_FORM = {
  id: null,
  custom_code: '',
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
  const [saving, setSaving] = useState(false);
  const [newPoolName, setNewPoolName] = useState('');
  const [newPoolQty, setNewPoolQty] = useState(20);
  const [showNewPool, setShowNewPool] = useState(false);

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

  function openEditModal(prod) {
    setEditing({
      id: prod.id,
      isDuplicate: false,
      custom_code: getProductCode(prod, codesMap),
      name: prod.name,
      description: prod.description || '',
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
    setEditing({
      id: null,
      isDuplicate: true,
      custom_code: '',
      name: `${prod.name} (Cópia)`,
      description: prod.description || '',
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
      const saved = await saveProduct({
        ...editing,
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

  const grouped = [];
  const catMap = {};
  for (const p of products) {
    if (!catMap[p.category]) {
      catMap[p.category] = [];
      grouped.push({ category: p.category, items: catMap[p.category] });
    }
    catMap[p.category].push(p);
  }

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

      {/* Cabeçalho Produtos + Novo Produto */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-[#3A2218]">
            Cardápio & Controle de Estoque da Noite
          </h3>
          <p className="text-xs text-[#7A5948]">
            Altere quantidades, preços ou adicione novos itens na hora — reflete ao vivo no celular dos alunos.
          </p>
        </div>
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

      {/* Lista por Categoria */}
      <div className="space-y-5">
        {grouped.map(({ category, items }) => (
          <div
            key={category}
            className="bg-white rounded-2xl border border-[#EBDCCB] overflow-hidden shadow-xs"
          >
            <div className="px-4 py-2.5 bg-[#FBF3E7] border-b border-[#EBDCCB] font-display font-bold text-sm text-[#3A2218]">
              {category}
            </div>
            <div className="divide-y divide-[#F3E9DC]">
              {items.map((prod) => (
                <div
                  key={prod.id}
                  className={`p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                    !prod.is_active ? 'opacity-50 bg-stone-50' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-[220px] flex-1">
                    <span className="text-2xl">{prod.emoji}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {getProductCode(prod, codesMap) && (
                          <span className="font-mono text-[11px] font-extrabold bg-[#3A2218] text-[#F4B942] px-2 py-0.5 rounded-md">
                            Cód {getProductCode(prod, codesMap)}
                          </span>
                        )}
                        <span className="font-bold text-sm text-[#3A2218]">{prod.name}</span>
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
                          <span className="text-[10px] font-bold bg-stone-200 text-stone-700 px-2 py-0.5 rounded-full">
                            Oculto hoje
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#7A5948] mt-0.5">
                        Até 20h: <strong className="text-[#9B2B1B]">{formatBRL(prod.promo_price)}</strong> •
                        Normal: <strong>{formatBRL(prod.normal_price)}</strong>
                        {prod.flavors?.length > 0 && ` • Sabores: ${prod.flavors.join(', ')}`}
                      </p>
                    </div>
                  </div>

                  {/* Controles de Estoque conforme modo */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {prod.stock_mode === 'individual' && (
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
                          className="w-14 text-center font-extrabold text-sm py-1 rounded-lg border border-[#DFCBB4] bg-white"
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

                    {prod.stock_mode === 'shared' && (
                      <span className="text-[11px] font-bold text-[#7A5948] bg-[#FFF4E4] border border-[#F0DCC3] px-2.5 py-1 rounded-lg">
                        Compartilhado ({pools.find((pl) => pl.id === prod.stock_pool_id)?.stock_qty ?? 0} un.)
                      </span>
                    )}

                    {/* Botão rápido Disponível / Esgotado */}
                    <button
                      type="button"
                      onClick={() => toggleField(prod, 'is_available')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                        prod.is_available
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-red-100 text-red-700 hover:bg-red-200'
                      }`}
                    >
                      {prod.is_available ? '🟢 Disponível' : '🔴 Esgotado'}
                    </button>

                    {/* Ocultar/Mostrar */}
                    <button
                      type="button"
                      onClick={() => toggleField(prod, 'is_active')}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#FBF3E7] text-[#5C3D2E] hover:bg-[#EFE2D2] cursor-pointer"
                      title="Ocultar ou mostrar no cardápio de hoje"
                    >
                      {prod.is_active ? 'Visível' : 'Oculto'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openDuplicateModal(prod)}
                      className="p-2 rounded-lg hover:bg-[#FBF3E7] text-[#5C3D2E] cursor-pointer"
                      title="Duplicar produto (copia todos os dados para criar outro rápido)"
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
              ))}
            </div>
          </div>
        ))}
      </div>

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
                    placeholder="Ex: 3, 11z, 22"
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Tipo de estoque</label>
                  <select
                    value={editing.stock_mode}
                    onChange={(e) => setEditing({ ...editing, stock_mode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm bg-white"
                  >
                    <option value="individual">Individual (contado)</option>
                    <option value="shared">Compartilhado (ex: Beijus)</option>
                    <option value="manual">Manual (interruptor Liga/Desliga)</option>
                  </select>
                </div>

                {editing.stock_mode === 'individual' && (
                  <div>
                    <label className="block text-xs font-bold mb-1">Quantidade atual</label>
                    <input
                      type="number"
                      min={0}
                      value={editing.stock_qty}
                      onChange={(e) => setEditing({ ...editing, stock_qty: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-[#DFCBB4] text-sm"
                    />
                  </div>
                )}

                {editing.stock_mode === 'shared' && (
                  <div>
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
                  className="px-5 py-2.5 rounded-xl bg-[#9B2B1B] text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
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
