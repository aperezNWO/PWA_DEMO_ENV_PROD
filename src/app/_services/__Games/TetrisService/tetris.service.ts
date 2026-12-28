import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, interval, Subscription, throwError, of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import __wbg_init, { TetrisWasmEngine, InitOutput } from 'src/assets/wasm/rust-wasm/wasm_engine';
import { TetrisState, AIWeights } from 'src/app/_models/entity.model';
import { _environment } from 'src/environments/environment';

@Injectable({
  providedIn: 'root',
})
export class TetrisService {
  private readonly apiUrl = `${this.getConfigValue('baseUrlNetCoreCPPEntry')}api/tetris`;
  private readonly wasmUrl = 'assets/wasm/rust-wasm/wasm_engine_bg.wasm';

  private autoPlaySub: Subscription | null = null;
  private gameCreated = false;

  private wasmModule: InitOutput | null = null;
  private wasmTetrisEngine: TetrisWasmEngine | null = null;
  private wasmInitPromise: Promise<boolean> | null = null;

  constructor(private http: HttpClient) {}

  getConfigValue(key: string) {
    const jsonData: string = JSON.parse(JSON.stringify(_environment.externalConfig))[key];
    return jsonData;
  }

  private handleError = (error: HttpErrorResponse) => {
    const message = error.error?.error || error.message || 'Unknown error';
    console.error('❌ Tetris API Error:', message);
    return throwError(() => new Error(message));
  };

  // WASM inference lifecycle
  async initWasmTetris(wasmUrl = this.wasmUrl): Promise<boolean> {
    if (this.wasmTetrisEngine && this.wasmModule) {
      return true;
    }
    if (this.wasmInitPromise) {
      return this.wasmInitPromise;
    }

    this.wasmInitPromise = (async () => {
      try {
        this.wasmModule = await __wbg_init(wasmUrl);
        this.wasmTetrisEngine = new TetrisWasmEngine();
        console.log('✅ Tetris WASM engine initialized from:', wasmUrl);
        return true;
      } catch (err) {
        console.warn('⚠️ Tetris WASM init failed, falling back to TS:', err);
        this.wasmModule = null;
        this.wasmTetrisEngine = null;
        return false;
      } finally {
        this.wasmInitPromise = null;
      }
    })();

    return this.wasmInitPromise;
  }

  isWasmReady(): boolean {
    return this.wasmTetrisEngine !== null && this.wasmModule !== null;
  }

  setWasmWeights(weights: AIWeights): void {
    this.wasmTetrisEngine?.set_weights(
      weights.linesWeight,
      weights.heightWeight,
      weights.holesWeight,
      weights.bumpinessWeight
    );
  }

  findBestPlacementWasm(
    boardMatrix: number[][],
    pieceType: number,
    currentX: number
  ): { targetX: number; rotationsLeft: number } | null {
    if (!this.wasmTetrisEngine || !this.wasmModule) {
      return null;
    }

    const rows = boardMatrix.length;
    const cols = boardMatrix[0]?.length ?? 0;
    const flat = new Uint8Array(rows * cols);
    let idx = 0;

    for (const row of boardMatrix) {
      for (const cell of row) {
        flat[idx++] = cell ? 1 : 0;
      }
    }

    const ok = this.wasmTetrisEngine.find_best_placement(flat, pieceType, currentX);
    if (!ok || !this.wasmTetrisEngine.has_placement()) {
      return null;
    }

    const ptr = this.wasmTetrisEngine.placement_ptr() >>> 0;
    const view = new Float64Array(this.wasmModule.memory.buffer, ptr, 3);

    return {
      targetX: Math.trunc(view[0]),
      rotationsLeft: Math.trunc(view[1]),
    };
  }

  // Game lifecycle
  createGame(): Observable<{ message: string; handle: number }> {
    return this.http.post<{ message: string; handle: number }>(`${this.apiUrl}/create`, {}).pipe(
      tap(() => {
        this.gameCreated = true;
        console.log('✅ Game instance created');
      }),
      catchError(this.handleError)
    );
  }

  destroyGame(): Observable<any> {
    this.gameCreated = false;
    return this.http.post(`${this.apiUrl}/destroy`, {}).pipe(catchError(this.handleError));
  }

  reset(): Observable<any> {
    if (!this.gameCreated) return this.createGame();
    return this.http.post(`${this.apiUrl}/reset`, {}).pipe(catchError(this.handleError));
  }

  step(): Observable<any> {
    if (!this.gameCreated) {
      return throwError(() => new Error('Game not created. Call createGame() first.'));
    }
    return this.http.post(`${this.apiUrl}/step`, {}).pipe(catchError(this.handleError));
  }

  getState(): Observable<TetrisState | null> {
    if (!this.gameCreated) {
      return of(null);
    }

    return this.http.get<TetrisState>(`${this.apiUrl}/state`).pipe(
      catchError((err) => {
        console.warn('⚠️ State fetch failed:', err);
        return of(null);
      })
    );
  }

  // AI functions
  trainAI(weightsFile: string = 'tetris_weights.txt', generations: number = 20): Observable<any> {
    return this.http.post(`${this.apiUrl}/train`, { weightsFile, generations }).pipe(
      tap(() => console.log('✅ AI training complete')),
      catchError(this.handleError)
    );
  }

  loadAI(weightsFile: string): Observable<any> {
    if (!this.gameCreated) return throwError(() => new Error('Game not created.'));
    return this.http.post(`${this.apiUrl}/load-ai`, { weightsFile }).pipe(catchError(this.handleError));
  }

  getAIWeights(): Observable<AIWeights> {
    return this.http.get<AIWeights>(`${this.apiUrl}/ai-weights`).pipe(catchError(this.handleError));
  }

  setAIWeights(weights: AIWeights): Observable<any> {
    if (!this.gameCreated) return throwError(() => new Error('Game not created.'));
    return this.http.post(`${this.apiUrl}/ai-weights`, weights).pipe(catchError(this.handleError));
  }

  toggleAutoPlay(): Observable<any> {
    if (!this.gameCreated) return throwError(() => new Error('Game not created.'));
    return this.http.post(`${this.apiUrl}/toggle-auto-play`, {}).pipe(catchError(this.handleError));
  }

  startAutoPlay(): void {
    if (this.autoPlaySub || !this.gameCreated) return;
    this.autoPlaySub = interval(100).subscribe(() => {
      this.step().subscribe({ error: (err) => console.error('Auto-play error:', err) });
    });
  }

  stopAutoPlay(): void {
    if (this.autoPlaySub) {
      this.autoPlaySub.unsubscribe();
      this.autoPlaySub = null;
    }
  }

  isAutoPlaying(): boolean {
    return this.autoPlaySub !== null;
  }

  isGameCreated(): boolean {
    return this.gameCreated;
  }

  getStateWithPreview(): Observable<TetrisState | null> {
    if (!this.gameCreated) {
      return of(null);
    }

    return this.http.get<TetrisState>(`${this.apiUrl}/state-with-preview`).pipe(
      catchError((err) => {
        console.warn('⚠️ State with preview fetch failed:', err);
        return of(null);
      })
    );
  }
}
