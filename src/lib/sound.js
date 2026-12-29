let audioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.02);
    return true;
  } catch {
    return false;
  }
}

function playTone(freq, startOffset, duration, volume = 0.25, type = 'sine') {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.01), now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Som 1: Campainha dupla suave — Pagamento Pix informado aguardando conferência (Amarelo)
 */
export function playPixReportedSound(volume = 0.35) {
  playTone(659.25, 0, 0.22, volume, 'triangle'); // E5
  playTone(880.0, 0.16, 0.36, volume, 'triangle'); // A5
  playTone(1318.5, 0.16, 0.28, volume * 0.35, 'sine'); // harmônico
}

/**
 * Som 2: Conclusão — Pedido pronto para entrega (Verde)
 */
export function playOrderReadySound(volume = 0.3) {
  playTone(523.25, 0, 0.15, volume, 'sine'); // C5
  playTone(659.25, 0.12, 0.15, volume, 'sine'); // E5
  playTone(783.99, 0.24, 0.32, volume, 'sine'); // G5
}

/**
 * Som 3: Lembrete discreto — Pedido aguardando conferência há mais de 3 minutos
 */
export function playReminderSound(volume = 0.25) {
  playTone(440, 0, 0.16, volume, 'sine');
  playTone(392, 0.18, 0.22, volume, 'sine');
}

/**
 * Anúncio por voz opcional (desligado por padrão para evitar poluição sonora)
 */
export function speakAnnouncement(text) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'pt-BR';
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
  } catch {
    // silencioso
  }
}
