/* tslint:disable */
/* eslint-disable */

export class CollisionEngine {
    free(): void;
    [Symbol.dispose](): void;
    is_stopped(): boolean;
    constructor();
    state_ptr(): number;
    step(x: number, y: number, vx: number, vy: number, radius: number, mass: number, gravity: number, friction: number, restitution: number, width: number, height: number, collision_count: number): void;
}

export class FractalEngine {
    free(): void;
    [Symbol.dispose](): void;
    buffer_len(): number;
    buffer_ptr(): number;
    generate(kind: number, x_min: number, x_max: number, y_min: number, y_max: number, max_iterations: number): void;
    constructor();
}

export class TetrisWasmEngine {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Evaluates candidate placements using statistical feature inference.
     * `board_flat` must have length `BOARD_ROWS * BOARD_COLS` (200).
     */
    find_best_placement(board_flat: Uint8Array | number[], piece_type: number, current_x: number): boolean;
    has_placement(): boolean;
    constructor();
    placement_ptr(): number;
    set_weights(lines_weight: number, height_weight: number, holes_weight: number, bumpiness_weight: number): void;
}

export class TicTacToeWasmEngine {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Computes the best move index (0..=8) for `ai_player` (1 = X, -1 = O), or -1 if terminal.
     */
    best_move(ai_player: number): number;
    /**
     * Returns a copy of the 9-cell board as Int8Array (1 = X, -1 = O, 0 = empty).
     */
    board_state(): Int8Array;
    cell_at(index: number): number;
    current_turn(): number;
    is_draw(): boolean;
    is_game_over(): boolean;
    /**
     * Returns indices (0..=8) of currently empty cells.
     */
    legal_moves(): Uint8Array;
    /**
     * Applies a move for `player` (1 = X, -1 = O) at `index` (0..=8).
     * Returns true if legal and applied.
     */
    make_move(index: number, player: number): boolean;
    /**
     * Manual 2-player / pass-and-play helper: applies a move for whoever's turn it is.
     */
    make_turn_move(index: number): boolean;
    move_count(): number;
    constructor();
    /**
     * Convenience helper for Human vs. Computer: applies AI's optimal move for `ai_player`.
     */
    play_ai_move(ai_player: number): number;
    reset(): void;
    /**
     * 0 = in progress, 1 = X wins, -1 = O wins, 2 = draw.
     */
    status_code(): number;
    winner(): number;
}

export function sudoku_generate(clues_to_remove: number, seed: bigint): string;

export function sudoku_solve(p_matrix: string): string;

/**
 * Evaluates winner, draw, and winning 3-cell line as JSON.
 */
export function tictactoe_board_status_json(board: Int8Array | number[]): string;

/**
 * Suggests the next NN move for the current board state (pairs with manual human turns).
 * `board`: length-9 array using 1 (X), -1 (O), 0 (empty).
 * `player`: 1 (X) or -1 (O).
 */
export function tictactoe_nn_next_move(board: Int8Array | number[], player: number, temperature: number, seed: number): number;

/**
 * Runs a full NN vs NN self-play match and returns the JSON payload.
 */
export function tictactoe_nn_self_play_json(ai_mode: number, has_temperature: boolean, temperature: number, seed: number): string;

/**
 * Trains the tic-tac-toe network once, so the first game doesn't pay the cost.
 */
export function tictactoe_nn_warmup(): void;

/**
 * JS/Angular-facing entry point exported by wasm-bindgen.
 */
export function wasm_run_random_dijkstra(): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_collisionengine_free: (a: number, b: number) => void;
    readonly __wbg_fractalengine_free: (a: number, b: number) => void;
    readonly __wbg_tetriswasmengine_free: (a: number, b: number) => void;
    readonly __wbg_tictactoewasmengine_free: (a: number, b: number) => void;
    readonly collisionengine_is_stopped: (a: number) => number;
    readonly collisionengine_new: () => number;
    readonly collisionengine_state_ptr: (a: number) => number;
    readonly collisionengine_step: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => void;
    readonly fractalengine_buffer_len: (a: number) => number;
    readonly fractalengine_buffer_ptr: (a: number) => number;
    readonly fractalengine_generate: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
    readonly fractalengine_new: () => number;
    readonly sudoku_generate: (a: number, b: bigint) => [number, number];
    readonly sudoku_solve: (a: number, b: number) => [number, number];
    readonly tetriswasmengine_find_best_placement: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly tetriswasmengine_has_placement: (a: number) => number;
    readonly tetriswasmengine_new: () => number;
    readonly tetriswasmengine_placement_ptr: (a: number) => number;
    readonly tetriswasmengine_set_weights: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly tictactoe_board_status_json: (a: number, b: number) => [number, number, number, number];
    readonly tictactoe_nn_next_move: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly tictactoe_nn_self_play_json: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly tictactoe_nn_warmup: () => void;
    readonly tictactoewasmengine_best_move: (a: number, b: number) => number;
    readonly tictactoewasmengine_board_state: (a: number) => [number, number];
    readonly tictactoewasmengine_cell_at: (a: number, b: number) => number;
    readonly tictactoewasmengine_current_turn: (a: number) => number;
    readonly tictactoewasmengine_is_draw: (a: number) => number;
    readonly tictactoewasmengine_is_game_over: (a: number) => number;
    readonly tictactoewasmengine_legal_moves: (a: number) => [number, number];
    readonly tictactoewasmengine_make_move: (a: number, b: number, c: number) => number;
    readonly tictactoewasmengine_make_turn_move: (a: number, b: number) => number;
    readonly tictactoewasmengine_move_count: (a: number) => number;
    readonly tictactoewasmengine_new: () => number;
    readonly tictactoewasmengine_play_ai_move: (a: number, b: number) => number;
    readonly tictactoewasmengine_reset: (a: number) => void;
    readonly tictactoewasmengine_status_code: (a: number) => number;
    readonly tictactoewasmengine_winner: (a: number) => number;
    readonly wasm_run_random_dijkstra: () => [number, number];
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
