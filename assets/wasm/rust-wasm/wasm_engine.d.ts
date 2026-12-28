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

export function sudoku_generate(clues_to_remove: number, seed: bigint): string;

export function sudoku_solve(p_matrix: string): string;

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
