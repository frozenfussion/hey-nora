import workletUrl from './worklet.ts?worker&url';
import { PCM, type Command, type Notice } from './pcm';

export class VoiceAudio {
  private ctx?: AudioContext;
  private node?: AudioNode;
  private command?: (data: Command) => void;
  private setup?: Promise<void>;
  private stream?: MediaStream;
  private source?: MediaStreamAudioSourceNode;
  private analyser?: AnalyserNode;
  private frequencies = new Uint8Array(256);
  private wave = new Uint8Array(512);
  private sent = 0;
  speed = 1;
  constructor(
    private send: (audio: string) => void,
    private drained: () => void,
  ) {}

  async init() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const ctx = this.ctx;
      this.setup = this.prepare(ctx).catch((error) => {
        void ctx.close();
        this.ctx = undefined;
        throw error;
      });
    }
    await Promise.all([this.ctx.resume(), this.setup]);
  }

  private async prepare(ctx: AudioContext) {
    const notice = (data: Notice) => {
      if (data.mic && this.stream) this.send(btoa(String.fromCharCode(...new Uint8Array(data.mic))));
      if (data.drained === this.sent) this.drained();
    };
    let timer: number | undefined;
    try {
      await Promise.race([
        ctx.audioWorklet.addModule(workletUrl),
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(() => reject(Error('Audio worklet unavailable')), 2000);
        }),
      ]);
      const node = new AudioWorkletNode(ctx, 'nora-pcm', { outputChannelCount: [1] });
      node.port.onmessage = ({ data }) => notice(data);
      this.node = node;
      this.command = (data) => node.port.postMessage(data, data.pcm ? [data.pcm] : []);
    } catch {
      const pcm = new PCM(ctx.sampleRate, notice);
      const node = ctx.createScriptProcessor(1024, 1, 1);
      node.onaudioprocess = (event) =>
        pcm.process(
          this.stream ? event.inputBuffer.getChannelData(0) : undefined,
          event.outputBuffer.getChannelData(0),
        );
      this.node = node;
      this.command = (data) => pcm.command(data);
    } finally {
      clearTimeout(timer);
    }
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = ctx.sampleRate >= 36000 ? 1024 : 512;
    this.node.connect(this.analyser).connect(ctx.destination);
    this.setSpeed(this.speed);
  }

  setSpeed(value: number) {
    this.speed = value;
    this.command?.({ speed: value });
  }

  get listening() {
    return !!this.stream;
  }
  async listen() {
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error('Open Nora on localhost or trusted HTTPS to use the mic.');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    try {
      this.source = this.ctx!.createMediaStreamSource(stream);
      this.source.connect(this.node!);
      this.stream = stream;
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
  }

  mute() {
    this.source?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    this.command?.({ resetMic: true });
  }

  play(base64: string) {
    const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
    if (bytes.length < 2 || bytes.length % 2) return;
    this.sent++;
    this.command?.({ pcm: bytes.buffer, sequence: this.sent });
  }

  flush() {
    this.sent++;
    this.command?.({ flush: true });
  }

  /** Audio engine state for diagnostics: running, suspended or closed. */
  get engineState() {
    return this.ctx?.state ?? 'none';
  }

  /** Loudness (RMS, 0..1) of what Nora is playing right now. */
  outputLevel() {
    if (!this.analyser) return 0;
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    return Math.sqrt(sum / buf.length);
  }

  mouth() {
    if (!this.analyser) return [0, 0, 0, 0, 0];
    this.analyser.getByteTimeDomainData(this.wave);
    let energy = 0;
    for (const v of this.wave) energy += ((v - 128) / 128) ** 2;
    const opening = Math.min(1, Math.sqrt(energy / this.wave.length) * 6);
    this.analyser.getByteFrequencyData(this.frequencies);
    const band = (low: number, high: number) => {
      let sum = 0;
      for (let i = low; i < high; i++) sum += this.frequencies[i] ** 2;
      return sum / (high - low);
    };
    // Relative formant-band energy differentiates open, front and rounded vowels.
    const weights = [band(12, 22), band(32, 47), band(4, 10), band(48, 68), band(9, 15)];
    const total = weights.reduce((a, b) => a + b, 1);
    return weights.map((w) => Math.min(1, (1.6 * opening * w) / total));
  }
}
