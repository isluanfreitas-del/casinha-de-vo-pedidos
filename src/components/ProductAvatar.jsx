import React, { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

export function getProductImageSrc(product) {
  const name = String(product?.name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const cat = String(product?.category || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (name.includes('pastel')) return '/products/pastel.jpg';
  if (name.includes('beiju') || name.includes('tapioca')) return '/products/beiju.jpg';
  if (name.includes('coxinha')) return '/products/coxinha.jpg';
  if (name.includes('empada') || name.includes('empanada')) return '/products/empada.jpg';
  if (name.includes('cuscuz')) return '/products/cuscuz.jpg';
  if (name.includes('caldo') || name.includes('sopa')) return '/products/caldo.jpg';
  if (name.includes('salada')) return '/products/salada-frutas.jpg';
  if (name.includes('bolo')) return '/products/bolo.jpg';
  if (name.includes('cafe')) return '/products/cafe.jpg';
  if (name.includes('suco')) return '/products/suco.jpg';
  if (name.includes('agua')) return '/products/agua.jpg';
  if (
    name.includes('energetico') ||
    name.includes('enegetico') ||
    name.includes('monster') ||
    name.includes('redbull') ||
    name.includes('tnt') ||
    name.includes('baly') ||
    name.includes('enerup')
  ) {
    return '/products/energetico.jpg';
  }
  if (
    name.includes('coca') ||
    name.includes('fanta') ||
    name.includes('guarana') ||
    name.includes('sprite') ||
    name.includes('pepsi') ||
    name.includes('kuat')
  ) {
    return '/products/refrigerante.jpg';
  }
  if (
    name.includes('bala') ||
    name.includes('baton') ||
    name.includes('halls') ||
    name.includes('trident') ||
    cat.includes('bomboniere') ||
    cat.includes('doce')
  ) {
    return '/products/doces.jpg';
  }
  if (cat.includes('pastel')) return '/products/pastel.jpg';
  if (cat.includes('beiju')) return '/products/beiju.jpg';
  if (cat.includes('cafe')) return '/products/cafe.jpg';
  if (cat.includes('bebida')) return '/products/refrigerante.jpg';
  if (cat.includes('salgado')) return '/products/coxinha.jpg';
  if (cat.includes('lanche')) return '/products/caldo.jpg';
  return null;
}

const SIZE_CLASSES = {
  xs: 'w-7 h-7 rounded-lg',
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-11 h-11 rounded-xl',
  lg: 'w-14 h-14 rounded-2xl',
};

export default function ProductAvatar({ product, size = 'md', className = '' }) {
  const [failed, setFailed] = useState(false);
  const src = getProductImageSrc(product);
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-400 shrink-0 ${className}`}
      >
        <UtensilsCrossed className="w-4 h-4" />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} overflow-hidden bg-slate-100 ring-1 ring-slate-900/10 shadow-xs shrink-0 ${className}`}
    >
      <img
        src={src}
        alt={product?.name || 'Produto'}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}
