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
 * Som 1 (Caixa): Campainha dupla suave — Pagamento Pix aguardando conferência (Amarelo)
 */
export function playPixReportedSound(volume = 0.35) {
  playTone(659.25, 0, 0.22, volume, 'triangle'); // E5
  playTone(880.0, 0.16, 0.36, volume, 'triangle'); // A5
  playTone(1318.5, 0.16, 0.28, volume * 0.35, 'sine');
}

/**
 * Som 2 (Caixa): Conclusão — Pedido pronto para entrega (Verde)
 */
export function playOrderReadySound(volume = 0.3) {
  playTone(523.25, 0, 0.15, volume, 'sine'); // C5
  playTone(659.25, 0.12, 0.15, volume, 'sine'); // E5
  playTone(783.99, 0.24, 0.32, volume, 'sine'); // G5
}

/**
 * Som 3 (Caixa): Lembrete discreto — Pedido aguardando conferência há mais de 3 minutos
 */
export function playReminderSound(volume = 0.25) {
  playTone(440, 0, 0.16, volume, 'sine');
  playTone(392, 0.18, 0.22, volume, 'sine');
}

// ============================================================================
// TOQUE DE TELEFONE ANTIGO NA COZINHA (3 SEGUNDOS, EM FILA COM 2s DE PAUSA)
// ============================================================================
let kitchenRingQueueCount = 0;
let isKitchenRinging = false;
let kitchenRingTimer = null;

function playRetroPhoneBurst(ctx, startOffset, durationSec, volume = 0.45) {
  const start = ctx.currentTime + startOffset;
  const end = start + durationSec;

  // Dois osciladores clássicos de campainha telefônica (440Hz + 480Hz + harmônico metálico)
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const osc3 = ctx.createOscillator();
  osc1.type = 'triangle';
  osc2.type = 'triangle';
  osc3.type = 'sine';
  osc1.frequency.setValueAtTime(440, start);
  osc2.frequency.setValueAtTime(480, start);
  osc3.frequency.setValueAtTime(1320, start);

  // LFO a 20Hz para dar o efeito vibrante "TRIIIIIM-TRIIIIIM" de telefone antigo
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(20, start);
  lfoGain.gain.setValueAtTime(volume * 0.45, start);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(volume * 0.55, start);
  lfo.connect(lfoGain);
  lfoGain.connect(masterGain.gain);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.001, start);
  env.gain.linearRampToValueAtTime(1, start + 0.03);
  env.gain.setValueAtTime(1, Math.max(start + 0.04, end - 0.05));
  env.gain.linearRampToValueAtTime(0.001, end);

  osc1.connect(masterGain);
  osc2.connect(masterGain);
  osc3.connect(masterGain);
  masterGain.connect(env);
  env.connect(ctx.destination);

  osc1.start(start);
  osc2.start(start);
  osc3.start(start);
  lfo.start(start);

  osc1.stop(end + 0.02);
  osc2.stop(end + 0.02);
  osc3.stop(end + 0.02);
  lfo.stop(end + 0.02);
}

/**
 * Toca 1 ciclo de 3 segundos estilo telefone antigo (1.2s trim + 0.5s pausa + 1.3s trim)
 */
export function playKitchenRetroRingOnce(volume = 0.45) {
  const ctx = getAudioContext();
  if (!ctx) return;
  playRetroPhoneBurst(ctx, 0, 1.2, volume);
  playRetroPhoneBurst(ctx, 1.65, 1.35, volume);
}

function processKitchenRingQueue() {
  if (isKitchenRinging || kitchenRingQueueCount <= 0) return;
  isKitchenRinging = true;
  kitchenRingQueueCount -= 1;

  playKitchenRetroRingOnce(0.45);

  // 3 segundos tocando + 2 segundos de respiro antes de tocar o próximo pedido da fila
  kitchenRingTimer = setTimeout(() => {
    isKitchenRinging = false;
    processKitchenRingQueue();
  }, 5000);
}

export function enqueueKitchenPhoneRing() {
  // Evita fila infinita se ficarem 30 pedidos acumulados; limita a 8 toques pendentes
  if (kitchenRingQueueCount < 8) {
    kitchenRingQueueCount += 1;
  }
  processKitchenRingQueue();
}

export function clearKitchenRingQueue() {
  kitchenRingQueueCount = 0;
  if (kitchenRingTimer) {
    clearTimeout(kitchenRingTimer);
    kitchenRingTimer = null;
  }
  isKitchenRinging = false;
}

// ============================================================================
// FILA SEQUENCIAL DE VOZ (WEB SPEECH API — 100% GRATUITA, SEM ATROPELAR!)
// ============================================================================
const voiceQueue = [];
let isSpeakingNow = false;
let speechWatchdog = null;

export function listPortugueseVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  const pt = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('pt'));
  // Ordena colocando vozes Neurais/Natural (Microsoft Edge Online) no topo!
  const score = (v) => {
    const n = (v.name || '').toLowerCase();
    const isBR = (v.lang || '').toLowerCase().startsWith('pt-br');
    let s = isBR ? 100 : 0;
    if (n.includes('natural') || n.includes('neural')) s += 50;
    if (n.includes('francisca') || n.includes('thalita') || n.includes('antonio')) s += 30;
    if (n.includes('online')) s += 20;
    if (n.includes('google')) s += 15;
    if (n.includes('desktop')) s -= 10;
    return s;
  };
  return [...pt].sort((a, b) => score(b) - score(a));
}

function pickBestPortugueseVoice(preferredVoiceName = '') {
  const sorted = listPortugueseVoices();
  if (!sorted.length) return null;
  if (preferredVoiceName) {
    const exact = sorted.find((v) => v.name === preferredVoiceName);
    if (exact) return exact;
  }
  return sorted[0];
}

let currentPreferredVoiceName = '';
export function setPreferredVoiceName(name) {
  currentPreferredVoiceName = name || '';
}

function processVoiceQueue() {
  if (isSpeakingNow || voiceQueue.length === 0) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    voiceQueue.length = 0;
    return;
  }

  isSpeakingNow = true;
  const text = voiceQueue.shift();

  const finishAndNext = () => {
    if (speechWatchdog) {
      clearTimeout(speechWatchdog);
      speechWatchdog = null;
    }
    setTimeout(() => {
      isSpeakingNow = false;
      processVoiceQueue();
    }, 650); // pequena pausa entre um pedido e o próximo
  };

  try {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'pt-BR';
    utterance.rate = 1.05;
    utterance.pitch = 1.0;
    const voice = pickBestPortugueseVoice(currentPreferredVoiceName);
    if (voice) utterance.voice = voice;

    utterance.onend = finishAndNext;
    utterance.onerror = finishAndNext;

    // Watchdog de segurança (8s) caso o navegador não dispare onend
    speechWatchdog = setTimeout(finishAndNext, 8000);

    window.speechSynthesis.speak(utterance);
  } catch {
    finishAndNext();
  }
}

export function enqueueVoiceAnnouncement(text) {
  if (!text) return;
  // Evita enfileirar dezenas se estiver mutado/travado
  if (voiceQueue.length >= 15) {
    voiceQueue.shift();
  }
  voiceQueue.push(String(text));
  processVoiceQueue();
}

export function clearVoiceQueue() {
  voiceQueue.length = 0;
  if (speechWatchdog) {
    clearTimeout(speechWatchdog);
    speechWatchdog = null;
  }
  isSpeakingNow = false;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

// Mantém compatibilidade caso algo ainda chame speakAnnouncement
export function speakAnnouncement(text) {
  enqueueVoiceAnnouncement(text);
}
