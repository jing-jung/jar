// Web Audio API 기반 자체 효과음 합성 모듈

class SoundEngine {
  constructor() {
    this.ctx = null;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => { });
    }
    return this.ctx;
  }

  /** 첫 화면 대기 중 AudioContext 사전 생성 및 활성화 (클릭 지연 제거) */
  warmup() {
    this._ensureContext();
  }

  /** Stage 1 클릭 후 묵직한 저음 응축(0~1.1s) -> 웅장한 상승(1.1~3.0s) -> 정적(3.0s 종료) */
  playChargeUp(durationSec = 3.0) {
    const ctx = this._ensureContext();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(110, now);
    osc1.frequency.exponentialRampToValueAtTime(520, now + durationSec);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(220, now);
    osc2.frequency.exponentialRampToValueAtTime(1040, now + durationSec);

    // 0.03초 만에 바로 들리게 어택을 잡고, 이후 0.28까지 서서히 고조 후 3.0초에 깔끔히 종료
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.28, now + durationSec * 0.85);
    gain.gain.linearRampToValueAtTime(0.0001, now + durationSec);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + durationSec + 0.01);
    osc2.stop(now + durationSec + 0.01);
  }

  /** 촛불 클릭 시 묵직한 폭발음 + 도자기 파열음 */
  playExplosion() {
    const ctx = this._ensureContext();
    const now = ctx.currentTime;

    // 1. 묵직한 저음 폭발 (Sub-bass boom)
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.85);
    gain.gain.setValueAtTime(0.9, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.0);

    // 2. 화이트 노이즈 파열음 (Impact burst)
    const bufferSize = ctx.sampleRate * 0.7;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.14));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.Q.setValueAtTime(0.8, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.85, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.7);

    noise.connect(filter).connect(noiseGain).connect(ctx.destination);
    noise.start(now);

    // 3. 자잘한 도자기 파편 튀는 고음 핑 (Ceramic shatters)
    for (let i = 0; i < 12; i++) {
      const delay = 0.04 + Math.random() * 0.45;
      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(1800 + Math.random() * 3200, now + delay);
      pingGain.gain.setValueAtTime(0.14, now + delay);
      pingGain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.08 + Math.random() * 0.08);
      ping.connect(pingGain).connect(ctx.destination);
      ping.start(now + delay);
      ping.stop(now + delay + 0.2);
    }
  }

  /** 바닥 파편 더블클릭 수집음 */
  playCollect() {
    const ctx = this._ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.09);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /** 정답 결합음 ('착!') */
  playSnap() {
    const ctx = this._ensureContext();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(1046.5, now); // C6
    osc1.frequency.exponentialRampToValueAtTime(1568, now + 0.05);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(2093, now);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.24);
    osc2.stop(now + 0.24);
  }

  /** 오답 타격음 ('탕!') */
  playReject() {
    const ctx = this._ensureContext();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.16);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /** 킨츠기 완성 황금빛 공명음 */
  playKintsugi() {
    const ctx = this._ensureContext();
    const now = ctx.currentTime;
    const freqs = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.08);

      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.linearRampToValueAtTime(0.14, now + idx * 0.08 + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 2.8);

      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 3.0);
    });
  }
}

export const soundEngine = new SoundEngine();
