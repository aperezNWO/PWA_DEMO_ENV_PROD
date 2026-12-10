import { Component, HostListener, OnInit, OnDestroy, inject } from '@angular/core'; // v21 work: inject() for the lobby service
import { ActivatedRoute         } from '@angular/router';
import { Subscription           } from 'rxjs';
import { BaseReferenceComponent } from 'src/app/_components/base-reference/base-reference.component';
import { _languageName          } from 'src/app/_models/entity.model';
import { BackendService         } from 'src/app/_services/BackendService/backend.service';
import { ConfigService          } from 'src/app/_services/__Utils/ConfigService/config.service';
import { SpeechService          } from 'src/app/_services/__Utils/SpeechService/speech.service';
import { TicTacToeEngine        } from 'src/app/_engines/tictactoe.engine';
import {
           TttLobbyService
         , TttSymbol            } from 'src/app/_services/__Games/TttLobbyService/ttt-lobby.service';
import { _environment           } from 'src/environments/environment';
import { CommonModule           } from '@angular/common';
import { ReactiveFormsModule    } from '@angular/forms';
import { SharedModule           } from '../../../../shared/shared.module';
import {
          PAGE_GAMES_TIC_TAC_TOE_AI
        , PAGE_TITLE_LOG
       , PAGE_TITLE_NO_SOUND   } from 'src/app/_models/common';

export interface TicTacToeResponse {
  finalBoard: number[];
  moves: number[];
  winner: string;
  moveCount: number;
  historyCount: number;
  history: number[][];
}

export type GameModeCategory = 'ONLINE' | 'OFFLINE' | 'AI_SELF_PLAY';

export interface EngineOption {
  modeId: number;
  label: string;
  shortName: string;
  selected: boolean;
}

export interface ModeGroupOption {
  id: GameModeCategory;
  label: string;
  defaultModeId: number;
  engines: EngineOption[];
}

