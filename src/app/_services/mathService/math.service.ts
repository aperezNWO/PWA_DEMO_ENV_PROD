
import { Injectable } from '@angular/core';
import { evaluate } from 'mathjs';

export type MathEngine = 'typescript' | 'wasm';

export interface PhysicsSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  kineticEnergy: number;
  potentialEnergy: number;
  totalEnergy: number;
  momentum: number;
  collisionCount: number;
  stopped: boolean;
}

export interface StepSimulationParams {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  gravity: number;
  friction: number;
  restitution: number;
  width: number;
  height: number;
  collisionCount: number;
}

interface CollisionWasmExports {
  memory: WebAssembly.Memory;
  getStatePtr: () => number;
  computeMetrics: (...args: number[]) => number;
  stepSimulation: (
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    mass: number,
    gravity: number,
    friction: number,
    restitution: number,
    width: number,
    height: number,
    collisionCount: number
  ) => void;
}

@Injectable({ providedIn: 'root' })
export class mathService {
  private exports: CollisionWasmExports | null = null;
  private readonly defaultWasmUrl = 'assets/wasm/collision_engine-wasm/collision_engine.wasm';
  private lastLoggedEngine: MathEngine | null = null;

  async init(wasmUrl = this.defaultWasmUrl): Promise<void> {
    if (this.exports) return;

    console.log('[MathService] Initializing Zig WebAssembly module from:', wasmUrl);
    const response = await fetch(wasmUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch Wasm module from ${wasmUrl}: ${response.status}`);
    }

    const bytes = await response.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    this.exports = instance.exports as unknown as CollisionWasmExports;
    console.log('[MathService] Zig WebAssembly exports ready:', Object.keys(this.exports));
  }

  isWasmReady(): boolean {
    return this.exports !== null;
  }

  resetEngineLogMarker(): void {
    this.lastLoggedEngine = null;
  }

  /**
   * Unified entry point dispatching to either the TypeScript or Zig WebAssembly engine.
   */
  step(params: StepSimulationParams, engine: MathEngine = 'typescript'): PhysicsSnapshot {
    if (this.lastLoggedEngine !== engine) {
      this.lastLoggedEngine = engine;
      console.log(
        `%c[MathService.step] Active Engine -> ${engine.toUpperCase()}`,
        engine === 'wasm'
          ? 'color: #00b894; font-weight: bold;'
          : 'color: #0984e3; font-weight: bold;'
      );
    }

    if (engine === 'wasm') {
      return this.stepWasm(params);
    }
    return this.stepTypeScript(params);
  }

  /**
   * 1. Pure TypeScript physics step + energy/momentum metrics calculation.
   */
  stepTypeScript(params: StepSimulationParams): PhysicsSnapshot {
    let { x, y, vx, vy, collisionCount } = params;
    const { radius, mass, gravity, friction, restitution, width, height } = params;

    vy += gravity;
    x += vx;
    y += vy;

    let horizontalCollision = false;
    let verticalCollision = false;

    if (x + radius > width) {
      x = width - radius;
      vx = -vx * restitution;
      if (Math.abs(vx) < 0.1) vx = 0;
      horizontalCollision = true;
    } else if (x - radius < 0) {
      x = radius;
      vx = -vx * restitution;
      if (Math.abs(vx) < 0.1) vx = 0;
      horizontalCollision = true;
    }

    if (y + radius > height) {
      y = height - radius;
      vy = -vy * restitution;
      vx *= friction;
      if (Math.abs(vy) < 0.1) vy = 0;
      verticalCollision = true;
    } else if (y - radius < 0) {
      y = radius;
      vy = -vy * restitution;
      if (Math.abs(vy) < 0.1) vy = 0;
      verticalCollision = true;
    }

    if (horizontalCollision || verticalCollision) {
      collisionCount++;
    }

    const stopped = Math.abs(vx) < 0.1 && Math.abs(vy) < 0.1;
    if (stopped) {
      vx = 0;
      vy = 0;
    }

    return this.computeMetricsTypeScript({
      x,
      y,
      vx,
      vy,
      radius,
      mass,
      gravity,
      friction,
      restitution,
      width,
      height,
      collisionCount,
      stopped,
    });
  }

  /**
   * Computes static or dynamic physics metrics in TypeScript (useful on reset/position preview).
   */
  computeMetricsTypeScript(
    state: StepSimulationParams & { stopped?: boolean }
  ): PhysicsSnapshot {
    const speed: number = evaluate('sqrt(vx^2 + vy^2)', { vx: state.vx, vy: state.vy });
    const kineticEnergy: number = evaluate('0.5 * m * v^2', { m: state.mass, v: speed });
    const h = state.height - state.y;
    const potentialEnergy: number = evaluate('m * g * h', {
      m: state.mass,
      g: state.gravity,
      h,
    });
    const totalEnergy: number = evaluate('ke + pe', {
      ke: kineticEnergy,
      pe: potentialEnergy,
    });
    const momentum: number = evaluate('m * v', { m: state.mass, v: speed });

    return {
      x: state.x,
      y: state.y,
      vx: state.vx,
      vy: state.vy,
      speed,
      kineticEnergy,
      potentialEnergy,
      totalEnergy,
      momentum,
      collisionCount: state.collisionCount,
      stopped: state.stopped ?? (Math.abs(state.vx) < 0.1 && Math.abs(state.vy) < 0.1),
    };
  }

  /**
   * 2. WebAssembly (Zig) physics step reading the 80-byte state struct from linear memory.
   */
  stepWasm(params: StepSimulationParams): PhysicsSnapshot {
    if (!this.exports) {
      throw new Error('CollisionWasmService is not initialized. Call init() first.');
    }

    this.exports.stepSimulation(
      params.x,
      params.y,
      params.vx,
      params.vy,
      params.radius,
      params.mass,
      params.gravity,
      params.friction,
      params.restitution,
      params.width,
      params.height,
      params.collisionCount
    );

    return this.readSnapshot();
  }

  readSnapshot(): PhysicsSnapshot {
    if (!this.exports) {
      throw new Error('CollisionWasmService is not initialized. Call init() first.');
    }

    const ptr = this.exports.getStatePtr() >>> 0;
    const view = new DataView(this.exports.memory.buffer, ptr, 80);

    return {
      x: view.getFloat64(0, true),
      y: view.getFloat64(8, true),
      vx: view.getFloat64(16, true),
      vy: view.getFloat64(24, true),
      speed: view.getFloat64(32, true),
      kineticEnergy: view.getFloat64(40, true),
      potentialEnergy: view.getFloat64(48, true),
      totalEnergy: view.getFloat64(56, true),
      momentum: view.getFloat64(64, true),
      collisionCount: view.getInt32(72, true),
      stopped: view.getInt32(76, true) !== 0,
    };
  }
}
