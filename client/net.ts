/** One socket, JSON for words and binary for motion. Reconnects by itself and keeps the token in local storage. */
export type Msg = Record<string, any>;
export class Net {
  ws: WebSocket | null = null; onMsg: (m: Msg) => void = () => {}; onBin: (b: ArrayBuffer) => void = () => {}; onState: (up: boolean) => void = () => {}; up = false; ping = 0; stopped = false; private tries = 0; private timer = 0;
  constructor(private url: string) {}
  connect() {
    clearTimeout(this.timer); const ws = (this.ws = new WebSocket(this.url)); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.up = true; this.tries = 0; this.send({ t: 'hello', token: localStorage.getItem('knell.token') ?? undefined }); this.onState(true); };
    ws.onmessage = (e) => { if (typeof e.data === 'string') { const m = JSON.parse(e.data) as Msg; if (m.t === 'pong') { this.ping = this.ping ? this.ping * 0.7 + (performance.now() - m.c) * 0.3 : performance.now() - m.c; return; } if (m.t === 'welcome' && m.token) localStorage.setItem('knell.token', m.token); this.onMsg(m); } else this.onBin(e.data as ArrayBuffer); };
    ws.onclose = () => { if (this.ws !== ws) return; const was = this.up; this.up = false; if (was) this.onState(false); if (!this.stopped) this.timer = window.setTimeout(() => this.connect(), Math.min(5000, 400 * 1.7 ** this.tries++)); };
  }
  send(o: Msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  bin(b: ArrayBuffer) { if (this.ws?.readyState === 1) this.ws.send(b); }
  beat() { this.send({ t: 'ping', c: performance.now() }); }
}
