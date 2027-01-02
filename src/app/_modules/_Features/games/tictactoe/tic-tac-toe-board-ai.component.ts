import { Component, HostListener, OnInit, OnDestroy, inject } from '@angular/core'; // v21 work: inject() for the lobby service
import { ActivatedRoute         } from '@angular/router';
import { Subscription           } from 'rxjs';
import { BaseReferenceComponent } from 'src/app/_components/base-reference/base-reference.component';
import { _languageName          } from 'src/app/_models/entity.model';
import { BackendService         } from 'src/app/_services/BackendService/backend.service';
import { ConfigService          } from 'src/app/_services/__Utils/ConfigService/config.service';
import { SpeechService          } from 'src/app/_services/__Utils/SpeechService/speech.service';
import {
           TicTacToeEngine
         , TicTacToeModeId
         , GameModeCategory
         , EngineCode
         , EngineOption
         , ModeGroupOption
         , CellSymbol           } from 'src/app/_engines/tictactoe.engine';
import { _environment           } from 'src/environments/environment';
import { CommonModule           } from '@angular/common';
import { ReactiveFormsModule    } from '@angular/forms';
import {
          PAGE_GAMES_TIC_TAC_TOE_AI
        , PAGE_TITLE_LOG
       , PAGE_TITLE_NO_SOUND   } from 'src/app/_models/common';
import { SharedModule } from '../../../shared/shared.module';
import { TttLobbyService, TttSymbol } from '../../../../_services/__Games/TTTService/ttt-lobby.service';

export interface TicTacToeResponse {
  finalBoard: number[];
  moves: number[];
  winner: string;
  moveCount: number;
  historyCount: number;
  history: number[][];
}

@Component({
  selector: 'app-tic-tac-toe-board-ai',
  templateUrl: './tic-tac-toe-board-ai.component.html',
  styleUrl: './tic-tac-toe-board-ai.component.css',
  imports: [
      CommonModule,
      SharedModule,
      ReactiveFormsModule,
  ],
  providers: [
    {
      provide: PAGE_TITLE_LOG,
      useValue: PAGE_GAMES_TIC_TAC_TOE_AI
    },
  ],
  standalone: true
})
export class TicTacToeBoardAiComponent extends BaseReferenceComponent implements OnInit, OnDestroy {
  public readonly TicTacToeModeId = TicTacToeModeId;
  public readonly LOCAL_HUMAN_VS_COMPUTER_MODE = TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER;
  public readonly LOCAL_HUMAN_VS_COMPUTER_WASM_MODE = TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER_WASM;
  public readonly AI_AUTOPLAY_WASM_MODE = TicTacToeModeId.AI_AUTOPLAY_WASM;
  public readonly ONLINE_TWO_PLAYER_MODE = TicTacToeModeId.ONLINE_TWO_PLAYER;

  gameHistory: number[][] = [];
  currentStep = 0;
  winner = 'In Progress';
  loading = true;
  error = '';
  aiMode: TicTacToeModeId = TicTacToeModeId.ONLINE_TWO_PLAYER;
  // Creativity slider removed: the backend still receives this value, now fixed
  private readonly temperature = 1.5;

  // Rust / WASM offline Human vs. Computer state
  private wasmBusy = false;
  private wasmGameOver = false;
  private wasmWinner: CellSymbol = null;

  // AI / Self-Play Game Loop state
  public gameLoopEnabled = true;
  public selfPlayXWins = 0;
  public selfPlayOWins = 0;
  public loopCountdownSeconds: number | null = null;
  private loopCountdownInterval: ReturnType<typeof setInterval> | null = null;
  private roundWinRecorded = false;
  private autoplayRunToken = 0;

  public selectedModeCategory: GameModeCategory = GameModeCategory.ONLINE;
  public modeGroups: ModeGroupOption[] = [];
  public activeEngines: EngineOption[] = [];

  // v21 work: the whole online session (nickname, game pool, seats, rematch) lives in a
  // root service exposed as signals. The template reads them directly: lobby.phase(), lobby.lobbyGames()...
  public readonly lobby = inject(TttLobbyService);

  public xWins = 0;
  public oWins = 0;
  private scoreRecordedForRound = false;

  private lobbySubs = new Subscription();
  private querySub?: Subscription;
  private animationInterval: any;

  public __languajeList: _languageName[] = [];
  public __generateSourceList: any;

  constructor(
    public override configService: ConfigService,
    public override route: ActivatedRoute,
    public override speechService: SpeechService,
    public override backendService: BackendService,
    public ticTacToeEngine: TicTacToeEngine
  ) {
    super(
      configService,
      backendService,
      route,
      speechService,
      PAGE_TITLE_NO_SOUND,
    );
  }

  ngOnInit(): void {
    this.ticTacToeEngine.initialise();

    // Remote move from the opponent (already validated by the lobby: right game, right seat)
    this.lobbySubs.add(
      this.lobby.moveReceived.subscribe(m => this.onRemoteMove(m.symbol, m.square))
    );
    // Game start / rematch / leave: wipe the local board
    this.lobbySubs.add(
      this.lobby.boardReset.subscribe(() => this.resetOnlineBoard())
    );

    this.queryParams();
  }

