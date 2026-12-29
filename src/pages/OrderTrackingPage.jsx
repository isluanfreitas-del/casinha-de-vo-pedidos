import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Copy,
  Check,
  Clock,
  MessageCircle,
  ChefHat,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ArrowLeft,
  QrCode,
} from 'lucide-react';
import {
  fetchOrderByToken,
  fetchStoreBundle,
  reportPixPayment,
  subscribeRealtime,
} from '../lib/store';
import { generatePixBrCode, generatePixQrDataUrl } from '../lib/pix';
import {
  buildWhatsAppOrderUrl,
  formatBRL,
  formatCountdownShort,
  formatOrderNumber,
  formatTimeBR,
} from '../lib/format';

export default function OrderTrackingPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('t') || '';

  const [order, setOrder] = useState(null);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedType, setCopiedType] = useState('');
  const [reporting, setReporting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadOrder = async () => {
    try {
      const [bundle, ord] = await Promise.all([
        fetchStoreBundle(),
        fetchOrderByToken(id, token),
      ]);
      setSettings(bundle.settings);
      setOrder(ord);
      setError('');
    } catch (err) {
      setError(err.message || 'Pedido não encontrado.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrder();
    const unsub = subscribeRealtime(() => loadOrder());
    const poll = setInterval(() => loadOrder(), 8000);
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      unsub?.();
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [id, token]);

  const pixBrCode = useMemo(() => {
    if (!order || !settings) return '';
    return generatePixBrCode({
      pixKey: settings.pix_key || '58335388000161',
      merchantName: settings.pix_merchant_name || 'RESTAURANTE CASINHA DE VO',
      merchantCity: settings.pix_merchant_city || 'FEIRA SANTANA',
      amount: Number(order.total) || 0,
      txid: `PED${String(order.order_number).padStart(3, '0')}`,
    });
  }, [order, settings]);

  useEffect(() => {
    if (!pixBrCode) return;
    generatePixQrDataUrl(pixBrCode)
      .then(setQrDataUrl)
      .catch(() => {});
  }, [pixBrCode]);

  const secondsLeft = useMemo(() => {
    if (!order?.reservation_expires_at || order.status !== 'awaiting_pix') return 0;
    return Math.max(
      0,
      Math.floor((new Date(order.reservation_expires_at).getTime() - nowMs) / 1000)
    );
  }, [order, nowMs]);

  async function copyText(text, type) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedType(type);
    setTimeout(() => setCopiedType(''), 2500);
  }

  async function handlePaidAndWhatsApp() {
    if (!order || reporting) return;
    setReporting(true);
    const waUrl = buildWhatsAppOrderUrl(order, settings);
    try {
      const updated = await reportPixPayment(order.id, order.client_token || token);
      setOrder(updated);
    } catch (err) {
      setError(err.message || 'Erro ao avisar o caixa.');
    } finally {
      setReporting(false);
    }
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FBF3E7] flex flex-col items-center justify-center p-6">
        <img
          src="/logo.jpg"
          alt="Casinha de Vó"
          className="w-20 h-20 rounded-full border-4 border-[#F28C28] animate-pulse object-cover"
        />
        <p className="mt-3 font-bold text-[#3A2218]">Carregando seu pedido...</p>
      </div>
    );
  }

  if (error && !order) {
    return (
      <div className="min-h-screen bg-[#FBF3E7] flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-6 max-w-md w-full text-center border border-[#EBDCCB] shadow-sm space-y-4">
          <XCircle className="w-12 h-12 text-red-500 mx-auto" />
          <h1 className="font-display text-xl font-bold">Pedido não encontrado</h1>
          <p className="text-sm text-[#7A5948]">{error}</p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#9B2B1B] text-white font-bold text-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar ao cardápio
          </Link>
        </div>
      </div>
    );
  }

  const orderNum = formatOrderNumber(order.order_number);
  const waUrl = buildWhatsAppOrderUrl(order, settings);

  const steps = [
    {
      key: 'created',
      label: 'Pedido reservado',
      time: formatTimeBR(order.created_at),
      done: true,
    },
    {
      key: 'pix_reported',
      label: 'Pix informado pelo WhatsApp',
      time: order.pix_reported_at ? formatTimeBR(order.pix_reported_at) : null,
      done: ['pix_reported', 'preparing', 'ready', 'delivered'].includes(order.status),
      active: order.status === 'awaiting_pix',
    },
    {
      key: 'preparing',
      label: 'Pagamento conferido • Em preparo',
      time: order.confirmed_at ? formatTimeBR(order.confirmed_at) : null,
      done: ['preparing', 'ready', 'delivered'].includes(order.status),
      active: order.status === 'pix_reported',
    },
    {
      key: 'ready',
      label: 'Pronto para retirada no balcão',
      time: order.ready_at ? formatTimeBR(order.ready_at) : null,
      done: ['ready', 'delivered'].includes(order.status),
      active: order.status === 'preparing',
    },
  ];

  return (
    <div className="min-h-screen bg-[#FBF3E7] pb-12">
      {/* Cabeçalho */}
      <header className="bg-[#9B2B1B] text-[#FFF8EF] px-4 py-4 shadow-md">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-full transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Cardápio
          </Link>
          <div className="flex items-center gap-2">
            <img
              src="/logo.jpg"
              alt="Casinha de Vó"
              className="w-8 h-8 rounded-full border-2 border-[#F4B942] object-cover"
            />
            <span className="font-display font-bold text-sm">
              {settings?.store_name || 'Casinha de Vó'}
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-5 space-y-4">
        {/* Card Principal do Número do Pedido */}
        <section className="bg-white rounded-3xl p-5 border border-[#EBDCCB] shadow-sm text-center">
          <p className="text-xs font-extrabold uppercase tracking-widest text-[#7A5948]">
            Número do seu pedido
          </p>
          <div className="font-display text-5xl font-extrabold text-[#9B2B1B] my-1">
            {orderNum}
          </div>
          <p className="text-sm font-bold text-[#3A2218]">
            Olá, {order.customer_name}! 💛
          </p>
          <p className="text-xs text-[#7A5948] mt-0.5">
            Guarde esta tela — ela atualiza sozinha em tempo real.
          </p>
        </section>

        {/* ESTADO: PRONTO PARA RETIRADA! */}
        {order.status === 'ready' && (
          <section className="rounded-3xl bg-emerald-600 text-white p-6 text-center shadow-lg animate-fade-up space-y-2">
            <CheckCircle2 className="w-12 h-12 mx-auto" />
            <h2 className="font-display text-2xl font-extrabold">
              Seu pedido está PRONTO!
            </h2>
            <p className="text-sm text-emerald-50">
              Pode descer ao balcão do Casinha de Vó e informar o número{' '}
              <strong className="underline text-lg">{orderNum}</strong>.
            </p>
          </section>
        )}

        {/* ESTADO: ENTREGUE */}
        {order.status === 'delivered' && (
          <section className="rounded-3xl bg-[#3A2218] text-[#FFF8EF] p-5 text-center shadow-sm space-y-1">
            <CheckCircle2 className="w-10 h-10 text-[#F4B942] mx-auto" />
            <h2 className="font-display text-xl font-bold">Pedido entregue!</h2>
            <p className="text-xs text-[#FCE4C4]">Bom apetite e bons estudos! 🏡💛</p>
          </section>
        )}

        {/* ESTADO: AGUARDANDO PIX (Tela de Pagamento) */}
        {order.status === 'awaiting_pix' && (
          <section className="bg-white rounded-3xl p-5 border-2 border-[#F28C28] shadow-md space-y-4 animate-fade-up">
            <div className="flex items-center justify-between gap-2 bg-[#FFF4E4] border border-[#F28C28]/40 rounded-2xl px-4 py-3">
              <div>
                <p className="text-xs font-bold text-[#7A5948]">Total a pagar via Pix</p>
                <p className="font-display text-2xl font-extrabold text-[#9B2B1B]">
                  {formatBRL(order.total)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-bold text-[#7A5948]">Reserva válida por</p>
                <div
                  className={`inline-flex items-center gap-1 font-mono font-extrabold text-lg ${
                    secondsLeft <= 60 ? 'text-red-600 animate-pulse' : 'text-[#3A2218]'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  <span>{formatCountdownShort(secondsLeft)}</span>
                </div>
              </div>
            </div>

            {/* QR Code + Pix Copia e Cola com valor exato */}
            <div className="text-center space-y-3">
              <div className="inline-flex flex-col items-center p-3 rounded-2xl bg-[#FFFBF5] border border-[#EBDCCB]">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="QR Code Pix" className="w-44 h-44 rounded-lg" />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center text-[#7A5948]">
                    <QrCode className="w-10 h-10" />
                  </div>
                )}
                <p className="text-[11px] font-bold text-[#3A2218] mt-1">
                  {settings?.pix_bank_name || 'Banco Cora'} • {settings?.pix_merchant_name}
                </p>
                <p className="text-[11px] text-[#7A5948]">
                  CNPJ: {settings?.pix_key_display || '58.335.388/0001-61'}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => copyText(pixBrCode, 'brcode')}
                  className="w-full py-3.5 px-4 rounded-2xl bg-[#3A2218] hover:bg-[#2A1810] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition cursor-pointer"
                >
                  {copiedType === 'brcode' ? (
                    <>
                      <Check className="w-4 h-4 text-[#F4B942]" />
                      <span>Pix Copia e Cola copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copiar Pix Copia e Cola ({formatBRL(order.total)})</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => copyText(settings?.pix_key || '58335388000161', 'cnpj')}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#FBF3E7] hover:bg-[#F3E5D3] text-[#5C3D2E] font-bold text-xs flex items-center justify-center gap-1.5 border border-[#E5D3BE] cursor-pointer transition"
                >
                  {copiedType === 'cnpj' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Chave CNPJ copiada!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Ou copiar apenas a chave CNPJ ({settings?.pix_key_display})</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Passo 2: Botão Já Paguei -> Abrir WhatsApp */}
            <div className="pt-3 border-t border-[#EBDCCB] space-y-2">
              <p className="text-xs text-center text-[#5C3D2E] font-semibold">
                Fez o Pix? Toque abaixo para avisar o caixa e enviar o comprovante no WhatsApp:
              </p>
              <button
                type="button"
                disabled={reporting}
                onClick={handlePaidAndWhatsApp}
                className="w-full py-4 px-4 rounded-2xl bg-[#1F9D55] hover:bg-[#178245] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 active:scale-[0.99] transition cursor-pointer"
              >
                <MessageCircle className="w-5 h-5" />
                <span>
                  {reporting ? 'Avisando o caixa...' : 'Já paguei — Enviar comprovante no WhatsApp'}
                </span>
              </button>
            </div>
          </section>
        )}

        {/* ESTADO: PIX INFORMADO (Aguardando conferência do caixa) */}
        {order.status === 'pix_reported' && (
          <section className="rounded-3xl bg-amber-50 border-2 border-amber-300 p-5 space-y-3 text-amber-950 animate-fade-up">
            <div className="flex items-start gap-3">
              <Clock className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-lg font-bold">
                  Aguardando conferência do Pix
                </h2>
                <p className="text-xs text-amber-900/85 mt-1">
                  O caixa já recebeu o aviso do seu pedido <strong>{orderNum}</strong>! Assim que
                  conferirmos seu comprovante no WhatsApp, ele entra na cozinha automaticamente.
                </p>
              </div>
            </div>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 rounded-xl bg-[#1F9D55] hover:bg-[#178245] text-white font-bold text-xs flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Abrir WhatsApp novamente para enviar comprovante</span>
            </a>
          </section>
        )}

        {/* ESTADO: EM PREPARO */}
        {order.status === 'preparing' && (
          <section className="rounded-3xl bg-orange-50 border-2 border-orange-300 p-5 flex items-start gap-3 text-orange-950 animate-fade-up">
            <ChefHat className="w-7 h-7 text-orange-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-bold">
                Pagamento confirmado! Em preparo 🍳
              </h2>
              <p className="text-xs text-orange-900/85 mt-1">
                Sua comanda já saiu para a cozinha. Quando ficar pronto, esta tela vai ficar{' '}
                <strong>verde</strong>!
              </p>
            </div>
          </section>
        )}

        {/* ESTADO: EXPIRADO */}
        {order.status === 'expired' && (
          <section className="rounded-3xl bg-red-50 border-2 border-red-200 p-5 space-y-3 text-red-950">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-lg font-bold">Reserva expirada</h2>
                <p className="text-xs text-red-900/85 mt-1">
                  O tempo de reserva acabou e os itens voltaram para o estoque. Se você não fez o
                  Pix, faça um novo pedido. Se você <strong>já fez o Pix</strong>, toque abaixo para
                  o caixa conferir!
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Link
                to="/"
                className="py-2.5 px-3 rounded-xl bg-[#9B2B1B] text-white text-xs font-bold text-center"
              >
                Fazer novo pedido
              </Link>
              <button
                type="button"
                onClick={handlePaidAndWhatsApp}
                className="py-2.5 px-3 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                Já fiz o Pix — Avisar caixa
              </button>
            </div>
          </section>
        )}

        {/* ESTADO: CANCELADO */}
        {order.status === 'cancelled' && (
          <section className="rounded-3xl bg-red-50 border-2 border-red-200 p-5 flex items-start gap-3 text-red-950">
            <XCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-bold">Pedido cancelado</h2>
              <p className="text-xs text-red-900/85 mt-1">
                Este pedido foi cancelado pelo atendimento. Qualquer dúvida, fale com a gente no
                WhatsApp.
              </p>
            </div>
          </section>
        )}

        {/* Linha do Tempo */}
        {!['cancelled', 'expired'].includes(order.status) && (
          <section className="bg-white rounded-3xl p-5 border border-[#EBDCCB] shadow-xs">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A5948] mb-3">
              Acompanhamento ao vivo
            </h3>
            <div className="space-y-3">
              {steps.map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                        s.done
                          ? 'bg-emerald-500 ring-4 ring-emerald-100'
                          : s.active
                          ? 'bg-amber-400 ring-4 ring-amber-100 animate-pulse'
                          : 'bg-[#E5D5C3]'
                      }`}
                    />
                    <span
                      className={`text-sm ${
                        s.done
                          ? 'font-bold text-[#3A2218]'
                          : s.active
                          ? 'font-semibold text-amber-800'
                          : 'text-[#9C8272]'
                      }`}
                    >
                      {s.label}
                    </span>
                  </div>
                  {s.time && (
                    <span className="text-xs font-mono font-semibold text-[#7A5948]">
                      {s.time}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Resumo dos Itens */}
        <section className="bg-white rounded-3xl p-5 border border-[#EBDCCB] shadow-xs space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7A5948]">
            Itens do pedido
          </h3>
          <div className="divide-y divide-[#F3E9DC]">
            {(order.items || []).map((it, idx) => (
              <div key={idx} className="py-2 flex items-center justify-between text-sm">
                <span className="font-semibold text-[#3A2218]">
                  {it.qty}x {it.name}
                  {it.flavor ? ` (${it.flavor})` : ''}
                </span>
                <span className="font-bold text-[#5C3D2E]">
                  {formatBRL(it.line_total ?? it.unit_price * it.qty)}
                </span>
              </div>
            ))}
          </div>
          {order.notes && (
            <div className="text-xs bg-[#FBF3E7] rounded-xl p-3 text-[#5C3D2E]">
              <strong>Observação:</strong> {order.notes}
            </div>
          )}
          <div className="pt-2 border-t border-[#EBDCCB] flex items-center justify-between">
            <span className="font-bold text-sm text-[#7A5948]">Total</span>
            <span className="font-display text-xl font-extrabold text-[#9B2B1B]">
              {formatBRL(order.total)}
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
