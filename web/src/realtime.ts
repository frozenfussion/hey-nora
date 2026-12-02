interface RealtimeEvent {
  type: string;
  session?: { voices_available?: string[] };
  response?: { id: string; status: string };
  item?: { id: string; role: string; content?: { type: string; text?: string }[] };
  response_id?: string;
  item_id?: string;
  delta?: string;
  transcript?: string;
  error?: { code: string };
}
export class Realtime {
  private ws?: WebSocket;
  private opening?: Promise<void>;
  private ready = false;
  private recycling = false;
  constructor(
    private instructions: () => string,
    private event: (e: RealtimeEvent) => void,
    private disconnected: (message: string) => void,
  ) {}

  get connected() {
    return this.ready;
  }

  connect() {
    if (this.ready) return Promise.resolve();
    if (this.opening) return this.opening;
    const ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/v1/realtime',
      'heynora.v1',
    );
    this.ws = ws;
    this.opening = new Promise<void>((resolve, reject) => {
      let cause = '';
      const timeout = window.setTimeout(() => {
        cause = 'Nora’s voice server took too long to answer.';
        ws.close();
      }, 45000);
      ws.onmessage = async ({ data }) => {
        if (this.recycling) return;
        const e: RealtimeEvent = JSON.parse(data);
        if (e.type === 'session.created') {
          try {
            const available = e.session?.voices_available ?? [];
            let voice: string | undefined;
            if (available.includes('maeve')) voice = 'maeve';
            else {
              const r = await fetch('/voice');
              if (!r.ok || !(await r.json()).loaded)
                throw Error('Maeve is unavailable. Select Maeve in the voice server and try again.');
            }
            if (ws.readyState === WebSocket.OPEN)
              ws.send(
                JSON.stringify({
                  type: 'session.update',
                  session: {
                    voice,
                    instructions: this.instructions(),
                    turn_detection: { type: 'server_vad' },
                  },
                }),
              );
          } catch (err) {
            cause = (err as Error).message;
            ws.close();
          }
        } else if (e.type === 'session.updated' && !cause) {
          clearTimeout(timeout);
          this.ready = true;
          resolve();
        } else if (e.type === 'error' && !this.ready) {
          cause = 'Nora could not start the Maeve voice session.';
          ws.close();
        } else this.event(e);
      };
      ws.onclose = ({ code }) => {
        clearTimeout(timeout);
        const message =
          code === 4409
            ? 'Nora is already talking in another tab'
            : cause || 'Voice connection closed. Tap the mic or send a message to reconnect.';
        this.ready = false;
        this.opening = undefined;
        this.ws = undefined;
        if (!this.recycling) this.disconnected(message);
        reject(Error(message));
      };
    });
    return this.opening;
  }
  send(type: string, fields: Record<string, unknown> = {}) {
    if (this.ready && this.ws?.readyState === WebSocket.OPEN)
      this.ws.send(JSON.stringify({ type, ...fields }));
  }
  async release() {
    const ws = this.ws;
    if (!ws) return;
    this.recycling = true;
    try {
      await new Promise<void>((resolve) => {
        ws.addEventListener('close', () => resolve(), { once: true });
        ws.close();
      });
    } finally {
      this.recycling = false;
    }
  }
  update() {
    this.send('session.update', { session: { instructions: this.instructions() } });
  }
  close() {
    this.ws?.close();
  }
}
