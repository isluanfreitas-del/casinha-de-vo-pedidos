import React, { useMemo, useState } from 'react';
import { Check, AlertTriangle, Plus, X, GlassWater } from 'lucide-react';
import {
  DEFAULT_JUICE_FLAVORS,
  isNaturalJuiceProduct,
  parseProductFlavors,
  syncNaturalJuiceFlavors,
} from '../lib/store';

export default function JuiceFlavorsPanel({ products, onRefresh, compact = false }) {
  const [newFlavor, setNewFlavor] = useState('');
  const [busy, setBusy] = useState(false);

  const juiceProducts = useMemo(
    () => (products || []).filter((p) => isNaturalJuiceProduct(p)),
    [products]
  );

  const flavors = useMemo(() => {
    const firstWithFlavors = juiceProducts.find((p) => (p.flavors || []).length > 0);
    if (firstWithFlavors) {
      return parseProductFlavors(firstWithFlavors);
    }
    return DEFAULT_JUICE_FLAVORS.map((name, idx) => ({
      name,
      available: idx < 3,
      raw: idx < 3 ? name : `~${name}`,
    }));
  }, [juiceProducts]);

  if (juiceProducts.length === 0) return null;

  async function saveList(nextEntries) {
    setBusy(true);
    try {
      await syncNaturalJuiceFlavors(products, nextEntries);
      onRefresh?.();
    } finally {
      setBusy(false);
    }
  }

  function handleToggleFlavor(targetName) {
    if (busy) return;
    const next = flavors.map((f) =>
      f.name.toLowerCase() === targetName.toLowerCase()
        ? { ...f, available: !f.available }
        : f
    );
    saveList(next);
  }

  function handleAddFlavor(e) {
    e.preventDefault();
    const clean = newFlavor.trim();
    if (!clean || busy) return;
    const exists = flavors.some((f) => f.name.toLowerCase() === clean.toLowerCase());
    if (exists) {
      const next = flavors.map((f) =>
        f.name.toLowerCase() === clean.toLowerCase() ? { ...f, available: true } : f
      );
      setNewFlavor('');
      saveList(next);
      return;
    }
    setNewFlavor('');
    saveList([...flavors, { name: clean, available: true }]);
  }

  function handleRemoveFlavor(targetName) {
    if (busy) return;
    const next = flavors.filter((f) => f.name.toLowerCase() !== targetName.toLowerCase());
    saveList(next);
  }

  const availableCount = flavors.filter((f) => f.available).length;

  return (
    <section
      className={`rounded-2xl ${
        compact
          ? 'bg-white/80 border border-slate-200/80 p-3 space-y-2.5'
          : 'glass-card p-4 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-slate-900/5 border border-slate-200/80 flex items-center justify-center text-slate-700 shrink-0">
            <GlassWater className="w-4 h-4" />
          </div>
          <div>
            <h3 className={`font-semibold text-slate-900 ${compact ? 'text-xs' : 'text-sm'}`}>
              Sabores de Suco de Hoje ({juiceProducts.length} tamanhos sincronizados)
            </h3>
            <p className="text-[11px] text-slate-500">
              <strong className="text-emerald-700">Verde</strong> = cliente escolhe normal •{' '}
              <strong className="text-amber-700">Amarelo</strong> = exibe{' '}
              <em>"Verificar disponibilidade do sabor"</em>.
            </p>
          </div>
        </div>
        <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2.5 py-1 rounded-full tabular-nums">
          {availableCount} disponível(is)
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {flavors.map((flv) => (
          <div
            key={flv.name}
            className={`inline-flex items-center rounded-xl border text-xs font-semibold transition ${
              flv.available
                ? 'bg-emerald-50/90 text-emerald-800 border-emerald-200'
                : 'bg-amber-50/80 text-amber-800 border-amber-200/90'
            }`}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => handleToggleFlavor(flv.name)}
              className="px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title={
                flv.available
                  ? 'Sabor disponível hoje — clique para marcar "Verificar disponibilidade"'
                  : 'Mostrando "Verificar disponibilidade" — clique para liberar hoje'
              }
            >
              {flv.available ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              )}
              <span>{flv.name}</span>
              {!flv.available && (
                <span className="text-[10px] font-medium opacity-75">(verificar)</span>
              )}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRemoveFlavor(flv.name)}
              className="pr-2 pl-0.5 py-1.5 opacity-45 hover:opacity-100 cursor-pointer"
              title={`Remover sabor ${flv.name}`}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>

      <form onSubmit={handleAddFlavor} className="flex items-center gap-2">
        <input
          type="text"
          value={newFlavor}
          onChange={(e) => setNewFlavor(e.target.value)}
          placeholder="Adicionar outro sabor (ex: Cajá, Abacaxi, Limão)..."
          className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white/90 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
        />
        <button
          type="submit"
          disabled={busy || !newFlavor.trim()}
          className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Adicionar</span>
        </button>
      </form>
    </section>
  );
}
