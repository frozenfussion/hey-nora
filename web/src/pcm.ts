// Shared by the audio render thread and browsers with only a main-thread audio callback.
export interface Command {
  pcm?: ArrayBuffer;
  sequence?: number;
  speed?: number;
  flush?: boolean;
  resetMic?: boolean;
}
export interface Notice {
  mic?: ArrayBuffer;
  drained?: number;
}

export class PCM {
  private packets: Int16Array[] = [];
  private position = 0;
  private speed = 1;
  private sequence = 0;
  private capture = new DataView(new ArrayBuffer(4800));
  private samples = 0;
  private readonly inputPerSample: number;
  private remaining: number;
  private sum = 0;
  constructor(
    sampleRate: number,
    private notify: (data: Notice) => void,
  ) {
    this.inputPerSample = sampleRate / 24000;
    this.remaining = this.inputPerSample;
  }

  command(data: Command) {
    if (data.pcm) {
      this.sequence = data.sequence!;
      this.packets.push(new Int16Array(data.pcm));
    }
    if (data.speed) this.speed = data.speed;
    if (data.flush) {
      this.packets.length = 0;
      this.position = 0;
    }
    if (data.resetMic) {
      this.samples = 0;
      this.sum = 0;
      this.remaining = this.inputPerSample;
    }
  }
  process(input: Float32Array | undefined, output: Float32Array) {
    // Integrate the native microphone samples over each 24 kHz time interval.
    // Keep fractional samples between callbacks (including 44.1 kHz devices).
    if (input)
      for (const value of input) {
        let width = 1;
        while (width > 1e-9) {
          const overlap = Math.min(this.remaining, width);
          this.sum += value * overlap;
          this.remaining -= overlap;
          width -= overlap;
          if (this.remaining < 1e-9) {
            const normalized = Math.max(-1, Math.min(1, this.sum / this.inputPerSample));
            this.capture.setInt16(2 * this.samples++, Math.round(normalized * 32767), true);
            this.sum = 0;
            this.remaining = this.inputPerSample;
            if (this.samples === 2400) {
              this.notify({ mic: this.capture.buffer as ArrayBuffer });
              this.capture = new DataView(new ArrayBuffer(4800));
              this.samples = 0;
            }
          }
        }
      }
    output.fill(0);
    for (let i = 0; i < output.length && this.packets.length; i++) {
      const packet = this.packets[0];
      const index = Math.floor(this.position);
      const a = packet[index],
        b = packet[index + 1] ?? this.packets[1]?.[0] ?? a;
      output[i] = (a + (b - a) * (this.position - index)) / 32768;
      this.position += this.speed / this.inputPerSample;
      if (this.position >= packet.length) {
        this.position -= packet.length;
        this.packets.shift();
        if (!this.packets.length) {
          this.position = 0;
          this.notify({ drained: this.sequence });
        }
      }
    }
  }
}
