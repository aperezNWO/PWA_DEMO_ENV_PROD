import { Injectable, signal } from "@angular/core";

// ═══════════════════════════════════════════
// CONSOLIDATED ENUMERATIONS & ENGINE TYPES
// ═══════════════════════════════════════════
export enum TicTacToeModeId {
  AI_EXPERT_NEURAL = 0,
  AI_TENSORFLOW_DOTNET = 4,
  AI_TENSORFLOW_CPP_WS = 5,
  LOCAL_HUMAN_VS_COMPUTER = 6,
  ONLINE_TWO_PLAYER = 7,
  LOCAL_HUMAN_VS_COMPUTER_WASM = 8,
  AI_AUTOPLAY_WASM = 9
}

export enum GameModeCategory {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
  AI_SELF_PLAY = 'AI_SELF_PLAY',
}

export enum EngineCode {
  JS = 'JS',
  TS = 'TS',
  CPP = 'CPP',
  PY = 'PY',
  CWS = 'CWS',
  WASM = 'WASM'
}

export interface EngineOption {
  modeId: TicTacToeModeId;
  label: string;
  shortName: EngineCode;
  selected: boolean;
}

export interface ModeGroupOption {
  id: GameModeCategory;
  label: string;
  defaultModeId: TicTacToeModeId;
  engines: EngineOption[];
}

export type CellSymbol = 'X' | 'O' | null;

@Injectable({
  providedIn: 'root'
})
export class TicTacToeEngine {
  public readonly COMPUTER: number = 1;
  public readonly HUMAN: number = 2;
  public readonly COMPUTERMOVE: CellSymbol = 'O';
  public readonly HUMANMOVE: CellSymbol = 'X';
  public readonly boardSurface: number = 9;
  private readonly SIDE: number = 3;
  private whoseTurn: number = this.HUMAN;
  public moveIndex: number = 0;
  public board: CellSymbol[][] = [];
  public winner: CellSymbol = null;
  public isDraw: boolean = false;
  public squares: CellSymbol[] = Array(this.boardSurface).fill(null);
  public message = signal<string>('');

  // Online 2-player state
  public onlineCurrentTurn: 'X' | 'O' = 'X';

  constructor() {
    this.initialise();
  }

  initialise(): void {
    this.squares = Array(this.boardSurface).fill(null);
    this.board = [];

    for (let i = 0; i < this.SIDE; i++) {
      const row: CellSymbol[] = [];
      for (let j = 0; j < this.SIDE; j++) {
        row.push(null);
      }
      this.board.push(row);
    }

    this.winner = null;
    this.isDraw = false;
    this.moveIndex = 0;
    this.onlineCurrentTurn = 'X';
    this.message.set('');
  }

  declareWinner(whoseTurn: number): void {
    if (whoseTurn == this.COMPUTER) {
      this.message.set("[COMPUTER WON]");
      this.winner = this.COMPUTERMOVE;
    } else {
      this.message.set("[PLAYER WON]");
      this.winner = this.HUMANMOVE;
    }
  }

  public declareOnlineWinner(symbol: 'X' | 'O'): void {
    this.winner = symbol;
    this.message.set(`[PLAYER ${symbol} WON]`);
  }

  rowCrossed(board: CellSymbol[][]) {
    for (let i = 0; i < this.SIDE; i++) {
      if (
        board[i][0] == board[i][1] &&
        board[i][1] == board[i][2] &&
        board[i][0] != null
      )
        return true;
    }
    return false;
  }

  columnCrossed(board: CellSymbol[][]) {
    for (let i = 0; i < this.SIDE; i++) {
      if (
        board[0][i] == board[1][i] &&
        board[1][i] == board[2][i] &&
        board[0][i] != null
      )
        return true;
    }
    return false;
  }

  diagonalCrossed(board: CellSymbol[][]) {
    if (
      board[0][0] == board[1][1] &&
      board[1][1] == board[2][2] &&
      board[0][0] != null
    )
      return true;
    if (
      board[0][2] == board[1][1] &&
      board[1][1] == board[2][0] &&
      board[0][2] != null
    )
      return true;
    return false;
  }

  gameOver(board: CellSymbol[][]) {
    return (
      this.rowCrossed(board) ||
      this.columnCrossed(board) ||
      this.diagonalCrossed(board)
    );
  }

  minimax(board: CellSymbol[][], depth: number, isAI: boolean): number | undefined {
    let score: number | undefined = 0;
    let bestScore: number | undefined = 0;

    if (this.gameOver(board) == true) {
      if (isAI == true) return -1;
      if (isAI == false) return +1;
    }

    if (depth < 9) {
      if (isAI == true) {
        bestScore = -999;
        for (let i = 0; i < this.SIDE; i++) {
          for (let j = 0; j < this.SIDE; j++) {
            if (board[i][j] == null) {
              board[i][j] = this.COMPUTERMOVE;
              score = this.minimax(board, depth + 1, false);
              board[i][j] = null;
              if (score! > bestScore!) {
                bestScore = score;
              }
            }
          }
        }
        return bestScore;
      } else {
        bestScore = 999;
        for (let i = 0; i < this.SIDE; i++) {
          for (let j = 0; j < this.SIDE; j++) {
            if (board[i][j] == null) {
              board[i][j] = this.HUMANMOVE;
              score = this.minimax(board, depth + 1, true);
              board[i][j] = null;
              if (score! < bestScore!) {
                bestScore = score;
              }
            }
          }
        }
        return bestScore;
      }
    } else {
      return 0;
    }
  }

