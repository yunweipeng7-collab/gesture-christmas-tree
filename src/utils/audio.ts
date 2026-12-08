// Web Audio API 八音盒圣诞旋律、实时节拍脉冲与录屏音频流输出（零外部音频依赖）

export type SparkleSoundType = 'bloom' | 'gather' | 'celebrate' | 'flip' | 'close' | 'theme';

class ChristmasAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private unlockAudioEl: HTMLAudioElement | null = null;
  private isPlaying = false;
  private timer: number | null = null;
  private noteIndex = 0;
  private lastBeatTime = 0;
  private beatStrength = 0;

  // 《We Wish You a Merry Christmas》+《Jingle Bells》八音盒联奏简谱 (频率 Hz, 拍长秒)
  private readonly melody: Array<[number, number]> = [
    // We Wish You a Merry Christmas
    [392.0, 0.42], [523.25, 0.42], [523.25, 0.21], [587.33, 0.21], [523.25, 0.21], [493.88, 0.21],
    [440.0, 0.42], [440.0, 0.42], [440.0, 0.42], [587.33, 0.42], [587.33, 0.21], [659.25, 0.21],
    [587.33, 0.21], [523.25, 0.21], [493.88, 0.42], [392.0, 0.42], [392.0, 0.42], [659.25, 0.42],
    [659.25, 0.21], [698.46, 0.21], [659.25, 0.21], [587.33, 0.21], [523.25, 0.42], [440.0, 0.42],
    [392.0, 0.21], [392.0, 0.21], [440.0, 0.42], [587.33, 0.42], [493.88, 0.42], [523.25, 0.85],
    // Jingle Bells Chorus
    [659.25, 0.34], [659.25, 0.34], [659.25, 0.68], [659.25, 0.34], [659.25, 0.34], [659.25, 0.68],
    [659.25, 0.34], [783.99, 0.34], [523.25, 0.51], [587.33, 0.17], [659.25, 0.95],
  ];

  // 生成极短静音 WAV，用于在 iOS Safari / 微信 WebView 中激活媒体播放通道（兼容静音拨片）
  private createSilentWavUrl(): string {
    const sampleRate = 8000;
    const numSamples = 400; // 50ms 静音
    const dataSize = numSamples * 2;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);
    const blob = new Blob([buffer], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  }

  private unlockMobileAudio(ctx: AudioContext | null) {
    if (typeof window === 'undefined') return;

    // iOS 17+ 显式切换为 playback 会话，允许静音键下正常外放
    try {
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // 忽略不支持的浏览器
    }

    // 通过无声 WAV <audio> 激活 iOS / 微信内置浏览器的媒体播放通道
    try {
      if (!this.unlockAudioEl) {
        const el = document.createElement('audio');
        el.src = this.createSilentWavUrl();
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        el.preload = 'auto';
        el.muted = false;
        this.unlockAudioEl = el;
      }
      this.unlockAudioEl.currentTime = 0;
      const p = this.unlockAudioEl.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // 忽略异常
    }

    // 同步触发 1 采样点空缓冲解锁 WebKit AudioContext
    if (ctx) {
      try {
        const silentBuf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // 忽略异常
      }
    }
  }

  private ensureContext(fromUserGesture = false): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 1.0;

        // 柔滑动态压缩，提升手机外放清晰度并防止和弦叠加破音
        let finalOut: AudioNode = this.ctx.destination;
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.value = -14;
          comp.knee.value = 18;
          comp.ratio.value = 4;
          comp.attack.value = 0.005;
          comp.release.value = 0.12;
          comp.connect(this.ctx.destination);
          finalOut = comp;
        }

        // 柔和空间延迟营造水晶八音盒余韵
        const delay = this.ctx.createDelay();
        delay.delayTime.value = 0.22;
        const feedback = this.ctx.createGain();
        feedback.gain.value = 0.22;
        this.delayNode = delay;

        this.masterGain.connect(finalOut);
        this.masterGain.connect(delay);
        delay.connect(feedback);
        feedback.connect(delay);
        delay.connect(finalOut);
      }
    }

    if (fromUserGesture) {
      this.unlockMobileAudio(this.ctx);
    }

    if (this.ctx) {
      const state = this.ctx.state as string;
      if (state === 'suspended' || state === 'interrupted') {
        this.ctx.resume().catch(() => {});
      }
    }
    return this.ctx;
  }

  /** 获取当前音乐节拍能量（0 ~ 1），驱动 3D 圣诞树音画律动灯效 */
  public getBeatLevel(): number {
    if (this.beatStrength <= 0.005) return 0;
    const elapsedSec = (performance.now() - this.lastBeatTime) / 1000;
    const decayed = this.beatStrength * Math.exp(-elapsedSec * 5.2);
    return decayed < 0.005 ? 0 : decayed;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  /** 获取八音盒音频流用于视频录制合轨（惰性创建，避免移动端默认静音） */
  public getAudioStream(): MediaStream | null {
    const ctx = this.ensureContext(true);
    if (!ctx || !this.masterGain) return null;
    if (!this.streamDest && typeof ctx.createMediaStreamDestination === 'function') {
      try {
        this.streamDest = ctx.createMediaStreamDestination();
        this.masterGain.connect(this.streamDest);
        if (this.delayNode) {
          this.delayNode.connect(this.streamDest);
        }
      } catch {
        return null;
      }
    }
    return this.streamDest ? this.streamDest.stream : null;
  }

  private playBellNote(freq: number, duration: number, volume = 0.24, triggerBeat = false) {
    const ctx = this.ensureContext(false);
    if (!ctx || !this.masterGain) return;

    if (triggerBeat) {
      this.lastBeatTime = performance.now();
      this.beatStrength = 1.0;
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, now);

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.setValueAtTime(0.22, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration + 0.65);

    osc.connect(gain);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + duration + 0.72);
    harmonic.stop(now + duration + 0.72);
  }

  public startMusic() {
    if (this.isPlaying) return;
    const ctx = this.ensureContext(true);
    this.isPlaying = true;

    if (ctx && ctx.state !== 'running') {
      ctx
        .resume()
        .then(() => {
          if (this.isPlaying && this.timer === null) {
            this.scheduleNextNote();
          }
        })
        .catch(() => {
          if (this.isPlaying && this.timer === null) {
            this.scheduleNextNote();
          }
        });
      // 兜底：若部分浏览器 resume promise 延迟，短延时后启动调度
      window.setTimeout(() => {
        if (this.isPlaying && this.timer === null) {
          this.scheduleNextNote();
        }
      }, 180);
    } else {
      this.scheduleNextNote();
    }
  }

  private scheduleNextNote() {
    if (!this.isPlaying) return;
    const [freq, dur] = this.melody[this.noteIndex % this.melody.length];
    this.playBellNote(freq, dur, 0.24, true);
    // 每两拍配一个柔和低八度和声
    if (this.noteIndex % 2 === 0) {
      this.playBellNote(freq * 0.5, dur * 1.3, 0.1, false);
    }
    this.noteIndex = (this.noteIndex + 1) % this.melody.length;

    const pause = this.noteIndex === 0 ? 1050 : dur * 1000;
    this.timer = window.setTimeout(() => this.scheduleNextNote(), pause);
  }

  public stopMusic() {
    this.isPlaying = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  public toggleMusic(): boolean {
    if (this.isPlaying) {
      this.stopMusic();
      return false;
    }
    this.startMusic();
    return true;
  }

  // 手势与交互触发时的水晶星尘音效
  public playSparkle(type: SparkleSoundType) {
    const ctx = this.ensureContext(true);
    if (!ctx) return;

    const chords: Record<SparkleSoundType, number[]> = {
      bloom: [523.25, 659.25, 783.99, 1046.5],
      gather: [783.99, 659.25, 523.25],
      celebrate: [587.33, 739.99, 880.0, 1174.66],
      flip: [659.25, 987.77],
      close: [659.25, 493.88],
      theme: [523.25, 783.99, 1046.5],
    };

    chords[type].forEach((freq, idx) => {
      window.setTimeout(() => {
        this.playBellNote(freq, 0.26, 0.15, idx === 0);
      }, idx * 48);
    });
  }
}

export const audioEngine = new ChristmasAudioEngine();
