import { PCM } from './pcm';
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  port: MessagePort;
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

class NoraProcessor extends AudioWorkletProcessor {
  private pcm = new PCM(sampleRate, (data) => this.port.postMessage(data, data.mic ? [data.mic] : []));
  constructor() {
    super();
    this.port.onmessage = ({ data }) => this.pcm.command(data);
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    this.pcm.process(inputs[0]?.[0], outputs[0][0]);
    return true;
  }
}
registerProcessor('nora-pcm', NoraProcessor);
