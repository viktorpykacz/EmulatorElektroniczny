class BuzzerAudioEngine {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private muted = false;
  private activeFreq = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopTone();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateTone(frequencyHz: number): void {
    if (this.muted || frequencyHz <= 20) {
      this.stopTone();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.osc || !this.gain) {
      this.osc = ctx.createOscillator();
      this.gain = ctx.createGain();
      this.osc.type = 'square';
      this.osc.frequency.setValueAtTime(frequencyHz, ctx.currentTime);
      this.gain.gain.setValueAtTime(0.06, ctx.currentTime);
      this.osc.connect(this.gain);
      this.gain.connect(ctx.destination);
      this.osc.start();
      this.activeFreq = frequencyHz;
    } else if (Math.abs(this.activeFreq - frequencyHz) > 1) {
      this.osc.frequency.setValueAtTime(frequencyHz, ctx.currentTime);
      this.activeFreq = frequencyHz;
    }
  }

  public stopTone(): void {
    if (this.osc) {
      try {
        this.osc.stop();
        this.osc.disconnect();
      } catch {
        // Ignore already stopped oscillator
      }
      this.osc = null;
    }
    if (this.gain) {
      try {
        this.gain.disconnect();
      } catch {
        // Ignore
      }
      this.gain = null;
    }
    this.activeFreq = 0;
  }
}

export const audioEngine = new BuzzerAudioEngine();
