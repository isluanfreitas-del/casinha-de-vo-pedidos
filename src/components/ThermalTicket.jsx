import React from 'react';
import { formatBRL, formatDateTimeBR, formatOrderNumber } from '../lib/format';

const PAYMENT_LABELS = {
  pix: 'PIX',
  dinheiro: 'DINHEIRO',
  debito: 'DÉBITO',
  credito: 'CRÉDITO',
};

export default function ThermalTicket({ order, settings, isReprint = false }) {
  if (!order) return null;

  const width = settings?.printer_width === '58mm' ? '58mm' : '80mm';
  const copies = Math.min(2, Math.max(1, Number(settings?.print_copies) || 1));
  const showPrices = settings?.print_prices !== false;

  const items = order.items || [];
  const kitchenItems = items.filter((i) => i.prep_station !== 'balcao');
  const counterItems = items.filter((i) => i.prep_station === 'balcao');
  const totalQty = items.reduce((acc, i) => acc + (Number(i.qty) || 0), 0);

  return (
    <div id="thermal-print-root">
      {Array.from({ length: copies }).map((_, copyIdx) => (
        <div
          key={copyIdx}
          className="thermal-ticket"
          style={{
            width,
            padding: width === '58mm' ? '3mm 2mm' : '4mm 3mm',
            fontSize: width === '58mm' ? '11px' : '12px',
            lineHeight: 1.35,
            color: '#000',
            background: '#fff',
          }}
        >
          {/* Cabeçalho */}
          <div style={{ textAlign: 'center', borderBottom: '1px dashed #000', paddingBottom: '6px', marginBottom: '6px' }}>
            <div style={{ fontWeight: 900, fontSize: width === '58mm' ? '14px' : '16px', letterSpacing: '0.5px' }}>
              {(settings?.store_name || 'CASINHA DE VÓ').toUpperCase()}
            </div>
            <div style={{ fontSize: '10px' }}>COMANDA DE PRODUÇÃO (NÃO FISCAL)</div>
            {isReprint && (
              <div style={{ fontWeight: 900, marginTop: '3px', border: '1px solid #000', display: 'inline-block', padding: '1px 6px' }}>
                *** REIMPRESSÃO ***
              </div>
            )}
            {copies > 1 && (
              <div style={{ fontSize: '10px', marginTop: '2px' }}>
                VIA {copyIdx + 1} DE {copies}
              </div>
            )}
          </div>

          {/* Número gigante do pedido */}
          <div
            style={{
              textAlign: 'center',
              border: '2px solid #000',
              padding: '6px 4px',
              marginBottom: '6px',
            }}
          >
            <div style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '1px' }}>PEDIDO</div>
            <div style={{ fontSize: width === '58mm' ? '28px' : '34px', fontWeight: 900, lineHeight: 1.05 }}>
              {formatOrderNumber(order.order_number)}
            </div>
          </div>

          {/* Dados do Cliente */}
          <div style={{ borderBottom: '1px dashed #000', paddingBottom: '6px', marginBottom: '6px' }}>
            <div style={{ fontWeight: 900, fontSize: width === '58mm' ? '13px' : '15px' }}>
              {(order.customer_name || 'CLIENTE').toUpperCase()}
            </div>
            <div style={{ fontSize: '11px' }}>{formatDateTimeBR(order.created_at)}</div>
            <div style={{ fontWeight: 700, fontSize: '11px', marginTop: '2px' }}>
              {order.origin === 'balcao' ? 'BALCÃO' : 'ONLINE'} •{' '}
              {PAYMENT_LABELS[order.payment_method] || 'PIX'} CONFIRMADO
            </div>
          </div>

          {/* Seção COZINHA */}
          {kitchenItems.length > 0 && (
            <div style={{ marginBottom: '8px' }}>
              <div
                style={{
                  background: '#000',
                  color: '#fff',
                  fontWeight: 900,
                  padding: '2px 5px',
                  fontSize: '11px',
                  letterSpacing: '0.5px',
                  marginBottom: '4px',
                }}
              >
                COZINHA (PREPARAR)
              </div>
              {kitchenItems.map((it, idx) => (
                <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', fontWeight: 700, fontSize: width === '58mm' ? '12px' : '13px' }}>
                  <span>
                    {it.qty}x {it.name.toUpperCase()}
                    {it.flavor ? ` (${it.flavor.toUpperCase()})` : ''}
                  </span>
                  {showPrices && <span style={{ whiteSpace: 'nowrap', marginLeft: '6px' }}>{formatBRL(it.line_total ?? it.unit_price * it.qty)}</span>}
                </div>
              ))}
            </div>
          )}

          {/* Seção BALCÃO */}
          {counterItems.length > 0 && (
            <div style={{ marginBottom: '8px' }}>
              <div
                style={{
                  border: '1px solid #000',
                  fontWeight: 900,
                  padding: '2px 5px',
                  fontSize: '11px',
                  letterSpacing: '0.5px',
                  marginBottom: '4px',
                }}
              >
                BALCÃO / BEBIDAS (SEPARAR)
              </div>
              {counterItems.map((it, idx) => (
                <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', fontWeight: 700, fontSize: width === '58mm' ? '12px' : '13px' }}>
                  <span>
                    {it.qty}x {it.name.toUpperCase()}
                    {it.flavor ? ` (${it.flavor.toUpperCase()})` : ''}
                  </span>
                  {showPrices && <span style={{ whiteSpace: 'nowrap', marginLeft: '6px' }}>{formatBRL(it.line_total ?? it.unit_price * it.qty)}</span>}
                </div>
              ))}
            </div>
          )}

          {/* Observações */}
          {order.notes && (
            <div
              style={{
                border: '1.5px solid #000',
                padding: '4px 6px',
                marginBottom: '8px',
                fontWeight: 700,
              }}
            >
              <div style={{ fontSize: '10px', textDecoration: 'underline' }}>OBSERVAÇÃO:</div>
              <div style={{ fontSize: '12px', marginTop: '2px' }}>{order.notes.toUpperCase()}</div>
            </div>
          )}

          {/* Rodapé */}
          <div style={{ borderTop: '1px dashed #000', paddingTop: '6px', textAlign: 'center' }}>
            {showPrices && (
              <div style={{ fontWeight: 900, fontSize: '14px', marginBottom: '2px' }}>
                TOTAL: {formatBRL(order.total)}
              </div>
            )}
            <div style={{ fontWeight: 700, fontSize: '11px' }}>
              {totalQty} {totalQty === 1 ? 'ITEM' : 'ITENS'} — RETIRADA NO BALCÃO
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
