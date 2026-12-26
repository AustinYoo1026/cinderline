import RAPIER from "@dimforge/rapier3d-compat";
import { Room, type Client } from "@colyseus/core";
import { randomInt } from "node:crypto";
import { MATCH, NET } from "../../shared/src/config.js";
import { decodeInputs, encodeSnapshot, MSG, readCast } from "../../shared/src/protocol.js";
import { Game } from "./game.js";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I to misread
const code = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 16) : "") || "Player";

/** Public queue and private lobbies. A private lobby's room id is its join code. */
export class MatchRoom extends Room {
  maxClients = MATCH.maxPlayers;
  game!: Game; private host = ""; private isPrivate = false; private changed = true; private ticks = 0; private flagged = new Set<string>(); private loop?: ReturnType<typeof setInterval>;

  async onCreate(options: { private?: boolean; tickRate?: number } = {}) {
    await RAPIER.init();
    this.isPrivate = options.private === true;
    if (this.isPrivate) { this.roomId = code(); await this.setPrivate(true); }
    const rate = this.isPrivate && options.tickRate === NET.maxTickRate ? NET.maxTickRate : NET.tickRate;
    const quickBuy = Number(process.env.CINDERLINE_TEST_BUY_SECONDS); // set by the browser tests only
    this.game = new Game(RAPIER, rate, quickBuy > 0 ? quickBuy : undefined); this.setPatchRate(null); this.maxMessagesPerSecond = rate * 3;
    this.onMessageBytes(MSG.input, (client: Client, bytes: Uint8Array) => { const list = decodeInputs(bytes); if (list) this.game.receive(client.sessionId, list); });
    this.onMessage(MSG.agent, (client: Client, id: unknown) => { if (typeof id !== "string" || !this.game.match.pickAgent(client.sessionId, id)) client.send(MSG.refused, "That agent is taken"); this.changed = true; this.maybeStart(); });
    this.onMessage(MSG.buy, (client: Client, item: unknown) => { if (typeof item !== "string" || !this.game.buy(client.sessionId, item)) client.send(MSG.refused, "Cannot buy that"); this.changed = true; });
    this.onMessage(MSG.cast, (client: Client, raw: unknown) => { const c = readCast(raw); if (c) this.game.abilities.cast(client.sessionId, c); });
    this.onMessage(MSG.fetch, (client: Client) => { if (this.game.abilities.fetch(client.sessionId)) this.changed = true; });
    this.onMessage(MSG.start, (client: Client) => { if (client.sessionId !== this.host || !this.isPrivate) return; if (!this.game.match.start()) client.send(MSG.refused, "Everybody needs an agent first"); this.changed = true; });
    // Clients ask once their handlers are in place, so the answer cannot arrive too early.
    this.onMessage(MSG.hello, (client: Client) => { client.send(MSG.hello, { id: client.sessionId, code: this.isPrivate ? this.roomId : null, host: this.host, tickRate: this.game.rate }); this.changed = true; });
    // Steps follow real elapsed time. A plain interval rounds and drifts, which would slow the whole match down.
    let last = performance.now(), owed = 0;
    this.loop = setInterval(() => {
      const t = performance.now(); owed = Math.min(owed + (t - last) / 1000 * rate, rate / 4); last = t;
      while (owed >= 1) { owed--; this.step(); }
    }, 4);
  }
  onDispose() { clearInterval(this.loop); }
  /** Public matches begin once both sides have somebody and everyone has picked. */
  private maybeStart() {
    const all = [...this.game.match.players.values()];
    if (!this.isPrivate && all.some((p) => p.team === 0) && all.some((p) => p.team === 1)) this.game.match.start();
  }
  onJoin(client: Client, options: { name?: unknown; team?: unknown } = {}) {
    this.game.join(client.sessionId, cleanName(options.name), options.team === 0 || options.team === 1 ? options.team : undefined);
    this.host ||= client.sessionId; this.changed = true;
  }
  async onDrop(client: Client) { await this.allowReconnection(client, 30); }
  onReconnect() { this.changed = true; }
  onLeave(client: Client) {
    this.game.leave(client.sessionId);
    if (this.host === client.sessionId) this.host = this.clients.find((c) => c !== client)?.sessionId ?? "";
    this.changed = true;
  }
  private step() {
    const g = this.game, events = g.tick(); this.ticks++;
    if (events.length) { this.broadcast(MSG.events, events); this.changed = true; }
    if (g.shots.length) { this.broadcast(MSG.shot, g.shots); g.shots = []; }
    if (g.hits.length) { for (const h of g.hits) for (const c of this.clients) if (c.sessionId === h.by || c.sessionId === h.victim) c.send("hit", h); g.hits = []; this.changed = true; }
    if (this.ticks % Math.round(g.rate / NET.snapshotRate) === 0) for (const c of this.clients) if (g.actors.has(c.sessionId)) c.sendBytes(MSG.snapshot, encodeSnapshot(g.snapshotFor(c.sessionId)));
    const ab = g.abilities; if (g.dirty) { g.dirty = false; this.changed = true; }
    if (g.booms.length) { this.broadcast(MSG.booms, g.booms); g.booms = []; }
    if (this.ticks % Math.round(g.rate / NET.snapshotRate) === 0) {
      if (ab.changed || ab.entities.length) { ab.changed = false; this.broadcast(MSG.entities, ab.view()); }
      for (const c of this.clients) if (g.actors.has(c.sessionId)) { const s = { ...ab.status(c.sessionId), seen: ab.revealedTo(c.sessionId) }, busy = s.blind || s.concussed || s.revealed || s.seen.length; if (busy || this.flagged.has(c.sessionId)) c.send(MSG.status, s); if (busy) this.flagged.add(c.sessionId); else this.flagged.delete(c.sessionId); }
    }
    if (this.changed || this.ticks % g.rate === 0 || (g.match.action && this.ticks % 8 === 0)) { this.changed = false; for (const c of this.clients) if (g.actors.has(c.sessionId)) c.send(MSG.match, g.viewFor(c.sessionId)); }
  }
}
