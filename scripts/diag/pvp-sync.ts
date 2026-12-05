// Two PvpSync instances over an in-memory fake Realtime hub: both worlds must stay identical (hash) through a whole match.
import { World } from '../../src/combat/World';
import { PRESET_DECKS } from '../../src/data/cards';
import { Rng } from '../../src/core/rng';
const socks: FakeWS[] = [];
class FakeWS {
  readyState = 1; onopen: any; onmessage: any; onclose: any; topic = '';
  constructor(_u: string) { socks.push(this); setTimeout(() => this.onopen?.(), 5); }
  send(s: string) {
    const d = JSON.parse(s);
    if (d.event === 'phx_join') { this.topic = d.topic; setTimeout(() => this.onmessage?.({ data: JSON.stringify({ event: 'phx_reply', payload: { status: 'ok' } }) }), 5); }
    else if (d.event === 'broadcast') for (const o of socks) if (o !== this && o.topic === d.topic) setTimeout(() => o.onmessage?.({ data: s }), 40 + Math.random() * 60);
  }
  close() {}
}
(globalThis as any).WebSocket = FakeWS;
(globalThis as any).window = globalThis;
const { PvpSync } = await import('../../src/core/pvp');
const mk = () => new World({ decks: [PRESET_DECKS[0].cards, PRESET_DECKS[1].cards], levels: [{}, {}], seed: 777 });
const wa = mk(), wb = mk();
const a = new PvpSync(wa, 0, 'm1'), b = new PvpSync(wb, 1, 'm1');
const rng = new Rng(5);
const DT = 1 / 60;
let t = 0;
const t0 = Date.now();
while (Date.now() - t0 < 90000 && !(wa.phase === 'ended' && wb.phase === 'ended')) {
  // ~1 virtual ms-free loop: advance 1 tick each if allowed, give timers/messages a chance
  for (let i = 0; i < 4; i++) {
    if (wa.phase !== 'ended') a.step(DT);
    if (wb.phase !== 'ended') b.step(DT);
  }
  t++;
  if (t % 40 === 0) {
    const s = rng.next() < 0.5 ? a : b, w = s === a ? wa : wb, side = s.me;
    const slot = rng.int(0, 3);
    const id = w.sides[side].deck.hand[slot];
    if (id) s.submit([0, slot, rng.range(2, 8), side === 0 ? rng.range(18, 28) : rng.range(2, 12), id]);
  }
  if (t % 3 === 0) await new Promise((r) => setTimeout(r, 1));
}
const sig = (w: World) => w.units.map((u) => `${u.id}:${u.x.toFixed(3)},${u.y.toFixed(3)},${Math.round(u.hp)}`).join('|');
console.log('time', wa.time.toFixed(1), wb.time.toFixed(1), 'ended', wa.phase, wb.phase, 'desync', a.desync, b.desync, 'same', sig(wa) === sig(wb), 'units', wa.units.length, 'winner', wa.result?.winner, wb.result?.winner);
process.exit(sig(wa) === sig(wb) && !a.desync && !b.desync ? 0 : 1);
