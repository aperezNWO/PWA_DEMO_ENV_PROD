import {
  Component,
  OnInit,
  OnDestroy,
  HostListener,
  inject,
  signal,
  computed,
  effect,
  untracked,
  afterNextRender,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

import { BackendService } from 'src/app/_services/BackendService/backend.service';
import { SpeechService } from 'src/app/_services/__Utils/SpeechService/speech.service';
import { ConfigService } from 'src/app/_services/__Utils/ConfigService/config.service';
import { TetrisService } from 'src/app/_services/__Games/TetrisService/tetris.service';
import {
  TetrisEngine,
  TetrisModeCategory,
  TetrisEngineCode,
  TetrisModeGroupOption,
  TetrisEngineOption,
  AIWeights,
  PIECE_NAMES,
  BOARD_COLS,
  BOARD_ROWS,
  AGGRESSIVE_AI_WEIGHTS,
  BALANCED_AI_WEIGHTS,
  SURVIVAL_AI_WEIGHTS,
  DEFAULT_AI_WEIGHTS,
} from 'src/app/_engines/tetris.engine';
import {
  PAGE_GAMES_TETRIS_AI,
  PAGE_TITLE_LOG,
  PAGE_TITLE_NO_SOUND,
} from 'src/app/_models/common';
import { BaseReferenceComponent } from 'src/app/_components/base-reference/base-reference.component';
import { SharedModule } from 'src/app/_modules/shared/shared.module';

export interface TetrisState {
  boardMatrix: number[][];
  score: number;
  lines: number;
  level: number;
  nextPiece: number;
  gameOver: boolean;
}

type StrategyProfile = 'aggressive' | 'balanced' | 'survival';

interface AiPlacementPlan {
  pieceType: number;
  targetX: number;
  rotationsLeft: number;
}

@Component({
  selector: 'app-game-tetris',
  templateUrl: './game-tetris-ai.component.html',
  styleUrl: './game-tetris-ai.component.css',
  standalone: true,
  providers: [{ provide: PAGE_TITLE_LOG, useValue: PAGE_GAMES_TETRIS_AI }],
  imports: [CommonModule, SharedModule, ReactiveFormsModule],
})
export class GameTetrisAIComponent extends BaseReferenceComponent implements OnInit, OnDestroy {
  readonly BOARD_COLS = BOARD_COLS;
  readonly BOARD_ROWS = BOARD_ROWS;
  readonly TetrisModeCategory = TetrisModeCategory;

  readonly tetrisService = inject(TetrisService);
  readonly tetrisEngine = inject(TetrisEngine);

  private readonly isReadySignal = signal<boolean>(false);
  readonly initializationAttempted = signal<boolean>(false);
  readonly isGameReady = computed(() => this.isReadySignal());
  readonly wasmReady = signal<boolean>(true);

  public isMobile = false;

  // AI Game Loop & High Score state
  readonly gameLoopEnabled = signal<boolean>(true);
  readonly highScore = signal<number>(0);
  readonly loopCountdown = signal<number | null>(null);
  private loopCountdownTimerId: ReturnType<typeof setInterval> | null = null;
  private loopRestartTimeoutId: ReturnType<typeof setTimeout> | null = null;

  // Default to MANUAL + TS when no query params are present
  readonly selectedMode = signal<TetrisModeCategory>(TetrisModeCategory.MANUAL);
  readonly selectedEngine = signal<TetrisEngineCode>(TetrisEngineCode.TS);

  readonly modeGroups: TetrisModeGroupOption[] = [
    {
      id: TetrisModeCategory.MANUAL,
      label: 'Manual (Keyboard)',
      defaultEngine: TetrisEngineCode.TS,
      engines: [
        {
          code: TetrisEngineCode.TS,
          label: 'TypeScript',
          mode: TetrisModeCategory.MANUAL,
          available: true,
          selected: true,
        },
        {
          code: TetrisEngineCode.RS,
          label: 'Rust (Planned)',
          mode: TetrisModeCategory.MANUAL,
          available: false,
          selected: false,
        },
      ],
    },
    {
      id: TetrisModeCategory.AI,
      label: '(Heuristic / Greedy Search)',
      defaultEngine: TetrisEngineCode.TS,
      engines: [
        {
          code: TetrisEngineCode.TS,
          label: 'TypeScript',
          mode: TetrisModeCategory.AI,
          available: true,
          selected: false,
        },
        {
          code: TetrisEngineCode.RS,
          label: 'Rust WASM',
          mode: TetrisModeCategory.AI,
          available: true,
          selected: false,
        },
      ],
    },
  ];

  readonly activeEngines = computed<TetrisEngineOption[]>(() => {
    const mode = this.selectedMode();
    const activeEng = this.selectedEngine();
    const isWasmAvailable = this.wasmReady();
    const group = this.modeGroups.find((g) => g.id === mode) ?? this.modeGroups[0];

    return group.engines.map((eng) => {
      const available =
        mode === TetrisModeCategory.AI && eng.code === TetrisEngineCode.RS
          ? isWasmAvailable
          : eng.available;
      return {
        ...eng,
        available,
        selected: eng.code === activeEng,
      };
    });
  });

  readonly isAiMode = computed(() => this.selectedMode() === TetrisModeCategory.AI);
  readonly isManualMode = computed(() => this.selectedMode() === TetrisModeCategory.MANUAL);

  // Row-clear highlight & floating score popup state
  readonly clearingRows = signal<number[]>([]);
  readonly lastScoreDelta = signal<number | null>(null);
  readonly isResolvingRows = computed(() => this.clearingRows().length > 0);

  private readonly _state = signal<TetrisState>({
    boardMatrix: [],
    score: 0,
    lines: 0,
    level: 1,
    nextPiece: 0,
    gameOver: false,
  });

  readonly boardMatrix = computed(() => this._state().boardMatrix);
  readonly score = computed(() => this._state().score);
  readonly lines = computed(() => this._state().lines);
  readonly level = computed(() => this._state().level);
  readonly nextPiece = computed(() => this._state().nextPiece);
  readonly gameOver = computed(() => this._state().gameOver);

  private readonly _aiWeights = signal<AIWeights>({ ...DEFAULT_AI_WEIGHTS });
  readonly aiWeights = this._aiWeights.asReadonly();
  readonly linesWeight = computed(() => this._aiWeights().linesWeight);
  readonly heightWeight = computed(() => this._aiWeights().heightWeight);
  readonly holesWeight = computed(() => this._aiWeights().holesWeight);
  readonly bumpinessWeight = computed(() => this._aiWeights().bumpinessWeight);

  private readonly _currentMode = signal<StrategyProfile>('balanced');
  readonly currentMode = computed(() => this._currentMode());

  private readonly _showAiPanel = signal<boolean>(false);
  readonly showAiPanel = computed(() => this._showAiPanel());

  // Animation, AI plan, & row-clear timer state
  private visualY = 0;
  private visualRotation = 0;
  private targetRotation = 0;
  private isAnimating = false;
  private animationFrameId: number | null = null;
  private animationStartTime = 0;
  private animationStartY = 0;
  private animationTargetY = 0;
  private animationOnComplete: (() => void) | null = null;
  private pendingRotation = 0;
  private aiPlan: AiPlacementPlan | null = null;
  private rowClearTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private scoreBadgeTimeoutId: ReturnType<typeof setTimeout> | null = null;

  private dropIntervalId: ReturnType<typeof setInterval> | null = null;
  private aiIntervalId: ReturnType<typeof setInterval> | null = null;
  private aiStepInProgress = false;
  private querySub$?: Subscription;

  constructor() {
    super(
      inject(ConfigService),
      inject(BackendService),
      inject(ActivatedRoute),
      inject(SpeechService),
      PAGE_TITLE_NO_SOUND
    );

    effect(() => {
      const weights = { ...this._aiWeights() };
      this.tetrisEngine.weights = weights;
      this.tetrisService.setWasmWeights(weights);
    });

    effect(() => {
      const isOver = this.gameOver();
      const aiActive = this.isAiMode();
      const loopOn = this.gameLoopEnabled();

      if (isOver) {
        const autoWasRunning = untracked(() => this.tetrisService.isAutoPlaying());
        this._stopLoops();
        this._stopAnimation();
        if (autoWasRunning) {
          untracked(() => this.tetrisService.stopAutoPlay());
        }
        if (aiActive && loopOn) {
          this._startLoopCountdown(3);
        }
      }
    });

    afterNextRender(() => {
      this.detectMobileViewport();
      void this.initializeGame();
    });
  }

  ngOnInit(): void {
    this.detectMobileViewport();
    this.queryParams();
  }

  ngOnDestroy(): void {
    this.querySub$?.unsubscribe();
    this._clearLoopCountdown();
    this._stopLoops();
    this._stopAnimation();
    this._clearRowHighlightTimers();
    if (this.tetrisService.isAutoPlaying()) {
      this.tetrisService.stopAutoPlay();
    }
  }

  public onToggleGameLoop(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.gameLoopEnabled.set(checked);
    if (!checked) {
      this._clearLoopCountdown();
    } else if (this.isAiMode()) {
      this.highScore.update((prev) => Math.max(prev, this.score()));
      if (this.gameOver()) {
        this._startLoopCountdown(3);
      }
    }
  }

  private _startLoopCountdown(seconds: number): void {
    this._clearLoopCountdown();
    let remaining = seconds;
    this.loopCountdown.set(remaining);

    this.loopCountdownTimerId = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        this.loopCountdown.set(remaining);
      } else {
        this.loopCountdown.set(0);
        if (this.loopCountdownTimerId !== null) {
          clearInterval(this.loopCountdownTimerId);
          this.loopCountdownTimerId = null;
        }
        this.loopRestartTimeoutId = setTimeout(() => {
          this.loopRestartTimeoutId = null;
          this.loopCountdown.set(null);
          if (this.gameLoopEnabled() && this.isAiMode()) {
            this.reset({ preserveHighScore: true });
            this.tetrisService.startAutoPlay();
            this._startAiLoops();
          }
        }, 400);
      }
    }, 1000);
  }

  private _clearLoopCountdown(): void {
    if (this.loopCountdownTimerId !== null) {
      clearInterval(this.loopCountdownTimerId);
      this.loopCountdownTimerId = null;
    }
    if (this.loopRestartTimeoutId !== null) {
      clearTimeout(this.loopRestartTimeoutId);
      this.loopRestartTimeoutId = null;
    }
    this.loopCountdown.set(null);
  }

  @HostListener('window:resize')
  onResize(): void {
    this.detectMobileViewport();
  }

  private detectMobileViewport(): void {
    if (typeof window === 'undefined') {
      this.isMobile = false;
      return;
    }
    const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );
    const isTouchDevice =
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
      window.matchMedia?.('(pointer: coarse)').matches === true;

    this.isMobile = uaMobile || isTouchDevice || window.innerWidth <= 1024;
  }

  public canManualControl(): boolean {
    return (
      this.isGameReady() &&
      this.isManualMode() &&
      !this.gameOver() &&
      !this.isResolvingRows()
    );
  }

  public moveLeft(): void {
    if (!this.canManualControl() || this.isAnimating) return;
    if (this.tetrisEngine.moveLeft()) {
      this._syncState();
    }
  }

  public moveRight(): void {
    if (!this.canManualControl() || this.isAnimating) return;
    if (this.tetrisEngine.moveRight()) {
      this._syncState();
    }
  }

  public rotate(): void {
    if (!this.canManualControl()) return;
    void this._tryRotate();
  }

  public moveDown(): void {
    if (!this.canManualControl() || this.isAnimating) return;
    this._tryMoveDown();
  }

  public hardDrop(): void {
    if (!this.canManualControl() || this.isAnimating) return;
    this._hardDrop();
  }

  private hasValue(val: unknown): boolean {
    return val !== undefined && val !== null && String(val).trim() !== '';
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

  private parseModeQuery(rawMode: unknown): TetrisModeCategory {
    if (!this.hasValue(rawMode)) {
      return TetrisModeCategory.MANUAL;
    }

    const normalized = String(rawMode).trim().toUpperCase();
    switch (normalized) {
      case '1':
      case TetrisModeCategory.MANUAL:
        return TetrisModeCategory.MANUAL;
      case '2':
      case TetrisModeCategory.AI:
        return TetrisModeCategory.AI;
      default:
        return TetrisModeCategory.MANUAL;
    }
  }

  private parseEngineQuery(rawEngine: unknown, mode: TetrisModeCategory): TetrisEngineCode {
    const group = this.modeGroups.find((g) => g.id === mode) ?? this.modeGroups[0];

    if (!this.hasValue(rawEngine)) {
      return group.defaultEngine;
    }

    const normalized = String(rawEngine).trim().toUpperCase();
    if (
      mode === TetrisModeCategory.AI &&
      (normalized === TetrisEngineCode.RS || normalized === 'WASM' || normalized === 'RUST') &&
      this.wasmReady()
    ) {
      return TetrisEngineCode.RS;
    }
    if (normalized === TetrisEngineCode.TS) {
      return TetrisEngineCode.TS;
    }

    return group.defaultEngine;
  }

  queryParams(): void {
    this.querySub$ = this.route.queryParams.subscribe({
      next: (params) => {
        const effective = this.getEffectiveQueryParams(params);
        const resolvedMode = this.parseModeQuery(effective.mode);
        const resolvedEngine = this.parseEngineQuery(effective.engine, resolvedMode);

        const modeChanged =
          this.selectedMode() !== resolvedMode || this.selectedEngine() !== resolvedEngine;

        this.selectedMode.set(resolvedMode);
        this.selectedEngine.set(resolvedEngine);

        if (resolvedMode === TetrisModeCategory.MANUAL) {
          this._showAiPanel.set(false);
          this.gameLoopEnabled.set(false);
          this._clearLoopCountdown();
        }

        if (this.isGameReady() && modeChanged) {
          this.reset();
        }
      },
    });
  }

  async initializeGame(): Promise<void> {
    try {
      this._clearLoopCountdown();
      this._clearRowHighlightTimers();
      this.clearingRows.set([]);
      this.lastScoreDelta.set(null);
      this.highScore.set(0);
      this.aiPlan = null;

      const wasmOk = await this.tetrisService.initWasmTetris();
      this.wasmReady.set(wasmOk);
      this.tetrisService.setWasmWeights(this._aiWeights());

      this.tetrisEngine.reset();
      this._resetVisualState();
      this._syncState();
      this.isReadySignal.set(true);
      this._configureLoopsForMode();
    } catch (err) {
      console.error('Tetris init error:', err);
      this.initializationAttempted.set(true);
    }
  }

  private _resetVisualState(): void {
    this.visualY = this.tetrisEngine.currentY;
    this.visualRotation = 0;
    this.targetRotation = 0;
    this.pendingRotation = 0;
    this.isAnimating = false;
  }

  private _clearRowHighlightTimers(): void {
    if (this.rowClearTimeoutId !== null) {
      clearTimeout(this.rowClearTimeoutId);
      this.rowClearTimeoutId = null;
    }
    if (this.scoreBadgeTimeoutId !== null) {
      clearTimeout(this.scoreBadgeTimeoutId);
      this.scoreBadgeTimeoutId = null;
    }
  }

  private _showScoreGain(points: number): void {
    if (points <= 0) return;
    if (this.scoreBadgeTimeoutId !== null) {
      clearTimeout(this.scoreBadgeTimeoutId);
    }
    this.lastScoreDelta.set(points);
    this.scoreBadgeTimeoutId = setTimeout(() => {
      this.lastScoreDelta.set(null);
      this.scoreBadgeTimeoutId = null;
    }, 950);
  }

  onModeChange(event: Event): void {
    const mode = (event.target as HTMLSelectElement).value as TetrisModeCategory;
    const group = this.modeGroups.find((g) => g.id === mode);
    if (!group) return;

    this.selectedMode.set(mode);

    const currentEng = this.selectedEngine();
    const validEng = this.activeEngines().find((e) => e.code === currentEng && e.available);
    this.selectedEngine.set(validEng ? validEng.code : group.defaultEngine);

    if (mode === TetrisModeCategory.MANUAL) {
      this._showAiPanel.set(false);
      this.gameLoopEnabled.set(false);
      this._clearLoopCountdown();
    }

    this.reset();
  }

  onEngineChange(event: Event): void {
    const code = (event.target as HTMLSelectElement).value as TetrisEngineCode;
    const option = this.activeEngines().find((e) => e.code === code && e.available);
    if (!option) return;

    this.selectedEngine.set(code);
    this.reset();
  }

  private _configureLoopsForMode(): void {
    this._stopLoops();
    if (this.tetrisService.isAutoPlaying()) {
      this.tetrisService.stopAutoPlay();
    }

    if (this.gameOver()) return;

    if (this.isManualMode()) {
      const dropMs = Math.max(120, 750 - (this.tetrisEngine.level - 1) * 65);
      this.dropIntervalId = setInterval(() => {
        if (!this.gameOver() && !this.isResolvingRows()) {
          this._tryMoveDown();
        }
      }, dropMs);
    }
  }

  isRowClearing(rowIndex: number): boolean {
    return this.clearingRows().includes(rowIndex);
  }

  getPieceMatrix(type: number): number[][] {
    if (type === this.tetrisEngine.currentType) {
      return this.tetrisEngine.currentPiece;
    }
    if (type < 1 || type >= this.tetrisEngine.PIECES.length) return [];
    return this.tetrisEngine.PIECES[type] || [];
  }

  get currentPieceX(): number {
    return this.tetrisEngine.currentX;
  }

  get currentPieceY(): number {
    return this.isAnimating ? this.visualY : this.tetrisEngine.currentY;
  }

  get currentPieceType(): number {
    return this.tetrisEngine.currentType;
  }

  get currentPieceRotation(): number {
    return this.visualRotation;
  }

  get animating(): boolean {
    return this.isAnimating;
  }

  getRotationOrigin(): string {
    const piece = this.getPieceMatrix(this.currentPieceType);
    if (!piece.length) return 'center';
    const centerX = (piece[0].length * 22) / 2;
    const centerY = (piece.length * 22) / 2;
    return `${centerX}px ${centerY}px`;
  }

  getPieceTopPx(): number {
    const previewOffset = !this.gameOver() && this.boardMatrix().length > 0 ? 26 : 8;
    return this.currentPieceY * 22 + previewOffset;
  }

  getPieceLeftPx(): number {
    return this.currentPieceX * 22 + 8;
  }

  private _startAnimation(
    fromY: number,
    toY: number,
    rotationSteps: number,
    onComplete: () => void
  ): void {
    this._stopAnimation();

    this.animationStartY = fromY;
    this.animationTargetY = toY;
    this.animationStartTime = performance.now();
    this.animationOnComplete = onComplete;
    this.isAnimating = true;
    this.pendingRotation = rotationSteps;

    if (rotationSteps > 0) {
      this.targetRotation = this.visualRotation + rotationSteps * 90;
    }

    const animate = (currentTime: number) => {
      const elapsed = currentTime - this.animationStartTime;
      const duration = 150;
      const progress = Math.min(elapsed / duration, 1);
      const eased = progress * (2 - progress);

      this.visualY = this.animationStartY + (this.animationTargetY - this.animationStartY) * eased;

      if (this.pendingRotation > 0) {
        const rotationProgress = Math.min(progress * 1.5, 1);
        const rotationEased = rotationProgress * (2 - rotationProgress);
        const startRot = this.targetRotation - this.pendingRotation * 90;
        this.visualRotation = startRot + this.pendingRotation * 90 * rotationEased;
      }

      this._syncState();

      if (progress < 1) {
        this.animationFrameId = requestAnimationFrame(animate);
      } else {
        this.animationFrameId = null;
        this.isAnimating = false;
        this.visualY = toY;
        this.visualRotation = this.targetRotation;
        this.pendingRotation = 0;
        this._syncState();
        this.animationOnComplete?.();
        this.animationOnComplete = null;
      }
    };

    this.animationFrameId = requestAnimationFrame(animate);
  }

  private _stopAnimation(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    this.isAnimating = false;
    this.animationOnComplete = null;
  }

  private _syncState(): void {
    const currentScore = this.tetrisEngine.score;
    if (this.isAiMode() && this.gameLoopEnabled()) {
      this.highScore.update((prev) => Math.max(prev, currentScore));
    }
    this._state.set({
      boardMatrix: this.tetrisEngine.board.map((r) => [...r]),
      score: currentScore,
      lines: this.tetrisEngine.lines,
      level: this.tetrisEngine.level,
      nextPiece: this.tetrisEngine.nextPieceType,
      gameOver: this.tetrisEngine.isGameOver(),
    });
  }

  private _tryMoveDown(): void {
    if (this.isAnimating || this.isResolvingRows()) return;

    if (
      this.tetrisEngine.canPlace(
        this.tetrisEngine.currentPiece,
        this.tetrisEngine.currentX,
        this.tetrisEngine.currentY + 1
      )
    ) {
      const fromY = this.tetrisEngine.currentY;
      const toY = fromY + 1;

      this._startAnimation(fromY, toY, 0, () => {
        this.tetrisEngine.currentY = toY;
        this._syncState();
      });
    } else {
      this._lockPiece();
    }
  }

  private _lockPiece(): void {
    while (this.pendingRotation > 0) {
      this.tetrisEngine.currentPiece = this.tetrisEngine.rotatePiece(this.tetrisEngine.currentPiece);
      this.pendingRotation--;
    }
    this.visualRotation = 0;
    this.targetRotation = 0;
    this.aiPlan = null;

    this.tetrisEngine.stampCurrentPiece();
    const completedRows = this.tetrisEngine.getCompletedRows();

    if (completedRows.length > 0) {
      this.tetrisEngine.currentPiece = [];
      this.clearingRows.set(completedRows);
      this._syncState();

      if (this.rowClearTimeoutId !== null) {
        clearTimeout(this.rowClearTimeoutId);
      }

      this.rowClearTimeoutId = setTimeout(() => {
        this.rowClearTimeoutId = null;
        const pointsEarned = this.tetrisEngine.resolveRows(completedRows);
        this.clearingRows.set([]);
        this._showScoreGain(pointsEarned);
        this.tetrisEngine.spawnPiece();
        this.aiPlan = null;
        this.visualY = this.tetrisEngine.currentY;
        this._syncState();
      }, 220);
      return;
    }

    this.tetrisEngine.spawnPiece();
    this.aiPlan = null;
    this.visualY = this.tetrisEngine.currentY;
    this._syncState();
  }

  private _tryRotate(): boolean {
    if (this.isAnimating || this.isResolvingRows()) {
      if (this.isAnimating && this.pendingRotation === 0) {
        this.pendingRotation = 1;
        return true;
      }
      return false;
    }

    const dx = this.tetrisEngine.tryRotate();
    if (dx !== null) {
      this._startAnimation(this.tetrisEngine.currentY, this.tetrisEngine.currentY, 1, () => {
        this.visualRotation = 0;
        this.targetRotation = 0;
        this._syncState();
      });
      return true;
    }

    return false;
  }

  private _hardDrop(): void {
    if (this.isAnimating || this.isResolvingRows()) return;

    const targetY = this.tetrisEngine.getHardDropTargetY();
    if (targetY === this.tetrisEngine.currentY) {
      this._lockPiece();
      return;
    }

    this._startAnimation(this.tetrisEngine.currentY, targetY, this.pendingRotation, () => {
      while (this.pendingRotation > 0) {
        this.tetrisEngine.currentPiece = this.tetrisEngine.rotatePiece(this.tetrisEngine.currentPiece);
        this.pendingRotation--;
      }
      this.tetrisEngine.currentY = targetY;
      this.visualRotation = 0;
      this._lockPiece();
    });
  }

  @HostListener('window:keydown', ['$event'])
  handleKey(e: KeyboardEvent): void {
    if (!this.isGameReady() || this.gameOver() || !this.isManualMode() || this.isResolvingRows()) {
      return;
    }

    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' '].includes(e.key)) {
      e.preventDefault();
    }

    if (this.isAnimating && e.key !== 'ArrowUp') return;

    switch (e.key) {
      case 'ArrowLeft':
        this.moveLeft();
        break;
      case 'ArrowRight':
        this.moveRight();
        break;
      case 'ArrowDown':
        this.moveDown();
        break;
      case 'ArrowUp':
        this.rotate();
        break;
      case ' ':
        this.hardDrop();
        break;
    }
  }

  reset(options?: { preserveHighScore?: boolean }): void {
    this._clearLoopCountdown();
    this._stopLoops();
    this._stopAnimation();
    this._clearRowHighlightTimers();
    this.clearingRows.set([]);
    this.lastScoreDelta.set(null);
    this.aiPlan = null;

    if (!options?.preserveHighScore) {
      this.highScore.set(0);
    }

    if (this.tetrisService.isAutoPlaying()) {
      this.tetrisService.stopAutoPlay();
    }

    this.tetrisEngine.reset();
    this._resetVisualState();
    this._syncState();
    this._configureLoopsForMode();
  }

  toggleAutoPlay(): void {
    if (!this.isAiMode()) return;

    if (this.tetrisService.isAutoPlaying()) {
      this._clearLoopCountdown();
      this._stopLoops();
      this.tetrisService.stopAutoPlay();
    } else {
      if (this.gameOver()) this.reset({ preserveHighScore: this.gameLoopEnabled() });
      this.tetrisService.startAutoPlay();
      this._startAiLoops();
    }
  }

  getPieceName(type: number): string {
    return PIECE_NAMES[type] ?? '?';
  }

  setLinesWeight(v: number): void {
    this._aiWeights.update((w) => ({ ...w, linesWeight: v }));
  }

  setHeightWeight(v: number): void {
    this._aiWeights.update((w) => ({ ...w, heightWeight: v }));
  }

  setHolesWeight(v: number): void {
    this._aiWeights.update((w) => ({ ...w, holesWeight: v }));
  }

  setBumpinessWeight(v: number): void {
    this._aiWeights.update((w) => ({ ...w, bumpinessWeight: v }));
  }

  loadAggressiveWeights(): void {
    this._aiWeights.set({ ...AGGRESSIVE_AI_WEIGHTS });
    this._currentMode.set('aggressive');
  }

  loadBalancedWeights(): void {
    this._aiWeights.set({ ...BALANCED_AI_WEIGHTS });
    this._currentMode.set('balanced');
  }

  loadSurvivalWeights(): void {
    this._aiWeights.set({ ...SURVIVAL_AI_WEIGHTS });
    this._currentMode.set('survival');
  }

  updateAIWeights(): void {
    const weights = { ...this._aiWeights() };
    this.tetrisEngine.weights = weights;
    this.tetrisService.setWasmWeights(weights);
  }

  loadAIWeights(): void {
    this._aiWeights.set({ ...DEFAULT_AI_WEIGHTS });
    this._currentMode.set('balanced');
  }

  private _startAiLoops(): void {
    this._stopLoops();

    const dropMs = Math.max(80, 800 - (this.tetrisEngine.level - 1) * 70);
    this.dropIntervalId = setInterval(() => {
      if (this.gameOver() || this.isResolvingRows()) return;
      this._tryMoveDown();
    }, dropMs);

    this.aiIntervalId = setInterval(() => {
      if (this.gameOver() || this.aiStepInProgress || this.isAnimating || this.isResolvingRows()) {
        return;
      }
      this.aiStepInProgress = true;
      try {
        this._runAIStep();
      } finally {
        this.aiStepInProgress = false;
      }
    }, 120);
  }

  private _stopLoops(): void {
    if (this.dropIntervalId !== null) {
      clearInterval(this.dropIntervalId);
      this.dropIntervalId = null;
    }
    if (this.aiIntervalId !== null) {
      clearInterval(this.aiIntervalId);
      this.aiIntervalId = null;
    }
    this.aiStepInProgress = false;
  }

  private _runAIStep(): void {
    if (this.gameOver() || this.isAnimating || this.isResolvingRows() || this.pendingRotation > 0) {
      return;
    }

    const pieceType = this.tetrisEngine.currentType;
    if (pieceType <= 0) return;

    if (!this.aiPlan || this.aiPlan.pieceType !== pieceType) {
      const useWasm = this.selectedEngine() === TetrisEngineCode.RS && this.tetrisService.isWasmReady();
      const best = useWasm
        ? this.tetrisService.findBestPlacementWasm(
            this.tetrisEngine.board,
            pieceType,
            this.tetrisEngine.currentX
          )
        : this.tetrisEngine.findBestPlacement();

      if (!best) return;

      this.aiPlan = {
        pieceType,
        targetX: best.targetX,
        rotationsLeft: ((best.rotationsLeft % 4) + 4) % 4,
      };
    }

    if (this.aiPlan.rotationsLeft > 0) {
      if (this._tryRotate()) {
        this.aiPlan.rotationsLeft--;
      } else {
        this.aiPlan.rotationsLeft = 0;
      }
      this._syncState();
      return;
    }

    if (this.tetrisEngine.currentX < this.aiPlan.targetX) {
      if (!this.tetrisEngine.moveRight()) {
        this.aiPlan.targetX = this.tetrisEngine.currentX;
      }
      this._syncState();
      return;
    }

    if (this.tetrisEngine.currentX > this.aiPlan.targetX) {
      if (!this.tetrisEngine.moveLeft()) {
        this.aiPlan.targetX = this.tetrisEngine.currentX;
      }
      this._syncState();
      return;
    }

    this.aiPlan = null;
    this._hardDrop();
  }

  toggleAiPanel(): void {
    this._showAiPanel.update((v) => !v);
  }
}
