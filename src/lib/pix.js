import QRCode from 'qrcode';

function sanitizeAscii(text, maxLen) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 \-./]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, maxLen);
}

function tlv(id, value) {
  const str = String(value);
  const len = String(str.length).padStart(2, '0');
  return `${id}${len}${str}`;
}

function crc16CCITT(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Gera o código Pix Copia e Cola (padrão EMVCo / BACEN BR Code)
 * com valor exato e identificador do pedido, 100% no cliente sem API bancária.
 */
export function generatePixBrCode({
  pixKey,
  merchantName = 'RESTAURANTE CASINHA DE VO',
  merchantCity = 'FEIRA SANTANA',
  amount = 0,
  txid = 'CASINHADEVO',
}) {
  const cleanKey = String(pixKey || '').trim();
  const cleanName = sanitizeAscii(merchantName, 25) || 'CASINHA DE VO';
  const cleanCity = sanitizeAscii(merchantCity, 15) || 'FEIRA SANTANA';
  const cleanTxid =
    String(txid || 'CASINHA')
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 25) || '***';

  const merchantAccountInfo = tlv(
    '26',
    tlv('00', 'br.gov.bcb.pix') + tlv('01', cleanKey)
  );

  const numericAmount = Number(amount);
  const amountField =
    Number.isFinite(numericAmount) && numericAmount > 0
      ? tlv('54', numericAmount.toFixed(2))
      : '';

  const additionalDataField = tlv('62', tlv('05', cleanTxid));

  const payloadWithoutCrc =
    tlv('00', '01') +
    merchantAccountInfo +
    tlv('52', '0000') +
    tlv('53', '986') +
    amountField +
    tlv('58', 'BR') +
    tlv('59', cleanName) +
    tlv('60', cleanCity) +
    additionalDataField +
    '6304';

  const crc = crc16CCITT(payloadWithoutCrc);
  return `${payloadWithoutCrc}${crc}`;
}

export async function generatePixQrDataUrl(brCode) {
  return QRCode.toDataURL(brCode, {
    width: 240,
    margin: 2,
    color: {
      dark: '#3A2218',
      light: '#FFFFFF',
    },
  });
}
