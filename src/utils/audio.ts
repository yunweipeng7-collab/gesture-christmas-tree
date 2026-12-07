// Web Audio API 八音盒圣诞旋律、实时节拍脉冲与录屏音频流输出（零外部音频依赖）

export type SparkleSoundType = 'bloom' | 'gather' | 'celebrate' | 'flip' | 'close' | 'theme';

class ChristmasAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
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

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.95;

        // 柔和空间延迟营造水晶八音盒余韵
        const delay = this.ctx.createDelay();
        delay.delayTime.value = 0.22;
        const feedback = this.ctx.createGain();
        feedback.gain.value = 0.24;

        this.masterGain.connect(this.ctx.destination);
        this.masterGain.connect(delay);
        delay.connect(feedback);
        feedback.connect(delay);
        delay.connect(this.ctx.destination);

        // 同步输出给录屏 MediaRecorder 音轨
        if (typeof this.ctx.createMediaStreamDestination === 'function') {
          this.streamDest = this.ctx.createMediaStreamDestination();
          this.masterGain.connect(this.streamDest);
          delay.connect(this.streamDest);
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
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

  /** 获取八音盒音频流用于视频录制合轨 */
  public getAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.streamDest ? this.streamDest.stream : null;
  }

  private playBellNote(freq: number, duration: number, volume = 0.085, triggerBeat = false) {
    const ctx = this.ensureContext();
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
    harmonicGain.gain.setValueAtTime(0.18, now);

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
    this.ensureContext();
    this.isPlaying = true;
    this.scheduleNextNote();
  }

  private scheduleNextNote() {
    if (!this.isPlaying) return;
    const [freq, dur] = this.melody[this.noteIndex % this.melody.length];
    this.playBellNote(freq, dur, 0.072, true);
    // 每两拍配一个柔和低八度和声
    if (this.noteIndex % 2 === 0) {
      this.playBellNote(freq * 0.5, dur * 1.3, 0.032, false);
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
    const ctx = this.ensureContext();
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
        this.playBellNote(freq, 0.26, 0.048, idx === 0);
      }, idx * 48);
    });
  }
}

export const audioEngine = new ChristmasAudioEngine();
