import { Injectable } from '@angular/core';

export enum TetrisModeCategory {
  MANUAL = 'MANUAL',
  AI = 'AI',
}

export enum TetrisEngineCode {
  TS = 'TS',
  RS = 'RS', // Planned for future implementation
}

export interface TetrisEngineOption {
  code: TetrisEngineCode;
  label: string;
  mode: TetrisModeCategory;
  available: boolean;
  selected: boolean;
}

export interface TetrisModeGroupOption {
  id: TetrisModeCategory;
  label: string;
  defaultEngine: TetrisEngineCode;
  engines: TetrisEngineOption[];
}

export interface AIWeights {
  linesWeight: number;
  heightWeight: number;
  holesWeight: number;
  bumpinessWeight: number;
}

export const PIECE_NAMES: Record<number, string> = {
  1: 'I',
  2: 'O',
  3: 'T',
  4: 'S',
  5: 'Z',
  6: 'J',
  7: 'L',
};

export const BOARD_COLS = 10;
export const BOARD_ROWS = 20;

export const AGGRESSIVE_AI_WEIGHTS: AIWeights = {
  linesWeight: 0.76,
  heightWeight: -0.51,
  holesWeight: -0.36,
  bumpinessWeight: -0.18,
};

export const BALANCED_AI_WEIGHTS: AIWeights = {
  linesWeight: 0.40,
  heightWeight: -1.20,
  holesWeight: -0.80,
  bumpinessWeight: -0.40,
};

export const SURVIVAL_AI_WEIGHTS: AIWeights = {
  linesWeight: 0.20,
  heightWeight: -2.00,
  holesWeight: -1.50,
  bumpinessWeight: -0.60,
};

export const DEFAULT_AI_WEIGHTS: AIWeights = { ...BALANCED_AI_WEIGHTS };

@Injectable({
  providedIn: 'root',
})
export class TetrisEngine {
  readonly cols = BOARD_COLS;
  readonly rows = BOARD_ROWS;

  readonly PIECES: number[][][] = [
    [],
    [[1, 1, 1, 1]],
    [[1, 1], [1, 1]],
    [[0, 1, 0], [1, 1, 1]],
    [[0, 1, 1], [1, 1, 0]],
    [[1, 1, 0], [0, 1, 1]],
    [[1, 0, 0], [1, 1, 1]],
    [[0, 0, 1], [1, 1, 1]],
  ];

  public board: number[][] = [];
  public currentX = 0;
  public currentY = 0;
  public currentPiece: number[][] = [];
  public currentType = 0;
  public nextPieceType = 0;
  public score = 0;
  public lines = 0;
  public level = 1;
  public weights: AIWeights = { ...DEFAULT_AI_WEIGHTS };

  constructor() {
    this.reset();
  }

  public reset(): void {
    this.board = Array.from({ length: this.rows }, () => Array(this.cols).fill(0));
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.nextPieceType = 0;
    this.spawnPiece();
  }

  private randomPieceType(): number {
    return Math.floor(Math.random() * 7) + 1;
  }

  public spawnPiece(): void {
    this.currentType = this.nextPieceType || this.randomPieceType();
    this.nextPieceType = this.randomPieceType();
    this.currentPiece = this.PIECES[this.currentType].map((r) => [...r]);
    this.currentX = Math.floor((this.cols - this.currentPiece[0].length) / 2);
    this.currentY = 0;
  }

  public isGameOver(): boolean {
    return !this.canPlace(this.currentPiece, this.currentX, this.currentY);
  }

  public canPlace(piece: number[][], x: number, y: number): boolean {
    for (let py = 0; py < piece.length; py++) {
      for (let px = 0; px < piece[py].length; px++) {
        if (!piece[py][px]) continue;
        const bx = x + px;
        const by = y + py;
        if (bx < 0 || bx >= this.cols || by >= this.rows) return false;
        if (by >= 0 && this.board[by][bx]) return false;
      }
    }
    return true;
  }

  public moveLeft(): boolean {
    if (this.canPlace(this.currentPiece, this.currentX - 1, this.currentY)) {
      this.currentX--;
      return true;
    }
    return false;
  }

  public moveRight(): boolean {
    if (this.canPlace(this.currentPiece, this.currentX + 1, this.currentY)) {
      this.currentX++;
      return true;
    }
    return false;
  }

