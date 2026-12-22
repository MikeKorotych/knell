/** Contact sheets for /lab.html: `(await import('/tools/stage.ts')).cast(['king:3:0.5', …], { zoom: 1.4 })` */
interface Opt { asp?: number; w?: number; cols?: number; dx?: number; dz?: number; y?: number; pitch?: number; zoom?: number; vy?: number; n?: number; q?: string }
/* eslint-disable @typescript-eslint/no-explicit-any */
const L = () => (window as any).lab;
function board(n: number, o: Opt, shot: (i: number) => string) {
  const cv = L().e.r.domElement as HTMLCanvasElement, asp = o.asp ?? 1.9, W = o.w ?? 1200, cols = o.cols ?? 1, cw = W / cols, H = cw / asp, s = document.createElement('canvas'); s.width = W; s.height = H * Math.ceil(n / cols);
  const g = s.getContext('2d')!, z = o.zoom ?? 1; let sw = cv.width / z, sh = sw / asp; if (sh > cv.height) { sh = cv.height; sw = sh * asp; } const sx = (cv.width - sw) / 2, sy = (cv.height - sh) * (o.vy ?? 0.5);
  for (let i = 0; i < n; i++) { const t = shot(i); g.drawImage(cv, sx, sy, sw, sh, (i % cols) * cw, Math.floor(i / cols) * H, cw, H); g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(t.slice(0, 70), (i % cols) * cw + 8, Math.floor(i / cols) * H + 18); }
  let im = document.getElementById('sheet') as HTMLCanvasElement | null; if (!im) { im = document.createElement('canvas'); im.id = 'sheet'; document.body.append(im); }
  im.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:auto;z-index:99;background:#000'; im.width = s.width; im.height = s.height; im.getContext('2d')!.drawImage(s, 0, 0);
}
/** rows of posed actors, `kind:act:t:ex:speed:tier` separated by commas */
export function cast(rows: string[], o: Opt = {}) {
  const l = L(), r = l.r; l.cam.x = r.cx + (o.dx ?? 0); l.cam.z = r.cz + (o.dz ?? 5); l.cam.y = o.y ?? 0; l.cam.pitch = o.pitch ?? -0.05; l.look(r.cx + (o.dx ?? 0), r.cz - 20);
  board(rows.length, o, (i) => { l.setActors(rows[i], o.q ?? 'dist=2.6&gap=1.5&turn=0.35'); for (let k = 0; k < (o.n ?? 40); k++) l.frame(1 / 60); return rows[i]; });
}
/** one attack of one monster, frame by frame */
export function strip(kind: string, act: number, times: number[], o: Opt = {}) { cast(times.map((t) => `${kind}:${act}:${t}`), { cols: 4, asp: 1.15, zoom: 1.9, ...o }); }
export function rooms(list: [string, number][], o: Opt = {}) { const l = L(); board(list.length, { cols: 2, ...o }, (i) => { const [type, c] = list[i], r = l.d.rooms.find((q: any) => q.type === type) ?? l.d.rooms[0]; l.cam.x = (c & 1 ? r.x1 - 0.4 : r.x0 + 1.1) * 2; l.cam.z = (c & 2 ? r.z1 - 0.4 : r.z0 + 1.1) * 2; l.look(r.cx, r.cz); l.cam.pitch = o.pitch ?? -0.06; l.cam.y = o.y ?? 0; for (let k = 0; k < 26; k++) l.frame(1 / 60); return type; }); }
