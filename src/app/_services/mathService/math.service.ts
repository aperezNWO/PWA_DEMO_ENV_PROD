import { Injectable } from '@angular/core';
import { evaluate } from 'mathjs';
import __wbg_init, {
  CollisionEngine as WasmCollisionEngine,
  InitOutput,
} from 'src/assets/wasm/rust-wasm/wasm_engine';

export type MathEngine = 'typescript' | 'rust-wasm' | 'zig-wasm';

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
  // Rust Wasm state
  private rustModule: InitOutput | null = null;
  private collisionEngine: WasmCollisionEngine | null = null;
  private readonly defaultRustWasmUrl = 'assets/wasm/rust-wasm/wasm_engine_bg.wasm';

  // Zig Wasm state
  private zigExports: CollisionWasmExports | null = null;
  private readonly defaultZigWasmUrl = 'assets/wasm/zig_engine-wasm/zig_engine.wasm';

  private lastLoggedEngine: MathEngine | null = null;

  async initRustWasm(wasmUrl = this.defaultRustWasmUrl): Promise<void> {
    if (this.collisionEngine && this.rustModule) return;

    console.log('[MathService] Initializing Rust WebAssembly module from:', wasmUrl);
    this.rustModule = await __wbg_init(wasmUrl);
    this.collisionEngine = new WasmCollisionEngine();
    console.log('[MathService] Rust CollisionEngine ready.');
  }

  async initZigWasm(wasmUrl = this.defaultZigWasmUrl): Promise<void> {
    if (this.zigExports) return;

    console.log('[MathService] Initializing Zig WebAssembly module from:', wasmUrl);
    const response = await fetch(wasmUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch Zig Wasm module from ${wasmUrl}: ${response.status}`);
    }

    const bytes = await response.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    this.zigExports = instance.exports as unknown as CollisionWasmExports;
    console.log('[MathService] Zig WebAssembly exports ready:', Object.keys(this.zigExports));
  }

  isRustWasmReady(): boolean {
    return this.collisionEngine !== null && this.rustModule !== null;
  }

  isZigWasmReady(): boolean {
    return this.zigExports !== null;
  }

  resetEngineLogMarker(): void {
    this.lastLoggedEngine = null;
  }

  step(params: StepSimulationParams, engine: MathEngine = 'typescript'): PhysicsSnapshot {
    if (this.lastLoggedEngine !== engine) {
      this.lastLoggedEngine = engine;
      const color =
        engine === 'rust-wasm'
          ? 'color: #00b894; font-weight: bold;'
          : engine === 'zig-wasm'
            ? 'color: #e17055; font-weight: bold;'
            : 'color: #0984e3; font-weight: bold;';
      console.log(`%c[MathService.step] Active Engine -> ${engine.toUpperCase()}`, color);
    }

    switch (engine) {
      case 'rust-wasm':
        return this.stepRustWasm(params);
      case 'zig-wasm':
        return this.stepZigWasm(params);
      case 'typescript':
      default:
        return this.stepTypeScript(params);
    }
  }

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

  stepRustWasm(params: StepSimulationParams): PhysicsSnapshot {
    if (!this.collisionEngine || !this.rustModule) {
      throw new Error('Rust WASM is not initialized. Call initRustWasm() first.');
    }

    this.collisionEngine.step(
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

    return this.readRustSnapshot();
  }

  readRustSnapshot(): PhysicsSnapshot {
    if (!this.collisionEngine || !this.rustModule) {
      throw new Error('Rust WASM is not initialized. Call initRustWasm() first.');
    }

    const ptr = this.collisionEngine.state_ptr() >>> 0;
    const out = new Float64Array(this.rustModule.memory.buffer, ptr, 10);

    return {
      x: out[0],
      y: out[1],
      vx: out[2],
      vy: out[3],
      speed: out[4],
      kineticEnergy: out[5],
      potentialEnergy: out[6],
      totalEnergy: out[7],
      momentum: out[8],
      collisionCount: Math.trunc(out[9]),
      stopped: this.collisionEngine.is_stopped(),
    };
  }

  stepZigWasm(params: StepSimulationParams): PhysicsSnapshot {
    if (!this.zigExports) {
      throw new Error('Zig WASM is not initialized. Call initZigWasm() first.');
    }

    this.zigExports.stepSimulation(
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

    return this.readZigSnapshot();
  }

  readZigSnapshot(): PhysicsSnapshot {
    if (!this.zigExports) {
      throw new Error('Zig WASM is not initialized. Call initZigWasm() first.');
    }

    const ptr = this.zigExports.getStatePtr() >>> 0;
    const view = new DataView(this.zigExports.memory.buffer, ptr, 80);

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