type CellSymbol = 'X' | 'O' | null;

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
  public readonly LOCAL_HUMAN_VS_COMPUTER_MODE = 6;
  public readonly ONLINE_TWO_PLAYER_MODE = 7;

  gameHistory: number[][] = [];
  currentStep = 0;
  winner = 'In Progress';
  loading = true;
  error = '';
  aiMode = this.ONLINE_TWO_PLAYER_MODE;
  temperature = 1.5;

  // Disabled by default so casual/non-technical users keep the default engine
  public engineSelectionEnabled = false;
  public selectedModeCategory: GameModeCategory = 'ONLINE';
  public modeGroups: ModeGroupOption[] = [];
  public activeEngines: EngineOption[] = [];

  // v21 work: the whole online session (nickname, game pool, seats, rematch) lives in a
  // root service exposed as signals. The template reads them directly: lobby.phase(), lobby.lobbyGames()...
  public readonly lobby = inject(TttLobbyService);

  public xWins = 0;
  public oWins = 0;
  private scoreRecordedForRound = false;

  private lobbySubs = new Subscription();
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
    if (this.animationInterval) {
      clearInterval(this.animationInterval);
      this.animationInterval = null;
    }
    this.resetScoreboard();
    this.lobbySubs.unsubscribe();
    this.lobby.stop();   // tells the opponent we left and stops the timers
  }

  // Best effort: tell the opponent / pool when the tab is closed
  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    if (this.isOnlineTwoPlayer) {
      this.lobby.leaveGame(false);
    }
  }

  public get isLocalHumanVsComputer(): boolean {
    return this.aiMode === this.LOCAL_HUMAN_VS_COMPUTER_MODE;
  }

  public get isOnlineTwoPlayer(): boolean {
    return this.aiMode === this.ONLINE_TWO_PLAYER_MODE;
  }

  public get isInteractiveMode(): boolean {
    return this.isLocalHumanVsComputer || this.isOnlineTwoPlayer;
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

  private buildNestedList(activeModeId: number): void {
    this.__languajeList = [
      new _languageName(this.ONLINE_TWO_PLAYER_MODE,       '[ONLINE] (Socket.io -> Human vs. Human         ) ', activeModeId === this.ONLINE_TWO_PLAYER_MODE, 'JS'),
      new _languageName(this.LOCAL_HUMAN_VS_COMPUTER_MODE, '[OFFLINE](TypeScript -> Human vs. Computer     ) ', activeModeId === this.LOCAL_HUMAN_VS_COMPUTER_MODE, 'TS'),
      new _languageName(0, '[A.I/SELF_PLAY](.NET Core/C++ -> Expert                    ) ', activeModeId === 0, 'CPP'),
      new _languageName(4, '[A.I/SELF_PLAY](.NET Core/C++ -> Tensorflow / Python       ) ', activeModeId === 4, 'PY'),
      new _languageName(5, '[A.I/SELF_PLAY](cpp-httplib / C++ -> Tensorflow / Python   ) ', activeModeId === 5, 'CWS'),
    ];

    this.modeGroups = [
      {
        id: 'ONLINE',
        label: '[ONLINE/Human vs. Human]',
        defaultModeId: this.ONLINE_TWO_PLAYER_MODE,
        engines: [
          {
            modeId: this.ONLINE_TWO_PLAYER_MODE,
            label: 'Socket.io',
            shortName: 'JS',
            selected: activeModeId === this.ONLINE_TWO_PLAYER_MODE,
          },
        ],
      },
      {
        id: 'OFFLINE',
        label: '[Offline/Human vs. Computer]',
        defaultModeId: this.LOCAL_HUMAN_VS_COMPUTER_MODE,
        engines: [
          {
            modeId: this.LOCAL_HUMAN_VS_COMPUTER_MODE,
            label: 'Typescript',
            shortName: 'TS',
            selected: activeModeId === this.LOCAL_HUMAN_VS_COMPUTER_MODE,
          },
        ],
      },
      {
        id: 'AI_SELF_PLAY',
        label: '[AI/SELFPLAY]',
        defaultModeId: 0,
        engines: [
          {
            modeId: 0,
            label: '[.NET Core/C++] -> Expert/Neural Network.',
            shortName: 'CPP',
            selected: activeModeId === 0,
          },
          {
            modeId: 4,
            label: '[.NET Core/C++] -> Tensorflow/Python.',
            shortName: 'PY',
            selected: activeModeId === 4,
          },
          {
            modeId: 5,
            label: '[cpp-httplib / C++] -> Tensorflow/Python.',
            shortName: 'CWS',
            selected: activeModeId === 5,
          },
        ],
      },
    ];

    this.applySelection(activeModeId);
  }

  private applySelection(modeId: number): void {
    const matchedGroup =
      this.modeGroups.find(group => group.engines.some(eng => eng.modeId === modeId)) ??
      this.modeGroups[0];

    this.selectedModeCategory = matchedGroup.id;
    this.activeEngines = matchedGroup.engines.map(eng => ({
      ...eng,
      selected: eng.modeId === modeId,
    }));
    this.aiMode = modeId;

    for (const item of this.__languajeList) {
      item._selected = item._index === modeId;
    }
  }

  public onToggleEngineSelection(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    this.engineSelectionEnabled = event.target.checked;
  }

  public onModeCategoryChange(event: Event): void {
    if (!this.engineSelectionEnabled || !(event.target instanceof HTMLSelectElement)) {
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
      this.applySelection(firstEngine.modeId);
      this.loadGame();
    }
  }

  queryParams(): void {
    this.route.queryParams.subscribe({
      next: (params) => {
        let initialMode = this.ONLINE_TWO_PLAYER_MODE;
        const langName = params['langName'] ? params['langName'] : '';

        if (langName !== '') {
          const normalized = langName.trim().toUpperCase();
          const mapping = [
            { modeId: this.ONLINE_TWO_PLAYER_MODE, shortName: 'JS' },
            { modeId: this.LOCAL_HUMAN_VS_COMPUTER_MODE, shortName: 'TS' },
            { modeId: 0, shortName: 'CPP' },
            { modeId: 4, shortName: 'PY' },
            { modeId: 5, shortName: 'CWS' },
          ];
          const found = mapping.find(entry => entry.shortName.toUpperCase() === normalized);
          if (found) {
            initialMode = found.modeId;
          }
        }

        this.buildNestedList(initialMode);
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

    if (this.isLocalHumanVsComputer) {
      this.loading = false;
      this.gameHistory = [this.getEngineBoardAsNumeric()];
      this.announceStatus('Your turn (X) vs. Computer (O)', false);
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

    this.loading = true;
    let url = '';

    if (this.aiMode == 5) {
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

  public onCellClick(index: number): void {
    if (!this.isInteractiveMode || this.loading || this.error) {
      return;
    }

    if (this.isLocalHumanVsComputer) {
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
    this.status_message.set('Your turn (X) vs. Computer (O)');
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

  animateGame() {
    this.currentStep = 0;
    this.winner = 'In Progress';
    this.syncEngineWithHistoryStep(0);
    this.getCurrentWinner();

    if (this.animationInterval) {
      clearInterval(this.animationInterval);
    }

    this.animationInterval = setInterval(() => {
      if (this.currentStep < this.gameHistory.length - 1) {
        this.currentStep++;
        this.syncEngineWithHistoryStep(this.currentStep);
        this.getCurrentWinner();
      } else {
        clearInterval(this.animationInterval);
        this.animationInterval = null;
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

    const canClickLocal =
      this.isLocalHumanVsComputer &&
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
    if (!this.engineSelectionEnabled || !(event.target instanceof HTMLSelectElement)) {
      return;
    }

    this.applySelection(Number(event.target.value));
    this.loadGame();
  }

  onTempChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input) {
      this.temperature = parseFloat(input.value);
    }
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
