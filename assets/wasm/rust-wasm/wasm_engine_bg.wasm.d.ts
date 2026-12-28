/* tslint:disable */
/* eslint-disable */
export const memory: WebAssembly.Memory;
export const __wbg_collisionengine_free: (a: number, b: number) => void;
export const __wbg_fractalengine_free: (a: number, b: number) => void;
export const __wbg_tetriswasmengine_free: (a: number, b: number) => void;
export const collisionengine_is_stopped: (a: number) => number;
export const collisionengine_new: () => number;
export const collisionengine_state_ptr: (a: number) => number;
export const collisionengine_step: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => void;
export const fractalengine_buffer_len: (a: number) => number;
export const fractalengine_buffer_ptr: (a: number) => number;
export const fractalengine_generate: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number];
export const fractalengine_new: () => number;
export const tetriswasmengine_find_best_placement: (a: number, b: number, c: number, d: number, e: number) => number;
export const tetriswasmengine_has_placement: (a: number) => number;
export const tetriswasmengine_new: () => number;
export const tetriswasmengine_placement_ptr: (a: number) => number;
export const tetriswasmengine_set_weights: (a: number, b: number, c: number, d: number, e: number) => void;
export const wasm_run_random_dijkstra: () => [number, number];
export const __wbindgen_exn_store: (a: number) => void;
export const __externref_table_alloc: () => number;
export const __wbindgen_externrefs: WebAssembly.Table;
export const __externref_table_dealloc: (a: number) => void;
export const __wbindgen_malloc: (a: number, b: number) => number;
export const __wbindgen_free: (a: number, b: number, c: number) => void;
export const __wbindgen_start: () => void;
