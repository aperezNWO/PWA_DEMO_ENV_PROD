import { Component, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { BaseReferenceComponent } from 'src/app/_components/base-reference/base-reference.component';
import { _languageName } from 'src/app/_models/entity.model';
import { BackendService } from 'src/app/_services/BackendService/backend.service';
import { ConfigService } from 'src/app/_services/__Utils/ConfigService/config.service';
import { SpeechService } from 'src/app/_services/__Utils/SpeechService/speech.service';
import { TicTacToeEngine } from 'src/app/_engines/tictactoe.engine';
import { ChatService } from 'src/app/_services/__Utils/ChatService/chat.service';
import { _environment } from 'src/environments/environment';
import { PAGE_GAMES_TIC_TAC_TOE_AI, PAGE_TITLE_LOG, PAGE_TITLE_NO_SOUND } from 'src/app/_models/common';

export interface TicTacToeResponse {
  finalBoard: number[];
  moves: number[];
  winner: string;
  moveCount: number;
  historyCount: number;
  history: number[][];
}

type CellSymbol = 'X' | 'O' | null;

interface PlainTextGamePacket {
  room: string;
  senderId: string;
  action: 'MOVE' | 'NEW_GAME';
  symbol?: 'X' | 'O';
  squareIndex?: number;
}

@Component({
  selector: 'app-tic-tac-toe-board-ai',
  templateUrl: './tic-tac-toe-board-ai.component.html',
  styleUrl: './tic-tac-toe-board-ai.component.css',
  providers: [
    {
      provide: PAGE_TITLE_LOG,
      useValue: PAGE_GAMES_TIC_TAC_TOE_AI
    },
  ],
  standalone: false
})
export class TicTacToeBoardAiComponent extends BaseReferenceComponent implements OnInit, OnDestroy {
  public readonly LOCAL_HUMAN_VS_COMPUTER_MODE = 6;
  public readonly ONLINE_TWO_PLAYER_MODE = 7;

  gameHistory: number[][] = [];
  currentStep = 0;
  winner = 'In Progress';
  loading = true;
  error = '';
  aiMode = 3;
  temperature = 1.5;

  // Online 2-player state (TTT|v1|... over ChatService)
  public roomId = 'ttt-room-1';
  public mySymbol: 'X' | 'O' = 'X';
  public onlineLog: string[] = [];

  private readonly clientId: string = 'ttt-' + Math.random().toString(36).substring(2, 9);
  private chatSub?: Subscription;
  private animationInterval: any;

  public __languajeList: any;
  public __generateSourceList: any;

  constructor(
    public override configService: ConfigService,
    public override route: ActivatedRoute,
    public override speechService: SpeechService,
    public override backendService: BackendService,
    public ticTacToeEngine: TicTacToeEngine,
    private chatService: ChatService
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

    this.chatSub = this.chatService.onNewMessage.subscribe((rawMsg: unknown) => {
      this.handleIncomingChatMessage(rawMsg);
    });

    this.queryParams();
  }

  ngOnDestroy(): void {
    if (this.animationInterval) {
      clearInterval(this.animationInterval);
      this.animationInterval = null;
    }
    this.chatSub?.unsubscribe();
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

  queryParams(): void {
    this.route.queryParams.subscribe({
      next: (params) => {
        this.__languajeList = new Array();
        this.__languajeList.push(new _languageName(0, '(.NET Core/C++ -> Expert                    ) ', true, "CPP"));
        this.__languajeList.push(new _languageName(1, '(.NET Core/C++ -> Creative                  ) ', false, "CPP"));
        this.__languajeList.push(new _languageName(2, '(.NET Core/C++ -> Min Max                   ) ', false, "CPP"));
        this.__languajeList.push(new _languageName(3, '(.NET Core/C++ -> Random Player             ) ', false, "CPP"));
        this.__languajeList.push(new _languageName(4, '(.NET Core/C++ -> Tensorflow / Python       ) ', false, "PY"));
        this.__languajeList.push(new _languageName(5, '(cpp-httplib / C++ -> Tensorflow / Python   ) ', false, "CWS"));
        this.__languajeList.push(new _languageName(this.LOCAL_HUMAN_VS_COMPUTER_MODE, '(Local TypeScript -> Human vs. Computer     ) ', false, "TS"));
        this.__languajeList.push(new _languageName(this.ONLINE_TWO_PLAYER_MODE, '(Online Socket.io -> Human vs. Human (Chat) ) ', false, "ONLINE"));

        const langName = params['langName'] ? params['langName'] : "";

        if (langName !== '') {
          const normalized = langName.trim().toUpperCase();
          for (let index = 0; index < this.__languajeList.length; index++) {
            if (this.__languajeList[index]._shortName.toUpperCase() === normalized) {
              this.__languajeList[index]._selected = true;
              this.aiMode = this.__languajeList[index]._index;
              break;
            }
          }
        } else {
          this.aiMode = 0;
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
    this.error = '';
    this.currentStep = 0;
    this.winner = 'In Progress';
    this.ticTacToeEngine.initialise();

    if (this.animationInterval) {
      clearInterval(this.animationInterval);
      this.animationInterval = null;
    }

    if (this.isLocalHumanVsComputer) {
      this.loading = false;
      this.gameHistory = [this.getEngineBoardAsNumeric()];
      this.status_message.set('Your turn (X) vs. Computer (O)');
      return;
    }

    if (this.isOnlineTwoPlayer) {
      const activeRoom = this.roomId.trim() || 'ttt-room-1';
      this.loading = false;
      this.gameHistory = [this.getEngineBoardAsNumeric()];
      this.winner = `Online Turn: ${this.ticTacToeEngine.onlineCurrentTurn} | You: ${this.mySymbol}`;
      this.status_message.set(this.winner);

      this.sendPlainTextPacket({
        room: activeRoom,
        senderId: this.clientId,
        action: 'NEW_GAME'
      });
      this.appendOnlineLog(`Started new online round in "${activeRoom}" as ${this.mySymbol}`);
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

    // Online 2-player mode
    if (this.ticTacToeEngine.onlineCurrentTurn !== this.mySymbol) {
      this.winner = `Wait for opponent (${this.ticTacToeEngine.onlineCurrentTurn})`;
      this.status_message.set(this.winner);
      return;
    }

    const applied = this.ticTacToeEngine.applyOnlineMove(index, this.mySymbol);
    if (applied) {
      this.gameHistory = [this.getEngineBoardAsNumeric()];
      this.currentStep = 0;
      this.syncOnlineEngineStatus();

      this.sendPlainTextPacket({
        room: this.roomId.trim() || 'ttt-room-1',
        senderId: this.clientId,
        action: 'MOVE',
        symbol: this.mySymbol,
        squareIndex: index
      });
      this.appendOnlineLog(`You (${this.mySymbol}) -> sq ${index}`);
    }
  }

  public onOnlineRoomChange(newRoom: string): void {
    this.roomId = newRoom;
  }

  public onOnlineSymbolChange(symbol: 'X' | 'O'): void {
    this.mySymbol = symbol;
    if (this.isOnlineTwoPlayer && !this.ticTacToeEngine.winner && !this.ticTacToeEngine.isDraw) {
      this.winner = `Online Turn: ${this.ticTacToeEngine.onlineCurrentTurn} | You: ${this.mySymbol}`;
      this.status_message.set(this.winner);
    }
  }

  private getEngineBoardAsNumeric(): number[] {
    return this.ticTacToeEngine.squares.map((sq) => (sq === 'X' ? 1 : sq === 'O' ? -1 : 0));
  }

  private syncLocalEngineStatus(): void {
    const engineMessage = this.ticTacToeEngine.message();
    if (this.ticTacToeEngine.winner === 'X') {
      this.winner = 'Winner : X (Player)';
      this.status_message.set(engineMessage || this.winner);
      return;
    }
    if (this.ticTacToeEngine.winner === 'O') {
      this.winner = 'Winner : O (Computer)';
      this.status_message.set(engineMessage || this.winner);
      return;
    }
    if (engineMessage === '[DRAW]') {
      this.winner = 'Winner: Draw';
      this.status_message.set(this.winner);
      return;
    }

    this.winner = 'In Progress';
    this.status_message.set('Your turn (X) vs. Computer (O)');
  }

  private syncOnlineEngineStatus(): void {
    if (this.ticTacToeEngine.winner) {
      this.winner = `Winner : ${this.ticTacToeEngine.winner}`;
      this.status_message.set(this.winner);
      return;
    }
    if (this.ticTacToeEngine.isDraw) {
      this.winner = 'Winner: Draw';
      this.status_message.set(this.winner);
      return;
    }

    this.winner = `Online Turn: ${this.ticTacToeEngine.onlineCurrentTurn} | You: ${this.mySymbol}`;
    this.status_message.set(this.winner);
  }

  /**
   * Formats a structured plain-text protocol line and sends it via ChatService.sendMessage().
   * Format: TTT|v1|room=<room>|from=<senderId>|action=<MOVE|NEW_GAME>[|symbol=<X|O>|square=<0..8>]
   */
  private sendPlainTextPacket(packet: PlainTextGamePacket): void {
    const parts = [
      'TTT',
      'v1',
      `room=${packet.room}`,
      `from=${packet.senderId}`,
      `action=${packet.action}`
    ];

    if (packet.action === 'MOVE') {
      if (packet.symbol) parts.push(`symbol=${packet.symbol}`);
      if (typeof packet.squareIndex === 'number') parts.push(`square=${packet.squareIndex}`);
    }

    this.chatService.sendMessage(parts.join('|'));
  }

  /**
   * Parses structured plain-text TTT protocol lines received from ChatService.onNewMessage.
   */
  private parsePlainTextPacket(raw: string): PlainTextGamePacket | null {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('TTT|v1|')) {
      return null;
    }

    const tokens = trimmed.split('|');
    const kv: Record<string, string> = {};
    for (let i = 2; i < tokens.length; i++) {
      const eqIdx = tokens[i].indexOf('=');
      if (eqIdx > 0) {
        const key = tokens[i].slice(0, eqIdx).trim();
        const val = tokens[i].slice(eqIdx + 1).trim();
        kv[key] = val;
      }
    }

    const room = kv['room'];
    const senderId = kv['from'];
    const action = kv['action'];

    if (!room || !senderId || (action !== 'MOVE' && action !== 'NEW_GAME')) {
      return null;
    }

    if (action === 'NEW_GAME') {
      return { room, senderId, action: 'NEW_GAME' };
    }

    const symbol = kv['symbol'] === 'X' || kv['symbol'] === 'O' ? kv['symbol'] : undefined;
    const squareIndex = Number(kv['square']);

    if (!symbol || Number.isNaN(squareIndex) || squareIndex < 0 || squareIndex > 8) {
      return null;
    }

    return {
      room,
      senderId,
      action: 'MOVE',
      symbol,
      squareIndex
    };
  }

  private handleIncomingChatMessage(rawMsg: unknown): void {
    if (!this.isOnlineTwoPlayer || typeof rawMsg !== 'string') {
      return;
    }

    const parsed = this.parsePlainTextPacket(rawMsg);
    if (!parsed) return;
    if (parsed.senderId === this.clientId) return;

    const activeRoom = this.roomId.trim() || 'ttt-room-1';
    if (parsed.room !== activeRoom) return;

    if (parsed.action === 'NEW_GAME') {
      this.ticTacToeEngine.initialise();
      this.gameHistory = [this.getEngineBoardAsNumeric()];
      this.currentStep = 0;
      this.syncOnlineEngineStatus();
      this.appendOnlineLog(`Opponent reset room "${parsed.room}"`);
      return;
    }

    if (parsed.action === 'MOVE' && parsed.symbol && typeof parsed.squareIndex === 'number') {
      const applied = this.ticTacToeEngine.applyOnlineMove(parsed.squareIndex, parsed.symbol);
      if (applied) {
        this.gameHistory = [this.getEngineBoardAsNumeric()];
        this.currentStep = 0;
        this.syncOnlineEngineStatus();
        this.appendOnlineLog(`Opponent (${parsed.symbol}) -> sq ${parsed.squareIndex}`);
      }
    }
  }

  private appendOnlineLog(entry: string): void {
    this.onlineLog = [entry, ...this.onlineLog].slice(0, 5);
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

    const canClickOnline =
      this.isOnlineTwoPlayer &&
      !this.ticTacToeEngine.winner &&
      !this.ticTacToeEngine.isDraw &&
      this.ticTacToeEngine.onlineCurrentTurn === this.mySymbol &&
      !cell;

    if (canClickLocal || canClickOnline) {
      base += ' clickable-cell';
    }
    return base;
  }

  onReplay() {
    this.loadGame();
  }

  onAiModeChange(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLSelectElement) {
      this.aiMode = Number(target.value);
      this.loadGame();
    }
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
      this.winner = `Winner : ${winningSymbol ?? ''}`;
      this.status_message.set(this.winner);
      return this.winner;
    }

    if (engineRef.moveIndex >= engineRef.boardSurface) {
      this.ticTacToeEngine.winner = null;
      this.winner = 'Winner: Draw';
      this.status_message.set(this.winner);
      return this.winner;
    }

    this.ticTacToeEngine.winner = null;
    this.winner = 'In Progress';
    return this.winner;
  }
}
