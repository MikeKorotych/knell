/** A player without a screen: the real protocol over a real socket. */
import WebSocket from 'ws';
import { decodeSnap, encodeInputs, Snap } from '../sim/wire';

export type Any = Record<string, any>;
export class Client {
  ws: WebSocket; msgs: Any[] = []; snaps: Snap[] = []; private wake: (() => void)[] = []; seq = 0;
  constructor(port: number, token?: string) {
    this.ws = new WebSocket(`ws://localhost:${port}/ws`); this.ws.binaryType = 'arraybuffer';
    this.ws.on('open', () => this.send({ t: 'hello', token }));
    this.ws.on('message', (d: ArrayBuffer, bin: boolean) => { if (bin) this.snaps.push(decodeSnap(d)); else this.msgs.push(JSON.parse(Buffer.from(d).toString('utf8')) as Any); for (const w of this.wake.splice(0)) w(); });
  }
  send(o: object) { this.ws.send(JSON.stringify(o)); }
  async until<T>(f: () => T | undefined | false, ms = 4000): Promise<T> { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) throw new Error('timeout; last messages: ' + JSON.stringify(this.msgs.slice(-3)).slice(0, 400)); await new Promise<void>((r) => { this.wake.push(r); setTimeout(r, 50); }); } }
  msg(t: string) { return this.until(() => this.msgs.find((m) => m.t === t)); }
  walk(n: number, mz = -1, b = 0, yaw = 0) { const rt = this.snaps[this.snaps.length - 1]?.time ?? 0; this.ws.send(encodeInputs(Array.from({ length: n }, () => ({ seq: ++this.seq, b, yaw, pitch: 0, mx: 0, mz, rt })))); }
}
