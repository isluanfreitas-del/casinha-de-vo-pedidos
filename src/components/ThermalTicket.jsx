import React from 'react';
import { formatBRL, formatDateTimeBR, formatOrderNumber } from '../lib/format';

const PAYMENT_LABELS = {
  pix: 'PIX',
  dinheiro: 'DINHEIRO',
  debito: 'DÉBITO',
  credito: 'CRÉDITO',
};

export default function ThermalTicket({ order, closingReport, settings, isReprint = false }) {
  const width = settings?.printer_width === '58mm' ? '58mm' : '80mm';

  // MODO 2: CUPOM DE FECHAMENTO DE CAIXA (FORMATO EXATO DO CONSUMER — RESUMO OU DETALHADO)
  if (closingReport) {
    const detailed = Boolean(closingReport.detailed);
    const fmtVal = (v) =>
      (Number(v) || 0).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

    const inflows = (closingReport.movements || []).filter((m) => m.type === 'entrada');
    const outflows = (closingReport.movements || []).filter((m) => m.type === 'saida');
    const totalEntradas =
      (Number(closingReport.totalRevenue) || 0) + (Number(closingReport.extraInAll) || 0);
    const grandTotalTudo =
      (Number(closingReport.openingCash) || 0) +
      totalEntradas -
      (Number(closingReport.extraOutAll) || 0);

    return (
      <div id="thermal-print-root">
        <div
          className="thermal-ticket"
          style={{
            width,
            padding: width === '58mm' ? '3mm 2mm' : '4mm 3mm',
            fontSize: width === '58mm' ? '11px' : '12px',
            lineHeight: 1.4,
            color: '#000',
            background: '#fff',
          }}
        >
          {/* Cabeçalho do Fechamento */}
          <div style={{ borderBottom: '1px dashed #000', paddingBottom: '6px', marginBottom: '6px' }}>
            <div style={{ fontWeight: 900, fontSize: width === '58mm' ? '13px' : '14px' }}>
              {(settings?.store_name || 'CASINHA DE VO').toUpperCase()} RESTAURANTE
            </div>
            <div style={{ fontWeight: 900, fontSize: '12px' }}>
              FECHAMENTO DE CAIXA {detailed ? '(DETALHADO)' : '(RESUMO)'}
            </div>
            {closingReport.isReprint && (
              <div style={{ fontWeight: 900, fontSize: '11px', marginTop: '2px', border: '1px solid #000', display: 'inline-block', padding: '0 5px' }}>
                *** 2a VIA (HISTORICO) ***
              </div>
            )}
            {closingReport.registerId && (
              <div style={{ fontSize: '11px', fontWeight: 700, marginTop: '2px' }}>
                Id do Caixa: #{closingReport.registerId}
              </div>
            )}
            <div style={{ fontSize: '11px', marginTop: '3px' }}>
              Abertura: {closingReport.openedAt ? formatDateTimeBR(closingReport.openedAt) : formatDateTimeBR(new Date().toISOString())}
            </div>
            <div style={{ fontSize: '11px' }}>
              Fechamento: {closingReport.closedAt ? formatDateTimeBR(closingReport.closedAt) : formatDateTimeBR(new Date().toISOString())}
            </div>
            <div style={{ fontSize: '11px', marginTop: '2px' }}>
              Obs: {closingReport.openingNote || `Aberto por ${(settings?.store_name || 'CASINHA DE VO').toUpperCase()} RESTAURANTE`}
            </div>
          </div>

          {/* (+) SALDO INICIAL */}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginBottom: '6px' }}>
            <span>(+) SALDO INICIAL:</span>
            <span>{fmtVal(closingReport.openingCash)}</span>
          </div>

          {/* (+) ENTRADAS NO CAIXA */}
          <div style={{ marginBottom: '6px' }}>
            <div style={{ fontWeight: 700 }}>(+) ENTRADAS NO CAIXA</div>
            <div style={{ paddingLeft: '8px', marginTop: '2px' }}>
              <div style={{ fontWeight: 700 }}>PEDIDOS ({closingReport.confirmedCount})</div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Cartao de Credito ({closingReport.countsByPayment.credito}x)</span>
                <span>{fmtVal(closingReport.byPayment.credito)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Cartao de Debito ({closingReport.countsByPayment.debito}x)</span>
                <span>{fmtVal(closingReport.byPayment.debito)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Dinheiro ({closingReport.countsByPayment.dinheiro}x)</span>
                <span>{fmtVal(closingReport.byPayment.dinheiro)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Pix ({closingReport.countsByPayment.pix}x)</span>
                <span>{fmtVal(closingReport.byPayment.pix)}</span>
              </div>
              {(closingReport.pixOnline > 0 || closingReport.pixBalcao > 0) && (
                <div style={{ paddingLeft: '10px', fontSize: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>- Pix Online</span>
                    <span>{fmtVal(closingReport.pixOnline)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>- Pix Balcao</span>
                    <span>{fmtVal(closingReport.pixBalcao)}</span>
                  </div>
                </div>
              )}

              {inflows.length > 0 && (
                <div style={{ marginTop: '4px' }}>
                  <div style={{ fontWeight: 700 }}>ACRESCIMOS / SUPRIMENTOS</div>
                  {inflows.map((m, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                      <span>
                        {m.label} ({m.paymentMethod.toUpperCase()})
                        {m.note ? ` - ${m.note}` : ''}
                      </span>
                      <span>{fmtVal(m.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ marginTop: '4px', fontWeight: 700 }}>TOTAL - ENTRADAS</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '10px', fontWeight: 900 }}>
                <span>Total:</span>
                <span>{fmtVal(totalEntradas)}</span>
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'center', margin: '4px 0' }}>***</div>

          {/* (-) SAÍDAS DO CAIXA */}
          <div style={{ marginBottom: '6px' }}>
            <div style={{ fontWeight: 700 }}>(-) SAIDAS DO CAIXA</div>
            {outflows.length === 0 ? (
              <div style={{ paddingLeft: '8px', fontSize: '11px' }}>Nao ha registros de saida</div>
            ) : (
              <div style={{ paddingLeft: '8px' }}>
                {outflows.map((m, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                    <span>
                      {m.label} ({m.paymentMethod.toUpperCase()})
                      {m.note ? ` - ${m.note}` : ''}
                    </span>
                    <span>{fmtVal(m.amount)}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, marginTop: '2px' }}>
                  <span>Total Saidas:</span>
                  <span>{fmtVal(closingReport.extraOutAll)}</span>
                </div>
              </div>
            )}
          </div>

          <div style={{ textAlign: 'center', margin: '4px 0' }}>***</div>

          {/* (=) SALDO FINAL — IDÊNTICO AO CONSUMER */}
          <div style={{ marginBottom: '8px' }}>
            <div style={{ fontWeight: 900 }}>(=) SALDO FINAL</div>
            <div style={{ paddingLeft: '14px', marginTop: '2px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: '13px' }}>
                <span>Somente Dinheiro:</span>
                <span>{fmtVal(closingReport.expectedDrawer)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: '14px' }}>
                <span>TUDO:</span>
                <span>{fmtVal(grandTotalTudo)}</span>
              </div>
            </div>
          </div>

          {/* Conferência de gaveta (se o operador digitou a contagem) */}
          {closingReport.countedCash !== null && (
            <div style={{ borderTop: '1px dashed #000', paddingTop: '5px', marginBottom: '6px', fontSize: '11px' }}>
              <div style={{ fontWeight: 900 }}>CONFERENCIA DE GAVETA</div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Contado em Dinheiro:</span>
                <span>{fmtVal(closingReport.countedCash)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900 }}>
                <span>Diferenca:</span>
                <span>
                  {closingReport.drawerDiff > 0 ? '+' : ''}
                  {fmtVal(closingReport.drawerDiff)}
                </span>
              </div>
            </div>
          )}

          {/* SEÇÃO EXTRA DO MODO DETALHADO: LISTA DE TODOS OS PEDIDOS + ITENS VENDIDOS */}
          {detailed && (
            <>
              <div style={{ borderTop: '1px dashed #000', paddingTop: '6px', marginBottom: '6px' }}>
                <div style={{ fontWeight: 900, marginBottom: '3px' }}>
                  ESTATISTICAS DO DIA
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                  <span>Online / Balcao:</span>
                  <span>{closingReport.onlineCount} / {closingReport.balcaoCount}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                  <span>Ticket Medio:</span>
                  <span>R$ {fmtVal(closingReport.avgTicket)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                  <span>Cancelados / Expirados:</span>
                  <span>{closingReport.cancelledCount} / {closingReport.expiredCount}</span>
                </div>
              </div>

              {closingReport.confirmedOrders?.length > 0 && (
                <div style={{ borderTop: '1px dashed #000', paddingTop: '6px', marginBottom: '6px' }}>
                  <div style={{ fontWeight: 900, marginBottom: '4px' }}>
                    DETALHAMENTO DOS PEDIDOS ({closingReport.confirmedOrders.length})
                  </div>
                  {closingReport.confirmedOrders.map((o) => (
                    <div
                      key={o.id}
                      style={{
                        borderBottom: '1px dotted #999',
                        paddingBottom: '3px',
                        marginBottom: '3px',
                        fontSize: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                        <span>
                          {formatOrderNumber(o.order_number)} {(o.customer_name || '').slice(0, 18).toUpperCase()}
                        </span>
                        <span>{fmtVal(o.total)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>
                          {o.origin === 'balcao' ? 'BALCAO' : 'ONLINE'} • {(PAYMENT_LABELS[o.payment_method] || o.payment_method).toUpperCase()}
                        </span>
                        <span>{formatDateTimeBR(o.created_at).slice(-5)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {closingReport.topProducts?.length > 0 && (
                <div style={{ borderTop: '1px dashed #000', paddingTop: '6px', marginBottom: '6px' }}>
                  <div style={{ fontWeight: 900, marginBottom: '3px' }}>ITENS VENDIDOS</div>
                  {closingReport.topProducts.map((p, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                      <span>{p.qty}x {p.name.toUpperCase()}</span>
                      <span>{fmtVal(p.revenue)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          <div style={{ borderTop: '1px dashed #000', paddingTop: '5px', textAlign: 'center', fontSize: '10px' }}>
            CONFERENCIA INTERNA — SEM VALOR FISCAL
          </div>
        </div>
      </div>
    );
  }

  // MODO 1: COMANDA DE PRODUÇÃO DO PEDIDO
  if (!order) return null;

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
