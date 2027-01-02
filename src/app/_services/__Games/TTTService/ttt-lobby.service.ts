import { Injectable, OnDestroy, computed, effect, inject, signal } from '@angular/core'; // v21 work: signal/computed/inject for all lobby state
import { Subject, Subscription } from 'rxjs';
import { ChatService } from 'src/app/_services/__Utils/ChatService/chat.service';
import { TicTacToeEngine } from '../../../_engines/tictactoe.engine';

// ============================================================
// TYPES
// ============================================================

export type TttSymbol     = 'X' | 'O';
export type TttGameStatus = 'OPEN' | 'PLAYING' | 'FINISHED';
export type TttPhase      = 'NICKNAME' | 'LOBBY' | 'WAITING' | 'PLAYING';

/** One entry of the game pool, rebuilt from ANNOUNCE packets. */
export interface TttGame {
  id:         string;      // unique game / session id (the "room" of the v1 protocol)
  host:       string;      // clientId of the creator (referee of the game)
  hostNick:   string;
  hostSymbol: TttSymbol;
  guest:      string;      // clientId of the opponent, '' while the seat is open
  guestNick:  string;
  status:     TttGameStatus;
  lastSeen:   number;      // local epoch ms of the last ANNOUNCE (used for expiry)
}

export interface WasmTicTacToeInstance {
  reset(): void;
  board_state(): Int8Array;
  current_turn(): number;
  winner(): number;
  is_draw(): boolean;
  move_count(): number;
  make_move(index: number, player: number): boolean;
  best_move(aiPlayer: number): number;
  play_ai_move(aiPlayer: number): number;
  free?(): void;
}

interface WasmEngineModule {
  default: (
    input?: RequestInfo | URL | Response | BufferSource | WebAssembly.Module
  ) => Promise<unknown>;
  TicTacToeWasmEngine: new () => WasmTicTacToeInstance;
}

export interface WasmTttSnapshot {
  board: number[];       // length 9: 1 = X, -1 = O, 0 = empty
  currentTurn: number;   // 1 = X, -1 = O
  winner: number;        // 1 = X, -1 = O, 0 = none
  isDraw: boolean;
  moveCount: number;
  lastAiMove: number;    // -1 if none applied on this turn
}

export interface WasmAutoplayStep {
  moveIndex: number;
  square: number;        // 0..8, -1 if no move
  symbol: TttSymbol;
  snapshot: WasmTttSnapshot;
}

type TttAction =
  | 'LOBBY_REQ' | 'ANNOUNCE' | 'JOIN' | 'FULL'
  | 'MOVE' | 'REMATCH' | 'PING' | 'LEAVE' | 'CLOSE';

const ACTIONS: readonly TttAction[] = [
  'LOBBY_REQ', 'ANNOUNCE', 'JOIN', 'FULL', 'MOVE', 'REMATCH', 'PING', 'LEAVE', 'CLOSE'
];

interface TttPacket {
  action: TttAction;
  from:   string;
  kv:     Record<string, string>;
}

// ============================================================
// CONSTANTS
// ============================================================

const PROTOCOL        = 'TTT|v2|';
const HEARTBEAT_MS    = 8000;    // host re-announces / guest pings
const SWEEP_MS        = 3000;    // expiry check cadence
const TTL_MS          = 25000;   // silence longer than this = peer is gone
const JOIN_TIMEOUT_MS = 4000;    // how long a JOIN waits for the host's answer
const NICK_KEY        = 'ttt-nickname';
const NICK_MAX        = 16;

const WASM_JS_URL     = 'assets/wasm/rust-wasm/wasm_engine.js';
const WASM_BINARY_URL = 'assets/wasm/rust-wasm/wasm_engine_bg.wasm';

function suggestNick(): string {
  return 'Player-' + (1000 + Math.floor(Math.random() * 9000));
}

function symbolToWasmPlayer(symbol: TttSymbol): number {
  return symbol === 'X' ? 1 : -1;
}

@Injectable({ providedIn: 'root' })
export class TttLobbyService implements OnDestroy {

  private readonly chat   = inject(ChatService);
  private readonly engine = inject(TicTacToeEngine);

