import { render } from './synth';
const me = self as unknown as { onmessage: (e: MessageEvent<{ names: string[]; sr: number }>) => void; postMessage(m: unknown, t?: Transferable[]): void };
me.onmessage = (e) => { for (const n of e.data.names) { const l = render(n, e.data.sr); me.postMessage({ n, l }, l.map((a) => a.buffer as ArrayBuffer)); } me.postMessage('done'); };