  bestMove(board: CellSymbol[][], moveIndex: number): number {
    let x = -1;
    let y = -1;
    let score: number | undefined = 0;
    let bestScore: number | undefined = -999;

    for (let i = 0; i < this.SIDE; i++) {
      for (let j = 0; j < this.SIDE; j++) {
        if (board[i][j] == null) {
          board[i][j] = this.COMPUTERMOVE;
          score = this.minimax(board, moveIndex + 1, false);
          board[i][j] = null;
          if (score! > bestScore!) {
            bestScore = score;
            x = i;
            y = j;
          }
        }
      }
    }
    return ((x * 3) + y);
  }

  public doPlay(p_whoseTurn: number, p_Move: CellSymbol, p_n: number): void {
    this.whoseTurn = p_whoseTurn;

    let n: number = 0;
    switch (p_whoseTurn) {
      case this.COMPUTER:
        n = Math.abs(this.bestMove(this.board, this.moveIndex));
        break;
      case this.HUMAN:
        n = p_n;
        break;
    }

    let x: number = Math.floor(n / this.SIDE);
    let y: number = Math.floor(n % this.SIDE);

    this.board[x][y] = p_Move;
    this.squares[n] = p_Move;
    this.moveIndex++;
  }

  _declareWinner(): boolean {
    let gameRunning: boolean = (this.gameOver(this.board) == false);

    if ((gameRunning && (this.moveIndex != this.boardSurface)) == false) {
      if (gameRunning && this.moveIndex == this.boardSurface) {
        this.message.set("[DRAW]");
        this.isDraw = true;
        this.winner = null;
      } else {
        this.declareWinner(this.whoseTurn);
      }
      return true;
    } else {
      return false;
    }
  }

  /**
   * Evaluates win/draw state for online 2-player mode.
   */
  public evaluateOnlineEndState(lastSymbol: 'X' | 'O'): boolean {
    if (this.gameOver(this.board)) {
      this.declareOnlineWinner(lastSymbol);
      return true;
    }
    if (this.moveIndex >= this.boardSurface) {
      this.isDraw = true;
      this.winner = null;
      this.message.set("[DRAW]");
      return true;
    }
    return false;
  }

  /**
   * Places a move ('X' or 'O') on square `n` for online mode without triggering Computer Minimax.
   */
  public applyOnlineMove(n: number, symbol: 'X' | 'O'): boolean {
    if (n < 0 || n >= this.boardSurface) return false;
    if (this.squares[n] || this.winner || this.isDraw) return false;
    if (symbol !== this.onlineCurrentTurn) return false;

    const x = Math.floor(n / this.SIDE);
    const y = Math.floor(n % this.SIDE);

    this.board[x][y] = symbol;
    this.squares[n] = symbol;
    this.moveIndex++;

    const finished = this.evaluateOnlineEndState(symbol);
    if (!finished) {
      this.onlineCurrentTurn = symbol === 'X' ? 'O' : 'X';
      this.message.set(`[ONLINE TURN: ${this.onlineCurrentTurn}]`);
    }
    return true;
  }

  /**
   * Rebuilds `board`, `squares`, and `moveIndex` from a flat numeric snapshot
   * (1 = X, -1 = O, 0 = empty) for replay/history steps.
   */
  public syncFromNumericBoard(flatBoard: number[]): void {
    this.initialise();
    if (!flatBoard || flatBoard.length < this.boardSurface) {
      return;
    }

    let playedMoves = 0;
    for (let i = 0; i < this.boardSurface; i++) {
      const val = flatBoard[i] ?? 0;
      const cell: CellSymbol = val === 1 ? 'X' : val === -1 ? 'O' : null;
      const x = Math.floor(i / this.SIDE);
      const y = Math.floor(i % this.SIDE);
      this.board[x][y] = cell;
      this.squares[i] = cell;
      if (cell !== null) {
        playedMoves++;
      }
    }
    this.moveIndex = playedMoves;
  }

  /**
   * Mirrors a Rust WASM snapshot (1 = X, -1 = O, 0 = empty) into the engine
   * so existing templates keep reading `squares`, `winner`, `isDraw`, and `message`.
   */
  public applyWasmSnapshot(
    wasmBoard: number[],
    winnerCode: number,
    isDraw: boolean,
    moveCount: number,
    statusPrefix: string = 'WASM AUTOPLAY'
  ): void {
    this.syncFromNumericBoard(wasmBoard);
    this.moveIndex = moveCount;
    this.isDraw = isDraw;

    if (winnerCode === 1) {
      this.winner = 'X';
      this.message.set(`[${statusPrefix}: X WON]`);
    } else if (winnerCode === -1) {
      this.winner = 'O';
      this.message.set(`[${statusPrefix}: O WON]`);
    } else if (isDraw) {
      this.winner = null;
      this.message.set(`[${statusPrefix}: DRAW]`);
    } else {
      this.winner = null;
      this.message.set(`[${statusPrefix}: MOVE ${moveCount}/9]`);
    }
  }

  makeHumanMove(n: number) {
    this.doPlay(this.HUMAN, this.HUMANMOVE, n);
  }

  makeComputerMove(): void {
    this.doPlay(this.COMPUTER, this.COMPUTERMOVE, 0);
  }

  makeMove(n: number) {
    if (this.squares[n] || this.winner) {
      return;
    }

    this.makeHumanMove(n);

    if (this._declareWinner() == false) {
      this.makeComputerMove();
      this._declareWinner();
    }
  }
}