  /** Unique per browser tab. */
  readonly clientId = 'ttt-' + Math.random().toString(36).substring(2, 9);

  private readonly suggestedNick = suggestNick();

  // ============================================================
  // v21 work: REACTIVE STATE
  // ============================================================
  readonly nickname            = signal<string>(this.loadNick());
  readonly games               = signal<TttGame[]>([]);
  readonly current             = signal<TttGame | null>(null);
  readonly notice              = signal<string>('');
  readonly joining             = signal<boolean>(false);
  readonly rematchPending      = signal<boolean>(false);
  readonly rematchOffer        = signal<boolean>(false);
  readonly wasmReady           = signal<boolean>(false);

  // WASM autoplay reactive state
  readonly wasmAutoplayRunning = signal<boolean>(false);
  readonly wasmAutoplayBoard   = signal<number[]>(Array(9).fill(0));
  readonly wasmAutoplayWinner  = signal<number>(0);        // 1 = X, -1 = O, 0 = none
  readonly wasmAutoplayDraw    = signal<boolean>(false);

  readonly hasNickname = computed(() => this.nickname().trim().length > 0);
  readonly isSuggestedNick = computed(() => this.nickname() === this.suggestedNick);

  readonly phase = computed<TttPhase>(() => {
    const g = this.current();
    if (!g) return this.hasNickname() ? 'LOBBY' : 'NICKNAME';
    return g.guest ? 'PLAYING' : 'WAITING';
  });

  readonly isHost = computed(() => this.current()?.host === this.clientId);

  readonly mySymbol = computed<TttSymbol>(() => {
    const g = this.current();
    if (!g) return 'X';
    return g.host === this.clientId ? g.hostSymbol : this.otherSymbol(g.hostSymbol);
  });

  readonly opponentNick = computed(() => {
    const g = this.current();
    if (!g) return '';
    return g.host === this.clientId ? g.guestNick : g.hostNick;
  });

  readonly lobbyGames = computed(() => {
    const rank: Record<TttGameStatus, number> = { OPEN: 0, PLAYING: 1, FINISHED: 2 };
    return [...this.games()].sort(
      (a, b) => rank[a.status] - rank[b.status] || a.hostNick.localeCompare(b.hostNick)
    );
  });

  readonly moveReceived = new Subject<{ symbol: TttSymbol; square: number }>();
  readonly boardReset   = new Subject<void>();

  // ── internals ────────────────────────────────────────────────────────────
  private activeSession  = false;
  private chatSub?:        Subscription;
  private heartbeatTimer?: ReturnType<typeof setInterval>;
  private sweepTimer?:     ReturnType<typeof setInterval>;
  private joinTimer?:      ReturnType<typeof setTimeout>;
  private pendingJoinId  = '';
  private guestLastSeen  = 0;

  // ── Rust Wasm offline AI & autoplay state ────────────────────────────────
  private wasmModulePromise?: Promise<WasmEngineModule>;
  private wasmEngine?:        WasmTicTacToeInstance;
  private autoplayTimer?:     ReturnType<typeof setTimeout>;
  private autoplayToken     = 0;

  constructor() {
    effect(() => {
      const errMsg = this.chat.connectionError();
      if (this.activeSession && errMsg) {
        this.notice.set(errMsg);
      }
    });
  }

  // ============================================================
  // LIFECYCLE
  // ============================================================

  start(): void {
    this.activeSession = true;

    const initialErr = this.chat.connectionError();
    if (initialErr) {
      this.notice.set(initialErr);
    }

    if (this.chatSub) return;

    try {
      this.chatSub = this.chat.onNewMessage.subscribe({
        next: (raw: unknown) => this.onRaw(raw),
        error: (err: unknown) => {
          console.error('[TttLobbyService] Chat stream error:', err);
          this.notice.set('Online chat stream encountered an error.');
        }
      });

      this.heartbeatTimer = setInterval(() => this.safeTick(() => this.heartbeat()), HEARTBEAT_MS);
      this.sweepTimer     = setInterval(() => this.safeTick(() => this.sweep()), SWEEP_MS);
      this.send('LOBBY_REQ', {});
    } catch (err: any) {
      console.error('[TttLobbyService] start() error:', err);
      this.notice.set(
        `Could not start online lobby${err?.message ? `: ${err.message}` : ''}.`
      );
    }
  }