  public rotatePiece(piece: number[][]): number[][] {
    const rows = piece.length;
    const cols = piece[0].length;
    const rotated = Array.from({ length: cols }, () => Array(rows).fill(0));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        rotated[c][rows - 1 - r] = piece[r][c];
      }
    }
    return rotated;
  }

  public tryRotate(): number | null {
    const rotated = this.rotatePiece(this.currentPiece);
    for (const dx of [0, -1, 1, -2, 2]) {
      if (this.canPlace(rotated, this.currentX + dx, this.currentY)) {
        this.currentPiece = rotated;
        this.currentX += dx;
        return dx;
      }
    }
    return null;
  }

  /** Writes the active piece onto the board without clearing lines yet. */
  public stampCurrentPiece(): void {
    for (let py = 0; py < this.currentPiece.length; py++) {
      for (let px = 0; px < this.currentPiece[py].length; px++) {
        if (this.currentPiece[py][px]) {
          const bx = this.currentX + px;
          const by = this.currentY + py;
          if (by >= 0 && by < this.rows && bx >= 0 && bx < this.cols) {
            this.board[by][bx] = this.currentType;
          }
        }
      }
    }
  }

  /** Returns row indices that are completely filled. */
  public getCompletedRows(): number[] {
    const fullRows: number[] = [];
    for (let y = 0; y < this.rows; y++) {
      if (this.board[y].every((c) => c !== 0)) {
        fullRows.push(y);
      }
    }
    return fullRows;
  }

  /** Removes specified full rows, updates score/lines/level, and returns points gained. */
  public resolveRows(rowsToClear: number[]): number {
    const cleared = rowsToClear.length;
    if (cleared === 0) return 0;

    const sortedDesc = [...rowsToClear].sort((a, b) => b - a);
    for (const rowIndex of sortedDesc) {
      if (rowIndex >= 0 && rowIndex < this.rows) {
        this.board.splice(rowIndex, 1);
        this.board.unshift(Array(this.cols).fill(0));
      }
    }

    const pts = [0, 100, 300, 500, 800][Math.min(cleared, 4)] * this.level;
    this.score += pts;
    this.lines += cleared;
    this.level = Math.floor(this.lines / 10) + 1;
    return pts;
  }

  public getHardDropTargetY(): number {
    let targetY = this.currentY;
    while (this.canPlace(this.currentPiece, this.currentX, targetY + 1)) {
      targetY++;
    }
    return targetY;
  }

  public findBestPlacement(): { targetX: number; rotationsLeft: number } | null {
    let bestScore = -Infinity;
    let bestX = this.currentX;
    let bestRotations = 0;

    let piece = this.currentPiece.map((r) => [...r]);

    for (let rot = 0; rot < 4; rot++) {
      const cols = piece[0].length;
      for (let x = -1; x <= this.cols - cols + 1; x++) {
        let y = 0;
        while (this.canPlace(piece, x, y + 1)) y++;
        if (!this.canPlace(piece, x, y)) continue;

        const simBoard = this.board.map((r) => [...r]);
        for (let py = 0; py < piece.length; py++) {
          for (let px = 0; px < piece[py].length; px++) {
            if (piece[py][px]) {
              const bx = x + px;
              const by = y + py;
              if (by >= 0 && by < this.rows && bx >= 0 && bx < this.cols) {
                simBoard[by][bx] = 1;
              }
            }
          }
        }

        const score = this.evaluateBoard(simBoard);
        if (score > bestScore) {
          bestScore = score;
          bestX = x;
          bestRotations = rot;
        }
      }
      piece = this.rotatePiece(piece);
    }

    return { targetX: bestX, rotationsLeft: bestRotations };
  }

  private evaluateBoard(board: number[][]): number {
    const w = this.weights;

    let linesCleared = 0;
    for (const row of board) {
      if (row.every((c) => c !== 0)) linesCleared++;
    }

    const heights = Array(this.cols).fill(0);
    for (let x = 0; x < this.cols; x++) {
      for (let y = 0; y < this.rows; y++) {
        if (board[y][x]) {
          heights[x] = this.rows - y;
          break;
        }
      }
    }
    const aggregateHeight = heights.reduce((a, b) => a + b, 0);

    let holes = 0;
    for (let x = 0; x < this.cols; x++) {
      let filled = false;
      for (let y = 0; y < this.rows; y++) {
        if (board[y][x]) filled = true;
        else if (filled) holes++;
      }
    }

    let bumpiness = 0;
    for (let x = 0; x < this.cols - 1; x++) {
      bumpiness += Math.abs(heights[x] - heights[x + 1]);
    }

    return (
      w.linesWeight * linesCleared +
      w.heightWeight * aggregateHeight +
      w.holesWeight * holes +
      w.bumpinessWeight * bumpiness
    );
  }
}