  ngOnDestroy(): void {
    this.autoplayRunToken++;
    this.lobby.stopWasmAutoplay();
    this.clearLoopCountdown();
    if (this.animationInterval) {
      clearInterval(this.animationInterval);
      this.animationInterval = null;
    }
    this.resetScoreboard();
    this.querySub?.unsubscribe();
    this.lobbySubs.unsubscribe();
    this.lobby.stop();   // tells the opponent we left, frees WASM instance, and stops timers
  }

  // Best effort: tell the opponent / pool when the tab is closed
  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    if (this.isOnlineTwoPlayer) {
      this.lobby.leaveGame(false);
    }
  }

  public get isLocalHumanVsComputerWasm(): boolean {
    return this.aiMode === TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER_WASM;
  }

  public get isWasmAutoplayMode(): boolean {
    return this.aiMode === TicTacToeModeId.AI_AUTOPLAY_WASM;
  }

  public get isLocalHumanVsComputer(): boolean {
    return (
      this.aiMode === TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER ||
      this.isLocalHumanVsComputerWasm
    );
  }

  public get isOnlineTwoPlayer(): boolean {
    return this.aiMode === TicTacToeModeId.ONLINE_TWO_PLAYER;
  }

  public get isAiSelfPlayMode(): boolean {
    return this.isWasmAutoplayMode || (!this.isOnlineTwoPlayer && !this.isLocalHumanVsComputer);
  }

  public get isInteractiveMode(): boolean {
    return this.isLocalHumanVsComputer || this.isOnlineTwoPlayer;
  }

  private resetSelfPlayState(statusText: string): void {
    this.autoplayRunToken++;
    this.lobby.stopWasmAutoplay();
    this.clearLoopCountdown();
    if (this.animationInterval) {
      clearInterval(this.animationInterval);
      this.animationInterval = null;
    }

    this.selfPlayXWins = 0;
    this.selfPlayOWins = 0;
    this.roundWinRecorded = false;
    this.currentStep = 0;
    this.error = '';
    this.loading = false;
    this.winner = statusText;

    this.ticTacToeEngine.initialise();
    this.gameHistory = [this.getEngineBoardAsNumeric()];
    this.status_message.set(this.winner);
  }

  public onStartSelfPlay(): void {
    this.autoplayRunToken++;
    this.lobby.stopWasmAutoplay();
    this.clearLoopCountdown();
    this.roundWinRecorded = false;
    this.loadGame();
  }

  public onResetSelfPlay(): void {
    this.resetSelfPlayState('Press Start to play');
  }

  public onToggleGameLoop(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.gameLoopEnabled = checked;

    if (!checked) {
      this.clearLoopCountdown();
      return;
    }

    if (
      this.isAiSelfPlayMode &&
      !this.loading &&
      !this.error &&
      this.animationInterval === null &&
      !this.lobby.wasmAutoplayRunning() &&
      this.gameHistory.length > 0 &&
      this.winner !== 'Press Start to play' &&
      this.winner !== 'Engine changed — Press Start to play'
    ) {
      this.startLoopCountdown(3);
    }
  }

  private startLoopCountdown(seconds: number): void {
    this.clearLoopCountdown();
    let remaining = seconds;
    this.loopCountdownSeconds = remaining;

    this.loopCountdownInterval = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        this.loopCountdownSeconds = remaining;
      } else {
        this.clearLoopCountdown();
        if (this.gameLoopEnabled && this.isAiSelfPlayMode) {
          this.roundWinRecorded = false;
          this.loadGame();
        }
      }
    }, 1000);
  }

  private clearLoopCountdown(): void {
    if (this.loopCountdownInterval !== null) {
      clearInterval(this.loopCountdownInterval);
      this.loopCountdownInterval = null;
    }
    this.loopCountdownSeconds = null;
  }

  /** True when a local Human vs. Computer game is active and awaiting the player's move. */
  public get isMyLocalTurn(): boolean {
    if (!this.isLocalHumanVsComputer || this.loading || this.error) {
      return false;
    }
    if (this.isLocalHumanVsComputerWasm) {
      return !this.wasmBusy && !this.wasmGameOver;
    }
    return !this.ticTacToeEngine.winner && this.ticTacToeEngine.message() !== '[DRAW]';
  }

  /** Clear turn prompt displayed during a local Human vs. Computer match. */
  public get localTurnBannerText(): string {
    if (!this.isMyLocalTurn) {
      return '';
    }
    const board = this.gameHistory[this.currentStep] ?? [];
    const isFresh = board.length === 0 || board.every((c) => c === 0);
    if (this.isLocalHumanVsComputerWasm) {
      return isFresh
        ? '🟢 YOUR TURN TO START — Click a square to play (X vs Rust / WASM)'
        : '🟢 YOUR TURN — Click a square to play (X)';
    }
    return this.ticTacToeEngine.squares.every((s) => s === null)
      ? '🟢 YOUR TURN TO START — Click a square to play (X)'
      : '🟢 YOUR TURN — Click a square to play (X)';
  }

  /** My symbol in the current online game (comes from the lobby seat assignment). */
  public get mySymbol(): TttSymbol {
    return this.lobby.mySymbol();
  }

  /** True once the online game has a winner or ended in a draw. */
  public get isOnlineFinished(): boolean {
    return this.isOnlineTwoPlayer &&
      (this.ticTacToeEngine.winner !== null || this.ticTacToeEngine.isDraw);
  }

  /** True when it is the local user's turn to click a square in an active online match. */
  public get isMyOnlineTurn(): boolean {
    return this.isOnlineTwoPlayer &&
      this.lobby.phase() === 'PLAYING' &&
      !this.ticTacToeEngine.winner &&
      !this.ticTacToeEngine.isDraw &&
      this.ticTacToeEngine.onlineCurrentTurn === this.lobby.mySymbol();
  }

  /** Clear turn prompt displayed above the board during an online match. */
  public get onlineTurnBannerText(): string {
    if (!this.isOnlineTwoPlayer || this.lobby.phase() !== 'PLAYING') {
      return '';
    }
    if (this.ticTacToeEngine.winner || this.ticTacToeEngine.isDraw) {
      return this.winner;
    }
    if (this.isMyOnlineTurn) {
      return this.ticTacToeEngine.squares.every((s) => s === null)
        ? `🟢 YOUR TURN TO START — Click a square to play (${this.mySymbol})`
        : `🟢 YOUR TURN — Click a square to play (${this.mySymbol})`;
    }
    return `⏳ Waiting for ${this.lobby.opponentNick() || 'opponent'} (${this.ticTacToeEngine.onlineCurrentTurn})…`;
  }

  private buildNestedList(activeModeId: TicTacToeModeId): void {
    this.__languajeList = [
      new _languageName(
        TicTacToeModeId.ONLINE_TWO_PLAYER,
        '[ONLINE] (Socket.io -> Human vs. Human         ) ',
        activeModeId === TicTacToeModeId.ONLINE_TWO_PLAYER,
        EngineCode.JS
      ),
      new _languageName(
        TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER,
        '[OFFLINE](TypeScript -> Human vs. Computer     ) ',
        activeModeId === TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER,
        EngineCode.TS
      ),
      new _languageName(
        TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER_WASM,
        '[OFFLINE](Rust / WASM -> Human vs. Computer    ) ',
        activeModeId === TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER_WASM,
        EngineCode.WASM
      ),
      /*new _languageName(
        TicTacToeModeId.AI_AUTOPLAY_WASM,
        '[A.I/SELF_PLAY](Rust / WASM -> Neural Network           ) ',
        activeModeId === TicTacToeModeId.AI_AUTOPLAY_WASM,
        EngineCode.WASM
      ),*/
      new _languageName(
        TicTacToeModeId.AI_EXPERT_NEURAL,
        '[A.I/SELF_PLAY](.NET Core/C++ -> Neural Network        ) ',
        activeModeId === TicTacToeModeId.AI_EXPERT_NEURAL,
        EngineCode.CPP
      ),
      new _languageName(
        TicTacToeModeId.AI_TENSORFLOW_DOTNET,
        '[A.I/SELF_PLAY](.NET Core/C++ -> Tensorflow / Python       ) ',
        activeModeId === TicTacToeModeId.AI_TENSORFLOW_DOTNET,
        EngineCode.PY
      ),
      new _languageName(
        TicTacToeModeId.AI_TENSORFLOW_CPP_WS,
        '[A.I/SELF_PLAY](cpp-httplib / C++ -> Tensorflow / Python   ) ',
        activeModeId === TicTacToeModeId.AI_TENSORFLOW_CPP_WS,
        EngineCode.CWS
      ),
    ];

    this.modeGroups = [
      {
        id: GameModeCategory.ONLINE,
        label: '[ONLINE/Human vs. Human]',
        defaultModeId: TicTacToeModeId.ONLINE_TWO_PLAYER,
        engines: [
          {
            modeId: TicTacToeModeId.ONLINE_TWO_PLAYER,
            label: 'Socket.io',
            shortName: EngineCode.JS,
            selected: activeModeId === TicTacToeModeId.ONLINE_TWO_PLAYER,
          },
        ],
      },
      {
        id: GameModeCategory.OFFLINE,
        label: '[Offline/Human vs. Computer]',
        defaultModeId: TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER,
        engines: [
          {
            modeId: TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER,
            label: 'Typescript',
            shortName: EngineCode.TS,
            selected: activeModeId === TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER,
          },
          {
            modeId: TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER_WASM,
            label: 'Rust / WASM',
            shortName: EngineCode.WASM,
            selected: activeModeId === TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER_WASM,
          },
        ],
      },
      {
        id: GameModeCategory.AI_SELF_PLAY,
        label: '[AI/SELFPLAY]',
        defaultModeId: TicTacToeModeId.AI_AUTOPLAY_WASM,
        engines: [
          /*{
            modeId: TicTacToeModeId.AI_AUTOPLAY_WASM,
            label: '[rust/wasm] -> Neural Network',
            shortName: EngineCode.WASM,
            selected: activeModeId === TicTacToeModeId.AI_AUTOPLAY_WASM,
          },*/
          {
            modeId: TicTacToeModeId.AI_EXPERT_NEURAL,
            label: '[.NET Core/C++] -> Neural Network.',
            shortName: EngineCode.CPP,
            selected: activeModeId === TicTacToeModeId.AI_EXPERT_NEURAL,
          },
          {
            modeId: TicTacToeModeId.AI_TENSORFLOW_DOTNET,
            label: '[.NET Core/C++] -> Tensorflow/Python.',
            shortName: EngineCode.PY,
            selected: activeModeId === TicTacToeModeId.AI_TENSORFLOW_DOTNET,
          },
          {
            modeId: TicTacToeModeId.AI_TENSORFLOW_CPP_WS,
            label: '[cpp-httplib / C++] -> Tensorflow/Python.',
            shortName: EngineCode.CWS,
            selected: activeModeId === TicTacToeModeId.AI_TENSORFLOW_CPP_WS,
          },
        ],
      },
    ];

    this.applySelection(activeModeId);
  }

  private applySelection(modeId: TicTacToeModeId): void {
    const matchedGroup =
      this.modeGroups.find(group => group.engines.some(eng => eng.modeId === modeId)) ??
      this.modeGroups[0];

    this.selectedModeCategory = matchedGroup.id;
    this.activeEngines = matchedGroup.engines.map(eng => ({
      ...eng,
      selected: eng.modeId === modeId,
    }));
    this.aiMode = modeId;

    if (!this.isAiSelfPlayMode) {
      this.clearLoopCountdown();
      this.gameLoopEnabled = false;
      this.selfPlayXWins = 0;
      this.selfPlayOWins = 0;
    }

    for (const item of this.__languajeList) {
      item._selected = item._index === modeId;
    }
  }

  public onModeCategoryChange(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }

    const category = event.target.value as GameModeCategory;
    const group = this.modeGroups.find(g => g.id === category);
    if (!group) {
      return;
    }

    // First engine in the selected mode group is selected by default
    const firstEngine = group.engines[0];
    if (firstEngine) {
      this.autoplayRunToken++;
      this.lobby.stopWasmAutoplay();
      this.clearLoopCountdown();
      this.applySelection(firstEngine.modeId);

      if (this.isAiSelfPlayMode) {
        this.resetSelfPlayState('Press Start to play');
        return;
      }

      this.loadGame();
    }
  }

  private hasValue(val: unknown): boolean {
    return val !== undefined && val !== null && String(val).trim() !== '';
  }

  private parseModeParam(rawMode: unknown): GameModeCategory | null {
    if (!this.hasValue(rawMode)) {
      return null;
    }

    const normalized = String(rawMode).trim().toUpperCase();
    switch (normalized) {
      case '1':
      case GameModeCategory.ONLINE:
      case 'REMOTE':
        return GameModeCategory.ONLINE;
      case '2':
      case GameModeCategory.OFFLINE:
      case 'LOCAL':
        return GameModeCategory.OFFLINE;
      case '3':
      case GameModeCategory.AI_SELF_PLAY:
      case 'AI_SELFPLAY':
      case 'SELFPLAY':
        return GameModeCategory.AI_SELF_PLAY;
      default:
        return null;
    }
  }

  private resolveModeIdFromQuery(rawMode: unknown, rawEngine: unknown): TicTacToeModeId {
    // If no query params are found, default to mode 1 (ONLINE / Human vs. Human)
    if (!this.hasValue(rawMode) && !this.hasValue(rawEngine)) {
      return TicTacToeModeId.ONLINE_TWO_PLAYER;
    }

    const parsedCategory = this.parseModeParam(rawMode);
    const normalizedEngine = this.hasValue(rawEngine) ? String(rawEngine).trim().toUpperCase() : '';

    const engineCatalog: Array<{
      category: GameModeCategory;
      modeId: TicTacToeModeId;
      shortName: EngineCode;
    }> = [
      { category: GameModeCategory.ONLINE, modeId: TicTacToeModeId.ONLINE_TWO_PLAYER, shortName: EngineCode.JS },
      { category: GameModeCategory.OFFLINE, modeId: TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER, shortName: EngineCode.TS },
      { category: GameModeCategory.OFFLINE, modeId: TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER_WASM, shortName: EngineCode.WASM },
      { category: GameModeCategory.AI_SELF_PLAY, modeId: TicTacToeModeId.AI_AUTOPLAY_WASM, shortName: EngineCode.WASM },
      { category: GameModeCategory.AI_SELF_PLAY, modeId: TicTacToeModeId.AI_EXPERT_NEURAL, shortName: EngineCode.CPP },
      { category: GameModeCategory.AI_SELF_PLAY, modeId: TicTacToeModeId.AI_TENSORFLOW_DOTNET, shortName: EngineCode.PY },
      { category: GameModeCategory.AI_SELF_PLAY, modeId: TicTacToeModeId.AI_TENSORFLOW_CPP_WS, shortName: EngineCode.CWS },
    ];

    const defaultModeIds: Record<GameModeCategory, TicTacToeModeId> = {
      [GameModeCategory.ONLINE]: TicTacToeModeId.ONLINE_TWO_PLAYER,
      [GameModeCategory.OFFLINE]: TicTacToeModeId.LOCAL_HUMAN_VS_COMPUTER,
      [GameModeCategory.AI_SELF_PLAY]: TicTacToeModeId.AI_AUTOPLAY_WASM,
    };

    if (parsedCategory && normalizedEngine) {
      const matchInCategory = engineCatalog.find(
        entry => entry.category === parsedCategory && entry.shortName === normalizedEngine
      );
      if (matchInCategory) {
        return matchInCategory.modeId;
      }
      return defaultModeIds[parsedCategory];
    }

    if (parsedCategory) {
      return defaultModeIds[parsedCategory];
    }

    if (normalizedEngine) {
      const matchAnyCategory = engineCatalog.find(entry => entry.shortName === normalizedEngine);
      if (matchAnyCategory) {
        return matchAnyCategory.modeId;
      }
    }

    return TicTacToeModeId.ONLINE_TWO_PLAYER;
  }

  private getEffectiveQueryParams(params: Record<string, unknown>): { mode: unknown; engine: unknown } {
    let mode = params['mode'];
    let engine = params['engine'];

    if (typeof window !== 'undefined') {
      const hash = window.location.hash || '';
      const hashQueryIndex = hash.indexOf('?');
      if (hashQueryIndex !== -1) {
        const hashParams = new URLSearchParams(hash.slice(hashQueryIndex + 1));
        if (!this.hasValue(mode)) {
          mode = hashParams.get('mode') ?? mode;
        }
        if (!this.hasValue(engine)) {
          engine = hashParams.get('engine') ?? engine;
        }
      }

      if (window.location.search) {
        const searchParams = new URLSearchParams(window.location.search);
        if (!this.hasValue(mode)) {
          mode = searchParams.get('mode') ?? mode;
        }
        if (!this.hasValue(engine)) {
          engine = searchParams.get('engine') ?? engine;
        }
      }
    }

    return { mode, engine };
  }

  queryParams(): void {
    this.querySub?.unsubscribe();
    this.querySub = this.route.queryParams.subscribe({
      next: (params) => {
        const effective = this.getEffectiveQueryParams(params);
        const initialMode = this.resolveModeIdFromQuery(effective.mode, effective.engine);
        this.buildNestedList(initialMode);

        if (this.isAiSelfPlayMode) {
          this.resetSelfPlayState('Press Start to play');
          return;
        }

        this.loadGame();
      },
      complete: () => {},
    });
  }

  getConfigValue(key: string) {
    const jsonData: string = JSON.parse(JSON.stringify(_environment.externalConfig))[key];
    return jsonData;
  }

  loadGame() {
    // Never re-initialise the engine under a running online game (it would desync the players).
    // v21 work: lobby.current() is a signal, read it by calling it
    if (this.isOnlineTwoPlayer && this.lobby.current()) {
      return;
    }

    this.autoplayRunToken++;
    this.lobby.stopWasmAutoplay();
    this.clearLoopCountdown();
    this.roundWinRecorded = false;
    this.wasmBusy = false;
    this.wasmGameOver = false;
    this.wasmWinner = null;
    this.error = '';
    this.currentStep = 0;
    this.winner = 'In Progress';
    this.ticTacToeEngine.initialise();

    if (this.animationInterval) {
      clearInterval(this.animationInterval);
      this.animationInterval = null;
    }

    // Leaving online mode: close/leave the game and stop the lobby timers
    if (!this.isOnlineTwoPlayer) {
      this.resetScoreboard();
      this.lobby.stop();
    }

    if (!this.isLocalHumanVsComputerWasm && !this.isWasmAutoplayMode) {
      this.lobby.disposeWasmEngine();
    }

    if (this.isLocalHumanVsComputer) {
      this.gameHistory = [this.getEngineBoardAsNumeric()];

      if (this.isLocalHumanVsComputerWasm) {
        this.loading = true;
        this.wasmBusy = true;
        this.lobby
          .initWasmGame()
          .then((snap) => {
            this.gameHistory = [snap.board];
            this.currentStep = 0;
            this.loading = false;
            this.wasmBusy = false;
            this.announceStatus('🟢 YOUR TURN TO START — Click a square to play (X vs Rust / WASM)', false);
          })
          .catch((err: unknown) => {
            this.loading = false;
            this.wasmBusy = false;
            this.error = `Failed to load Rust / WASM engine: ${(err as Error)?.message ?? err}`;
          });
        return;
      }

      this.loading = false;
      this.announceStatus('🟢 YOUR TURN TO START — Click a square to play (X)', false);
      return;
    }

    if (this.isOnlineTwoPlayer) {
      this.loading = false;
      this.resetScoreboard();
      this.gameHistory = [this.getEngineBoardAsNumeric()];
      this.syncOnlineEngineStatus();
      this.lobby.start();   // subscribes to the chat and asks the hosts to announce their games
      return;
    }

    if (this.isWasmAutoplayMode) {
      this.loading = true;
      void this.runWasmAutoplayRound(this.autoplayRunToken);
      return;
    }

    this.loading = true;
    let url = '';

    if (this.aiMode === TicTacToeModeId.AI_TENSORFLOW_CPP_WS) {
      url = `${this.getConfigValue('baseUrlCppWSTensorflow')}api/tictactoe/play?aiMode=${this.aiMode - 1}&temperature=${this.temperature}`;
    } else {
      url = `${this.getConfigValue('baseUrlNetCoreCPPEntry')}api/tictactoe/play?aiMode=${this.aiMode}&temperature=${this.temperature}`;
    }

    fetch(url)
      .then(response => {
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        return response.json();
      })
      .then((data: TicTacToeResponse) => {
        this.gameHistory = data.history ?? [];
        this.loading = false;
        this.syncEngineWithHistoryStep(0);
        this.animateGame();
      })
      .catch(err => {
        this.error = 'Failed to load game: ' + err.message;
        this.loading = false;
        console.error('Fetch error:', err);
      });
  }

  private async runWasmAutoplayRound(token: number): Promise<void> {
    try {
      const history: number[][] = [];
      const initial = await this.lobby.initWasmGame();
      if (token !== this.autoplayRunToken || !this.isWasmAutoplayMode) return;

      history.push([...initial.board]);
      this.gameHistory = history;
      this.currentStep = 0;
      this.syncEngineWithHistoryStep(0);
      this.loading = false;

      let snap = initial;
      while (snap.winner === 0 && !snap.isDraw && snap.moveCount < 9) {
        await new Promise<void>((resolve) => setTimeout(resolve, 400));
        if (token !== this.autoplayRunToken || !this.isWasmAutoplayMode) return;

        const step = await this.lobby.stepWasmAutoplay(false);
        if (!step || token !== this.autoplayRunToken || !this.isWasmAutoplayMode) return;

        snap = step.snapshot;
        history.push([...snap.board]);
        this.gameHistory = [...history];
        this.currentStep = history.length - 1;
        this.syncEngineWithHistoryStep(this.currentStep);
        this.winner =
          snap.winner === 1
            ? 'Winner : X'
            : snap.winner === -1
              ? 'Winner : O'
              : snap.isDraw
                ? 'Winner: Draw'
                : 'In Progress';
        this.status_message.set(this.winner);
      }

      if (token !== this.autoplayRunToken || !this.isWasmAutoplayMode) return;
      this.recordSelfPlayOutcomeIfNeeded();
      if (this.gameLoopEnabled) {
        this.startLoopCountdown(3);
      }
    } catch (err: unknown) {
      if (token !== this.autoplayRunToken) return;
      this.loading = false;
      this.error = `Failed to run Rust / WASM autoplay: ${(err as Error)?.message ?? err}`;
    }
  }

  public onCellClick(index: number): void {
    if (!this.isInteractiveMode || this.loading || this.error) {
      return;
    }

    if (this.isLocalHumanVsComputer) {
      if (this.isLocalHumanVsComputerWasm) {
        if (this.wasmBusy || this.wasmGameOver) {
          return;
        }
        const currentBoard = this.gameHistory[this.currentStep] ?? [];
        if (currentBoard[index] !== 0) {
          return;
        }

        this.wasmBusy = true;
        this.lobby
          .playWasmHumanAndAiTurn(index, 'X', 'O')
          .then(({ accepted, snapshot }) => {
            this.wasmBusy = false;
            if (!accepted) {
              return;
            }
            this.gameHistory = [snapshot.board];
            this.currentStep = 0;
            this.syncWasmLocalStatus(snapshot.winner, snapshot.isDraw);
          })
          .catch((err: unknown) => {
            this.wasmBusy = false;
            this.error = `Rust / WASM move failed: ${(err as Error)?.message ?? err}`;
          });
        return;
      }

      this.ticTacToeEngine.makeMove(index);
      this.gameHistory = [this.getEngineBoardAsNumeric()];
      this.currentStep = 0;
      this.syncLocalEngineStatus();
      return;
    }

    // ── Online 2-player mode ──
    if (this.lobby.phase() !== 'PLAYING') {
      return;   // no opponent seated yet
    }

    const mine = this.lobby.mySymbol();
    if (this.ticTacToeEngine.onlineCurrentTurn !== mine) {
      this.winner = `Wait for opponent (${this.ticTacToeEngine.onlineCurrentTurn})`;
      this.status_message.set(this.winner);
      return;
    }

    const applied = this.ticTacToeEngine.applyOnlineMove(index, mine);
    if (applied) {
      this.gameHistory = [this.getEngineBoardAsNumeric()];
      this.currentStep = 0;
      this.recordOnlineWinIfAny();
      this.syncOnlineEngineStatus();

      this.lobby.sendMove(mine, index);
      this.afterOnlineMove();
    }
  }

  // ── Online lobby handlers (called from the template) ──

  public onNicknameInput(event: Event): void {
    this.lobby.setNickname((event.target as HTMLInputElement).value);
  }

  public onNicknameBlur(): void {
    this.lobby.restoreSuggestedIfEmpty();
  }

  public onCreateGame(symbol: TttSymbol): void {
    this.lobby.createGame(symbol);
  }

  public onJoinGame(gameId: string): void {
    this.lobby.joinGame(gameId);
  }

  public onLeaveGame(): void {
    this.resetScoreboard();
    this.lobby.leaveGame();
  }

  public onRematch(): void {
    this.lobby.requestRematch();
  }

  private onRemoteMove(symbol: TttSymbol, square: number): void {
    if (!this.isOnlineTwoPlayer) return;

    const applied = this.ticTacToeEngine.applyOnlineMove(square, symbol);
    if (applied) {
      this.gameHistory = [this.getEngineBoardAsNumeric()];
      this.currentStep = 0;
      this.recordOnlineWinIfAny();
      this.syncOnlineEngineStatus();
      this.afterOnlineMove();
    }
  }

  /** Only the host publishes FINISHED to the pool (the lobby ignores the call for guests). */
  private afterOnlineMove(): void {
    if (this.ticTacToeEngine.winner || this.ticTacToeEngine.isDraw) {
      this.lobby.markFinished();
    }
  }

  private recordOnlineWinIfAny(): void {
    if (this.scoreRecordedForRound) return;

    if (this.ticTacToeEngine.winner === 'X') {
      this.xWins++;
      this.scoreRecordedForRound = true;
    } else if (this.ticTacToeEngine.winner === 'O') {
      this.oWins++;
      this.scoreRecordedForRound = true;
    }
  }

  private resetScoreboard(): void {
    this.xWins = 0;
    this.oWins = 0;
    this.scoreRecordedForRound = false;
  }

  private resetOnlineBoard(): void {
    if (!this.isOnlineTwoPlayer) return;
    this.scoreRecordedForRound = false;
    this.ticTacToeEngine.initialise();
    this.gameHistory = [this.getEngineBoardAsNumeric()];
    this.currentStep = 0;
    this.syncOnlineEngineStatus();
  }

  /**
   * Updates `status_message` so reactive listeners re-fire even when consecutive
   * rounds end with the exact same winner string.
   */
  private announceStatus(text: string, updateBoardLabel: boolean = true): void {
    if (updateBoardLabel) {
      this.winner = text;
    }
    this.status_message.set('');
    queueMicrotask(() => {
      this.status_message.set(text);
    });
  }

  private getEngineBoardAsNumeric(): number[] {
    return this.ticTacToeEngine.squares.map((sq) => (sq === 'X' ? 1 : sq === 'O' ? -1 : 0));
  }

  private syncWasmLocalStatus(winner: number, isDraw: boolean): void {
    if (winner === 1) {
      this.wasmGameOver = true;
      this.wasmWinner = 'X';
      this.announceStatus('Winner : X (Player)');
      return;
    }
    if (winner === -1) {
      this.wasmGameOver = true;
      this.wasmWinner = 'O';
      this.announceStatus('Winner : O (Rust / WASM)');
      return;
    }
    if (isDraw) {
      this.wasmGameOver = true;
      this.wasmWinner = null;
      this.announceStatus('Winner: Draw');
      return;
    }

    this.wasmGameOver = false;
    this.wasmWinner = null;
    this.winner = 'In Progress';
    this.status_message.set('🟢 YOUR TURN — Click a square to play (X)');
  }

  private syncLocalEngineStatus(): void {
    const engineMessage = this.ticTacToeEngine.message();
    if (this.ticTacToeEngine.winner === 'X') {
      this.winner = 'Winner : X (Player)';
      this.announceStatus(engineMessage || this.winner, false);
      return;
    }
    if (this.ticTacToeEngine.winner === 'O') {
      this.winner = 'Winner : O (Computer)';
      this.announceStatus(engineMessage || this.winner, false);
      return;
    }
    if (engineMessage === '[DRAW]') {
      this.announceStatus('Winner: Draw');
      return;
    }

    this.winner = 'In Progress';
    this.status_message.set('🟢 YOUR TURN — Click a square to play (X)');
  }

  private syncOnlineEngineStatus(): void {
    const phase = this.lobby.phase();

    if (phase === 'NICKNAME' || phase === 'LOBBY') {
      this.winner = 'Pick a nickname, then create or join a game';
      this.status_message.set(this.winner);
      return;
    }
    if (phase === 'WAITING') {
      this.winner = 'Waiting for an opponent...';
      this.status_message.set(this.winner);
      return;
    }

    // phase === 'PLAYING'
    if (this.ticTacToeEngine.winner) {
      const who = this.ticTacToeEngine.winner === this.lobby.mySymbol()
        ? 'you'
        : (this.lobby.opponentNick() || 'opponent');
      this.announceStatus(`Winner : ${this.ticTacToeEngine.winner} (${who})`);
      return;
    }
    if (this.ticTacToeEngine.isDraw) {
      this.announceStatus('Winner: Draw');
      return;
    }

    this.winner = `Online Turn: ${this.ticTacToeEngine.onlineCurrentTurn} | You: ${this.lobby.mySymbol()}`;
    this.status_message.set(this.winner);
  }

  private recordSelfPlayOutcomeIfNeeded(): void {
    if (!this.isAiSelfPlayMode || !this.gameLoopEnabled || this.roundWinRecorded) {
      return;
    }
    if (this.ticTacToeEngine.winner === 'X') {
      this.selfPlayXWins++;
      this.roundWinRecorded = true;
    } else if (this.ticTacToeEngine.winner === 'O') {
      this.selfPlayOWins++;
      this.roundWinRecorded = true;
    }
  }

  animateGame() {
    this.clearLoopCountdown();
    this.roundWinRecorded = false;
    this.currentStep = 0;
    this.winner = 'In Progress';
    this.syncEngineWithHistoryStep(0);
    this.getCurrentWinner();

    if (this.animationInterval) {
      clearInterval(this.animationInterval);
    }

    if (this.gameHistory.length <= 1) {
      this.animationInterval = null;
      this.recordSelfPlayOutcomeIfNeeded();
      if (this.isAiSelfPlayMode && this.gameLoopEnabled) {
        this.startLoopCountdown(3);
      }
      return;
    }

    this.animationInterval = setInterval(() => {
      if (this.currentStep < this.gameHistory.length - 1) {
        this.currentStep++;
        this.syncEngineWithHistoryStep(this.currentStep);
        this.getCurrentWinner();
      } else {
        clearInterval(this.animationInterval);
        this.animationInterval = null;
        this.recordSelfPlayOutcomeIfNeeded();
        if (this.isAiSelfPlayMode && this.gameLoopEnabled) {
          this.startLoopCountdown(3);
        }
      }
    }, 800);
  }

  private syncEngineWithHistoryStep(stepIndex: number): void {
    const flatBoard = this.gameHistory[stepIndex];
    this.ticTacToeEngine.initialise();

    if (!flatBoard || flatBoard.length < 9) {
      return;
    }

    let playedMoves = 0;
    for (let idx = 0; idx < 9; idx++) {
      const symbol: CellSymbol =
        flatBoard[idx] === 1 ? 'X' : flatBoard[idx] === -1 ? 'O' : null;
      this.ticTacToeEngine.squares[idx] = symbol;
      if (symbol !== null) {
        playedMoves++;
      }
    }

    const engineRef = this.ticTacToeEngine as unknown as {
      board: CellSymbol[][];
      moveIndex: number;
    };
    engineRef.board = [
      [this.ticTacToeEngine.squares[0], this.ticTacToeEngine.squares[1], this.ticTacToeEngine.squares[2]],
      [this.ticTacToeEngine.squares[3], this.ticTacToeEngine.squares[4], this.ticTacToeEngine.squares[5]],
      [this.ticTacToeEngine.squares[6], this.ticTacToeEngine.squares[7], this.ticTacToeEngine.squares[8]],
    ];
    engineRef.moveIndex = playedMoves;
  }

  getCellSymbol(cell: number | CellSymbol): string {
    if (cell === 'X' || cell === 'O') return cell;
    return cell === 1 ? 'X' : cell === -1 ? 'O' : '';
  }

  getCellClass(cell: number | CellSymbol, index: number): string {
    let base = 'cell ';
    if (cell === 1 || cell === 'X') base += 'x-cell';
    else if (cell === -1 || cell === 'O') base += 'o-cell';
    else base += 'empty-cell';

    const canClickLocal = this.isLocalHumanVsComputerWasm
      ? !this.wasmBusy && !this.wasmGameOver && !cell
      : this.isLocalHumanVsComputer &&
        !this.ticTacToeEngine.winner &&
        this.ticTacToeEngine.message() !== '[DRAW]' &&
        !cell;

    const canClickOnline = this.isMyOnlineTurn && !cell;

    if (canClickLocal || canClickOnline) {
      base += ' clickable-cell';
    }
    return base;
  }

  onReplay() {
    this.loadGame();
  }

  onAiModeChange(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }

    this.autoplayRunToken++;
    this.lobby.stopWasmAutoplay();
    this.applySelection(Number(event.target.value) as TicTacToeModeId);

    if (this.isAiSelfPlayMode) {
      this.resetSelfPlayState('Engine changed — Press Start to play');
      return;
    }

    this.loadGame();
  }

  getCurrentWinner(): string {
    const engineRef = this.ticTacToeEngine as unknown as {
      board: CellSymbol[][];
      moveIndex: number;
      boardSurface: number;
    };

    const isWon = this.ticTacToeEngine.gameOver(engineRef.board);
    if (isWon) {
      let winningSymbol: CellSymbol = null;
      const lines = [
        [0, 1, 2], [3, 4, 5], [6, 7, 8],
        [0, 3, 6], [1, 4, 7], [2, 5, 8],
        [0, 4, 8], [2, 4, 6]
      ];
      for (const [a, b, c] of lines) {
        const sqA = this.ticTacToeEngine.squares[a];
        if (sqA !== null && sqA === this.ticTacToeEngine.squares[b] && sqA === this.ticTacToeEngine.squares[c]) {
          winningSymbol = sqA;
          break;
        }
      }
      this.ticTacToeEngine.winner = winningSymbol;
      this.announceStatus(`Winner : ${winningSymbol ?? ''}`);
      return this.winner;
    }

    if (engineRef.moveIndex >= engineRef.boardSurface) {
      this.ticTacToeEngine.winner = null;
      this.announceStatus('Winner: Draw');
      return this.winner;
    }

    this.ticTacToeEngine.winner = null;
    this.winner = 'In Progress';
    return this.winner;
  }
}