  stop(): void {
    this.activeSession = false;
    try {
      this.leaveGame(false);
    } catch (err) {
      console.error('[TttLobbyService] leaveGame during stop() failed:', err);
    }
    this.chatSub?.unsubscribe();
    this.chatSub = undefined;
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = undefined; }
    if (this.sweepTimer)     { clearInterval(this.sweepTimer);     this.sweepTimer     = undefined; }
    this.stopWasmAutoplay();
    this.disposeWasmEngine();
    this.games.set([]);
  }

  ngOnDestroy(): void {
    this.stop();
  }

  // ============================================================
  // RUST WASM ENGINE (Manual Human vs. AI + AI Autoplay)
  // ============================================================

  async loadWasmModule(): Promise<WasmEngineModule> {
    if (!this.wasmModulePromise) {
      this.wasmModulePromise = (async () => {
        const jsUrl = new URL(WASM_JS_URL, document.baseURI).href;
        const wasmUrl = new URL(WASM_BINARY_URL, document.baseURI).href;
        const mod = (await import(/* @vite-ignore */ jsUrl)) as WasmEngineModule; //
        await mod.default(wasmUrl);
        this.wasmReady.set(true);
        return mod;
      })().catch((err) => {
        this.wasmModulePromise = undefined;
        this.wasmReady.set(false);
        throw err;
      });
    }
    return this.wasmModulePromise;
  }

  async initWasmGame(): Promise<WasmTttSnapshot> {
    if (!this.wasmEngine) {
      const mod = await this.loadWasmModule();
      this.wasmEngine = new mod.TicTacToeWasmEngine();
    } else {
      this.wasmEngine.reset();
    }
    const snap = this.wasmSnapshot(-1);
    this.syncAutoplaySignals(snap, false);
    return snap;
  }

  /**
   * Preserved manual mode: applies the human move and, if the game is still active,
   * lets the Wasm minimax solver play the AI response.
   */
  async playWasmHumanAndAiTurn(
    index: number,
    humanSymbol: TttSymbol = 'X',
    aiSymbol: TttSymbol = 'O'
  ): Promise<{ accepted: boolean; snapshot: WasmTttSnapshot }> {
    this.stopWasmAutoplay();
    const engine = await this.ensureWasmEngine();
    const humanPlayer = symbolToWasmPlayer(humanSymbol);
    const aiPlayer = symbolToWasmPlayer(aiSymbol);
    const accepted = engine.make_move(index, humanPlayer);

    let lastAiMove = -1;
    if (accepted && engine.winner() === 0 && !engine.is_draw()) {
      lastAiMove = engine.play_ai_move(aiPlayer);
    }

    return { accepted, snapshot: this.wasmSnapshot(lastAiMove) };
  }

  async getBestWasmMove(aiSymbol: TttSymbol = 'O'): Promise<number> {
    const engine = await this.ensureWasmEngine();
    return engine.best_move(symbolToWasmPlayer(aiSymbol));
  }

  /** Stops any running Wasm autoplay loop without affecting manual mode. */
  stopWasmAutoplay(): void {
    this.autoplayToken++;
    if (this.autoplayTimer) {
      clearTimeout(this.autoplayTimer);
      this.autoplayTimer = undefined;
    }
    this.wasmAutoplayRunning.set(false);
  }

  /** Clears autoplay signals without tearing down the loaded WASM instance. */
  resetWasmAutoplayState(): void {
    this.stopWasmAutoplay();
    this.wasmAutoplayBoard.set(Array(9).fill(0));
    this.wasmAutoplayWinner.set(0);
    this.wasmAutoplayDraw.set(false);
  }

  /** Advances a single Wasm AI move for whichever side currently has `current_turn()`. */
  async stepWasmAutoplay(syncEngineBoard = true): Promise<WasmAutoplayStep | null> {
    const wasm = await this.ensureWasmEngine();
    if (wasm.winner() !== 0 || wasm.is_draw()) {
      return null;
    }

    const turn = wasm.current_turn(); // 1 = X, -1 = O
    const symbol: TttSymbol = turn === 1 ? 'X' : 'O';
    const square = wasm.play_ai_move(turn);
    const snapshot = this.wasmSnapshot(square);

    this.syncAutoplaySignals(snapshot, syncEngineBoard);
    if (square >= 0 && square <= 8) {
      this.moveReceived.next({ symbol, square });
    }

    return {
      moveIndex: snapshot.moveCount,
      square,
      symbol,
      snapshot,
    };
  }

  /**
   * Runs Wasm AI vs. AI autoplay step-by-step.
   * - `delayMs`: pause between moves for UI animation (0 = instant full match).
   * - `resetBoard`: reset WASM and Angular boards before starting.
   * - `syncEngineBoard`: mirror board/winner/isDraw directly into `TicTacToeEngine`.
   * - `broadcastOnline`: optionally send moves over Socket.io (keep false for offline).
   */
  async startWasmAutoplay(
    options: {
      delayMs?: number;
      resetBoard?: boolean;
      syncEngineBoard?: boolean;
      broadcastOnline?: boolean;
    } = {}
  ): Promise<WasmTttSnapshot> {
    const delayMs         = options.delayMs ?? 350;
    const resetBoard      = options.resetBoard ?? true;
    const syncEngineBoard = options.syncEngineBoard ?? true;
    const broadcastOnline = options.broadcastOnline ?? false;

    this.stopWasmAutoplay();
    const token = this.autoplayToken;
    this.wasmAutoplayRunning.set(true);

    if (resetBoard) {
      await this.initWasmGame();
      if (token !== this.autoplayToken) {
        return this.wasmSnapshot(-1);
      }
      const emptySnap = this.wasmSnapshot(-1);
      this.syncAutoplaySignals(emptySnap, syncEngineBoard);
      this.boardReset.next();
    }

    const runStep = async (): Promise<WasmTttSnapshot> => {
      if (token !== this.autoplayToken) {
        return this.wasmSnapshot(-1);
      }

      const step = await this.stepWasmAutoplay(syncEngineBoard);
      if (!step || token !== this.autoplayToken) {
        this.wasmAutoplayRunning.set(false);
        return this.wasmSnapshot(-1);
      }

      if (broadcastOnline && step.square >= 0) {
        this.sendMove(step.symbol, step.square);
      }

      const { winner, isDraw, moveCount } = step.snapshot;
      if (winner !== 0 || isDraw || moveCount >= 9) {
        this.wasmAutoplayRunning.set(false);
        return step.snapshot;
      }

      if (delayMs <= 0) {
        return runStep();
      }

      return new Promise<WasmTttSnapshot>((resolve) => {
        this.autoplayTimer = setTimeout(() => {
          if (token !== this.autoplayToken) {
            this.wasmAutoplayRunning.set(false);
            resolve(this.wasmSnapshot(-1));
            return;
          }
          void runStep().then(resolve);
        }, delayMs);
      });
    };

    return runStep();
  }

  disposeWasmEngine(): void {
    this.resetWasmAutoplayState();
    this.wasmEngine?.free?.();
    this.wasmEngine = undefined;
  }

  private async ensureWasmEngine(): Promise<WasmTicTacToeInstance> {
    if (!this.wasmEngine) {
      const mod = await this.loadWasmModule();
      this.wasmEngine = new mod.TicTacToeWasmEngine();
    }
    return this.wasmEngine;
  }

  private syncAutoplaySignals(snap: WasmTttSnapshot, syncEngineBoard: boolean): void {
    this.wasmAutoplayBoard.set(snap.board);
    this.wasmAutoplayWinner.set(snap.winner);
    this.wasmAutoplayDraw.set(snap.isDraw);

    if (syncEngineBoard) {
      this.engine.applyWasmSnapshot(
        snap.board,
        snap.winner,
        snap.isDraw,
        snap.moveCount
      );
    }
  }

  private wasmSnapshot(lastAiMove: number): WasmTttSnapshot {
    const engine = this.wasmEngine;
    if (!engine) {
      return {
        board: Array(9).fill(0),
        currentTurn: 1,
        winner: 0,
        isDraw: false,
        moveCount: 0,
        lastAiMove: -1,
      };
    }

    return {
      board: Array.from(engine.board_state()),
      currentTurn: engine.current_turn(),
      winner: engine.winner(),
      isDraw: engine.is_draw(),
      moveCount: engine.move_count(),
      lastAiMove,
    };
  }

  // ============================================================
  // PUBLIC ACTIONS (called from the component)
  // ============================================================

  setNickname(raw: string): void {
    // eslint-disable-next-line no-control-regex
    const clean = raw.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, NICK_MAX);
    this.nickname.set(clean);
    try { localStorage.setItem(NICK_KEY, clean.trim()); } catch { /* storage unavailable */ }
  }

  restoreSuggestedIfEmpty(): void {
    if (!this.hasNickname()) this.nickname.set(this.suggestedNick);
  }

  clearNotice(): void { this.notice.set(''); }

  createGame(symbol: TttSymbol): void {
    const nick = this.nickname().trim();
    if (!nick || this.current() || this.joining()) return;

    const game: TttGame = {
      id:         'g-' + Math.random().toString(36).substring(2, 8),
      host:       this.clientId,
      hostNick:   nick,
      hostSymbol: symbol,
      guest:      '',
      guestNick:  '',
      status:     'OPEN',
      lastSeen:   Date.now()
    };
    this.notice.set('');
    this.resetRematch();
    this.current.set(game);
    this.boardReset.next();
    if (!this.announce()) {
      this.notice.set('Game created locally, but sending to the lobby failed. Check server connection.');
    }
  }

  joinGame(id: string): void {
    const nick = this.nickname().trim();
    if (!nick || this.current() || this.joining()) return;

    this.notice.set('');
    this.pendingJoinId = id;
    this.joining.set(true);

    const sent = this.send('JOIN', { room: id, nick });
    if (!sent) {
      this.cancelJoin();
      this.notice.set('Could not send join request. Check your online connection.');
      return;
    }

    this.joinTimer = setTimeout(() => {
      if (this.pendingJoinId !== id) return;
      this.pendingJoinId = '';
      this.joining.set(false);
      this.notice.set('The host did not answer. That game may have closed.');
    }, JOIN_TIMEOUT_MS);
  }

  leaveGame(emitReset = true): void {
    const g = this.current();
    if (g) {
      if (g.host === this.clientId) {
        this.send('CLOSE', { room: g.id });
        this.removeGame(g.id);
      } else {
        this.send('LEAVE', { room: g.id });
      }
    }
    this.current.set(null);
    this.resetRematch();
    this.cancelJoin();
    if (emitReset) this.boardReset.next();
  }

  sendMove(symbol: TttSymbol, square: number): boolean {
    const g = this.current();
    if (!g || !g.guest) return false;
    const ok = this.send('MOVE', { room: g.id, symbol, square });
    if (!ok) {
      this.notice.set('Move could not be sent over Socket.io. Check your connection.');
    }
    return ok;
  }

  markFinished(): void {
    const g = this.current();
    if (!g || g.host !== this.clientId || g.status === 'FINISHED') return;
    this.current.set({ ...g, status: 'FINISHED' });
    this.announce();
  }

  requestRematch(): void {
    const g = this.current();
    if (!g || !g.guest) return;
    const ok = this.send('REMATCH', { room: g.id });
    if (!ok) {
      this.notice.set('Could not send rematch request. Check your online connection.');
      return;
    }
    if (this.rematchOffer()) this.agreeRematch();
    else                     this.rematchPending.set(true);
  }

  seatFor(g: TttGame): TttSymbol { return this.otherSymbol(g.hostSymbol); }

  // ============================================================
  // PROTOCOL: encode / decode
  // ============================================================

  private send(action: TttAction, kv: Record<string, string | number | undefined>): boolean {
    try {
      const parts = ['TTT', 'v2', `action=${action}`, `from=${this.clientId}`];
      for (const [key, value] of Object.entries(kv)) {
        if (value === undefined || value === '') continue;
        parts.push(`${key}=${encodeURIComponent(String(value))}`);
      }
      return this.chat.sendMessage(parts.join('|')) !== false;
    } catch (err: any) {
      console.error(`[TttLobbyService] Failed to encode/send ${action}:`, err);
      this.notice.set(
        `Online send error (${action})${err?.message ? `: ${err.message}` : ''}.`
      );
      return false;
    }
  }

  private parse(raw: unknown): TttPacket | null {
    if (typeof raw !== 'string' || !raw.startsWith(PROTOCOL)) return null;

    const kv: Record<string, string> = {};
    for (const token of raw.slice(PROTOCOL.length).split('|')) {
      const eq = token.indexOf('=');
      if (eq <= 0) continue;
      try {
        kv[token.slice(0, eq)] = decodeURIComponent(token.slice(eq + 1));
      } catch {
        return null;
      }
    }

    const action = kv['action'] as TttAction;
    const from   = kv['from'];
    if (!from || !ACTIONS.includes(action)) return null;
    return { action, from, kv };
  }

  // ============================================================
  // PROTOCOL: incoming dispatch
  // ============================================================

  private onRaw(raw: unknown): void {
    try {
      const p = this.parse(raw);
      if (!p) return;

      const mine = p.from === this.clientId;
      const g = this.current();
      if (g && g.host === this.clientId && p.from === g.guest) this.guestLastSeen = Date.now();

      switch (p.action) {
        case 'ANNOUNCE':  this.onAnnounce(p);              break;
        case 'LOBBY_REQ': if (!mine) this.announce();      break;
        case 'JOIN':      if (!mine) this.onJoin(p);       break;
        case 'FULL':      if (!mine) this.onFull(p);       break;
        case 'MOVE':      if (!mine) this.onMove(p);       break;
        case 'REMATCH':   if (!mine) this.onRematch(p);    break;
        case 'PING':      break;
        case 'LEAVE':     if (!mine) this.onLeave(p);      break;
        case 'CLOSE':     if (!mine) this.onClose(p);      break;
      }
    } catch (err) {
      console.error('[TttLobbyService] Error processing incoming packet:', err);
    }
  }

  private announce(): boolean {
    const g = this.current();
    if (!g || g.host !== this.clientId) return false;
    const ok = this.send('ANNOUNCE', {
      room:   g.id,
      nick:   g.hostNick,
      sym:    g.hostSymbol,
      guest:  g.guest,
      gnick:  g.guestNick,
      status: g.status
    });
    if (ok) {
      this.upsert({ ...g, lastSeen: Date.now() });
    }
    return ok;
  }

  private onAnnounce(p: TttPacket): void {
    const kv = p.kv;
    const id = kv['room'];
    if (!id) return;

    const status: TttGameStatus =
      kv['status'] === 'PLAYING' || kv['status'] === 'FINISHED' ? kv['status'] : 'OPEN';

    const game: TttGame = {
      id,
      host:       p.from,
      hostNick:   kv['nick']  ?? '?',
      hostSymbol: kv['sym'] === 'O' ? 'O' : 'X',
      guest:      kv['guest'] ?? '',
      guestNick:  kv['gnick'] ?? '',
      status,
      lastSeen:   Date.now()
    };
    this.upsert(game);

    if (p.from === this.clientId) return;

    if (this.pendingJoinId === id && game.guest === this.clientId) {
      this.cancelJoin();
      this.resetRematch();
      this.notice.set('');
      this.current.set(game);
      this.boardReset.next();
      return;
    }

    const cur = this.current();
    if (cur && cur.id === id && cur.host !== this.clientId) {
      if (game.guest !== this.clientId) {
        this.current.set(null);
        this.resetRematch();
        this.notice.set('You were removed from the game (connection timeout).');
        this.boardReset.next();
      } else {
        this.current.set(game);
      }
    }
  }

  private onJoin(p: TttPacket): void {
    const g  = this.current();
    const id = p.kv['room'];
    if (!g || g.host !== this.clientId || g.id !== id) return;

    if (g.guest) {
      if (g.guest === p.from) this.announce();
      else this.send('FULL', { room: id, to: p.from });
      return;
    }

    this.current.set({
      ...g,
      guest:     p.from,
      guestNick: p.kv['nick'] ?? '?',
      status:    'PLAYING'
    });
    this.guestLastSeen = Date.now();
    this.resetRematch();
    this.notice.set('');
    this.boardReset.next();
    this.announce();
  }

  private onFull(p: TttPacket): void {
    if (p.kv['to'] !== this.clientId || this.pendingJoinId !== p.kv['room']) return;
    this.cancelJoin();
    this.notice.set('Someone else took that seat first. Pick another game.');
  }

  private onMove(p: TttPacket): void {
    const g = this.current();
    if (!g || !g.guest || p.kv['room'] !== g.id) return;

    const symbol = p.kv['symbol'];
    const square = Number(p.kv['square']);
    if ((symbol !== 'X' && symbol !== 'O') || !Number.isInteger(square) || square < 0 || square > 8) return;

    const owner = g.hostSymbol === symbol ? g.host : g.guest;
    if (owner !== p.from) return;

    this.moveReceived.next({ symbol, square });
  }

  private onRematch(p: TttPacket): void {
    const g = this.current();
    if (!g || !g.guest || p.kv['room'] !== g.id) return;

    const opponent = g.host === this.clientId ? g.guest : g.host;
    if (p.from !== opponent) return;

    if (this.rematchPending()) this.agreeRematch();
    else                       this.rematchOffer.set(true);
  }

  private onLeave(p: TttPacket): void {
    const g = this.current();
    if (!g || g.host !== this.clientId || g.id !== p.kv['room'] || g.guest !== p.from) return;
    this.freeSeat(g, `${g.guestNick} left the game.`);
  }

  private onClose(p: TttPacket): void {
    const id = p.kv['room'];
    this.games.update(list => list.filter(x => !(x.id === id && x.host === p.from)));

    const g = this.current();
    if (g && g.id === id && g.host === p.from) {
      this.current.set(null);
      this.resetRematch();
      this.notice.set('The host closed the game.');
      this.boardReset.next();
    }
  }

  // ============================================================
  // TIMERS
  // ============================================================

  private safeTick(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      console.error('[TttLobbyService] Timer tick error:', err);
    }
  }

  private heartbeat(): void {
    const g = this.current();
    if (!g) return;
    if (g.host === this.clientId) this.announce();
    else                          this.send('PING', { room: g.id });
  }

  private sweep(): void {
    const now = Date.now();

    this.games.update(list => {
      const kept = list.filter(x => now - x.lastSeen < TTL_MS);
      return kept.length === list.length ? list : kept;
    });

    const g = this.current();
    if (!g) return;

    if (g.host === this.clientId) {
      if (g.guest && now - this.guestLastSeen > TTL_MS) {
        this.freeSeat(g, `${g.guestNick} disconnected.`);
      }
    } else if (!this.games().some(x => x.id === g.id)) {
      this.current.set(null);
      this.resetRematch();
      this.notice.set('The host disconnected.');
      this.boardReset.next();
    }
  }

  // ============================================================
  // HELPERS
  // ============================================================

  private freeSeat(g: TttGame, message: string): void {
    this.current.set({ ...g, guest: '', guestNick: '', status: 'OPEN' });
    this.resetRematch();
    this.notice.set(message);
    this.boardReset.next();
    this.announce();
  }

  private agreeRematch(): void {
    this.resetRematch();
    const g = this.current();
    if (g && g.host === this.clientId && g.status !== 'PLAYING') {
      this.current.set({ ...g, status: 'PLAYING' });
      this.announce();
    }
    this.boardReset.next();
  }

  private resetRematch(): void {
    this.rematchPending.set(false);
    this.rematchOffer.set(false);
  }

  private cancelJoin(): void {
    if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = undefined; }
    this.pendingJoinId = '';
    this.joining.set(false);
  }

  private upsert(g: TttGame): void {
    this.games.update(list => {
      const i = list.findIndex(x => x.id === g.id);
      if (i < 0) return [...list, g];
      const copy = [...list];
      copy[i] = g;
      return copy;
    });
  }

  private removeGame(id: string): void {
    this.games.update(list => list.filter(x => x.id !== id));
  }

  private otherSymbol(s: TttSymbol): TttSymbol { return s === 'X' ? 'O' : 'X'; }

  private loadNick(): string {
    try {
      const saved = (localStorage.getItem(NICK_KEY) ?? '').trim().slice(0, NICK_MAX);
      return saved || this.suggestedNick;
    } catch {
      return this.suggestedNick;
    }
  }
}
