import { Component, ViewChild, ElementRef, AfterViewInit, OnDestroy, OnInit, HostListener } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { take } from 'rxjs/operators';
import { BaseReferenceComponent } from 'src/app/_components/base-reference/base-reference.component';
import { PAGE_ALGORITMOS_COLISION, PAGE_TITLE_LOG, PAGE_TITLE_NO_SOUND } from 'src/app/_models/common';
import { BackendService } from 'src/app/_services/BackendService/backend.service';
import { ConfigService } from 'src/app/_services/__Utils/ConfigService/config.service';
import { SpeechService } from 'src/app/_services/__Utils/SpeechService/speech.service';
import { mathService, MathEngine, PhysicsSnapshot } from 'src/app/_services/mathService/math.service';

@Component({
  selector: 'app-algorithm-collision',
  templateUrl: './algorithm-collision.component.html',
  styleUrls: ['./algorithm-collision.component.css'],
  providers: [
    {
      provide: PAGE_TITLE_LOG,
      useValue: PAGE_ALGORITMOS_COLISION,
    },
  ],
  standalone: false,
})
export class AlgorithmCollisionComponent
  extends BaseReferenceComponent
  implements AfterViewInit, OnInit, OnDestroy
{
  @ViewChild('ballCanvas', { static: false }) canvas!: ElementRef<HTMLCanvasElement> | null;

  private readonly ASPECT_RATIO = 0.6;
  private readonly MAX_WIDTH = 500;
  private readonly MIN_WIDTH = 280;

  canvasWidth = 500;
  canvasHeight = 300;

  private gravity = 0.5;
  private friction = 0.98;
  private restitution = 0.8;

  private ctx: CanvasRenderingContext2D | null = null;
  private animationId: number | null = null;
  private hasLoggedCurrentRunEngine = false;

  // Math engine selection state
  selectedEngine: MathEngine = 'typescript';
  requestedEngineFromUrl: MathEngine | null = null;
  wasmReady = false;
  wasmError: string | null = null;

  ball = {
    radius: 15,
    mass: 1,
  };

  xPosition: number = 100;
  yPosition: number = 100;

  currentX: number = 100;
  currentY: number = 100;
  vx: number = 5;
  vy: number = 0;

  isPlaying = false;
  isPaused = false;
  collisionCount = 0;

  // Calculated values
  speed: number = 0;
  kineticEnergy: number = 0;
  potentialEnergy: number = 0;
  totalEnergy: number = 0;
  momentum: number = 0;

  // Formula display strings
  speedFormula: string = '';
  velocityFormula: string = '';
  keFormula: string = '';
  peFormula: string = '';
  totalFormula: string = '';
  momentumFormula: string = '';

  isPanelCollapsed = false;

  constructor(
    public override configService: ConfigService,
    public override speechService: SpeechService,
    public override backendService: BackendService,
    public override route: ActivatedRoute,
    private physicsMathService: mathService
  ) {
    super(configService, backendService, route, speechService, PAGE_TITLE_NO_SOUND);
  }

  async ngOnInit(): Promise<void> {
    this.updateCanvasSize();
    this.currentX = this.xPosition;
    this.currentY = this.yPosition;
    this.updateCalculations(); // Initialize formulas

    this.requestedEngineFromUrl = this.resolveEngineFromUrl();
    if (this.requestedEngineFromUrl === 'typescript') {
      this.selectedEngine = 'typescript';
    }

    try {
      await this.physicsMathService.init();
      this.wasmReady = this.physicsMathService.isWasmReady();

      if (this.requestedEngineFromUrl === 'wasm' && this.wasmReady) {
        this.selectedEngine = 'wasm';
        this.physicsMathService.resetEngineLogMarker();
      }

      console.log(
        '[CollisionComponent] ngOnInit -> wasmReady:',
        this.wasmReady,
        '| requestedFromUrl:',
        this.requestedEngineFromUrl ?? 'none',
        '| preselected engine:',
        this.selectedEngine
      );
    } catch (err) {
      this.wasmReady = false;
      this.wasmError = err instanceof Error ? err.message : 'Unable to load Zig WASM binary';
      this.selectedEngine = 'typescript';
      console.warn('[CollisionComponent] ngOnInit -> WASM failed, locked to TypeScript:', this.wasmError);
    }
  }

  private resolveEngineFromUrl(): MathEngine | null {
    let rawLang: string | null = null;

    // 1. Check route params (e.g., /collision/:langName) and queryParams (?langName=WASM or ?langName=TS)
    this.route.paramMap.pipe(take(1)).subscribe((params) => {
      rawLang = params.get('langName');
    });

    if (!rawLang) {
      this.route.queryParamMap.pipe(take(1)).subscribe((queryParams) => {
        rawLang = queryParams.get('langName');
      });
    }

    // 2. Fallback check against window location hash/search for deep-linked hash URLs (#/...?langName=WASM)
    if (!rawLang && typeof window !== 'undefined') {
      const hashQuery = window.location.hash.includes('?')
        ? window.location.hash.split('?')[1]
        : '';
      const hashParams = new URLSearchParams(hashQuery);
      const searchParams = new URLSearchParams(window.location.search);
      rawLang = hashParams.get('langName') ?? searchParams.get('langName');
    }

    if (!rawLang) {
      return null;
    }

    const normalized = rawLang.trim().toUpperCase();
    if (normalized === 'WASM' || normalized === 'WEBASSEMBLY' || normalized === 'ZIG') {
      console.log(`[CollisionComponent] URL param langName="${rawLang}" -> preselecting "wasm" (WebAssembly)`);
      return 'wasm';
    }

    if (normalized === 'TS' || normalized === 'TYPESCRIPT' || normalized === 'JS') {
      console.log(`[CollisionComponent] URL param langName="${rawLang}" -> preselecting "typescript" (TS)`);
      return 'typescript';
    }

    console.warn(`[CollisionComponent] Unrecognized URL param langName="${rawLang}", defaulting to "typescript"`);
    return 'typescript';
  }

  ngAfterViewInit(): void {
    if (this.canvas) {
      const context = this.canvas.nativeElement.getContext('2d');
      if (context && this.isCanvas2DContext(context)) {
        this.ctx = context;
        this.ctx.imageSmoothingEnabled = false;
        this.drawGrid();
        this.drawInitialPositionPreview();
      }
    }
  }

  ngOnDestroy(): void {
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.ctx = null;
  }

  onEngineChange(engine: MathEngine): void {
    if (engine === 'wasm' && !this.wasmReady) {
      console.warn('[CollisionComponent] Blocked switch to WebAssembly (Zig): WASM not ready.');
      return;
    }
    this.selectedEngine = engine;
    this.hasLoggedCurrentRunEngine = false;
    this.physicsMathService.resetEngineLogMarker();

    const calledFunctions =
      engine === 'wasm'
        ? 'mathService.step(..., "wasm") -> mathService.stepWasm() -> wasm.stepSimulation() + mathService.readSnapshot()'
        : 'mathService.step(..., "typescript") -> mathService.stepTypeScript() -> mathService.computeMetricsTypeScript()';

    console.log(
      `[CollisionComponent] Selected Engine: "${this.selectedEngine}" | Target Call Chain: ${calledFunctions}`
    );
  }

  togglePanel(): void {
    this.isPanelCollapsed = !this.isPanelCollapsed;
  }

  @HostListener('window:resize', ['$event'])
  onResize(event: Event): void {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.pauseSimulation();

    this.updateCanvasSize();
    this.constrainBallPosition();

    if (!this.isPlaying) {
      this.drawStaticFrame();
    } else if (wasPlaying) {
      this.resumeSimulation();
    }
  }

  private updateCanvasSize(): void {
    const availableWidth = window.innerWidth - 32;
    let newWidth = Math.max(this.MIN_WIDTH, Math.min(this.MAX_WIDTH, availableWidth));
    if (window.innerWidth >= 768) newWidth = this.MAX_WIDTH;

    this.canvasWidth = newWidth;
    this.canvasHeight = Math.round(newWidth * this.ASPECT_RATIO);
    this.ball.radius = newWidth < 400 ? 12 : 15;

    if (this.xPosition > this.canvasWidth - this.ball.radius) {
      this.xPosition = this.canvasWidth - this.ball.radius;
    }
    if (this.yPosition > this.canvasHeight - this.ball.radius) {
      this.yPosition = this.canvasHeight - this.ball.radius;
    }
  }

  private constrainBallPosition(): void {
    if (this.currentX > this.canvasWidth - this.ball.radius) {
      this.currentX = this.canvasWidth - this.ball.radius;
    }
    if (this.currentY > this.canvasHeight - this.ball.radius) {
      this.currentY = this.canvasHeight - this.ball.radius;
    }
    if (this.currentX < this.ball.radius) this.currentX = this.ball.radius;
    if (this.currentY < this.ball.radius) this.currentY = this.ball.radius;
  }

  private drawStaticFrame(): void {
    if (this.ctx) {
      this.clearCanvas();
      this.drawGrid();
      if (this.isPlaying) {
        this.drawBall();
      } else {
        this.drawInitialPositionPreview();
      }
      this.updateCalculations();
    }
  }

  private isCanvas2DContext(context: RenderingContext): context is CanvasRenderingContext2D {
    return 'fillStyle' in context && 'strokeStyle' in context && 'lineWidth' in context;
  }

  startSimulation(): void {
    this.isPlaying = true;
    this.isPaused = false;
    this.hasLoggedCurrentRunEngine = false;
    this.physicsMathService.resetEngineLogMarker();
    this.currentX = this.xPosition;
    this.currentY = this.yPosition;
    this.vx = 5;
    this.vy = 0;
    this.collisionCount = 0;
    console.log(`[CollisionComponent] startSimulation() using engine: "${this.selectedEngine}"`);
    this.animate();
  }

  pauseSimulation(): void {
    this.isPaused = true;
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
    console.log(`[CollisionComponent] pauseSimulation() while using engine: "${this.selectedEngine}"`);
  }

  resumeSimulation(): void {
    this.isPaused = false;
    this.hasLoggedCurrentRunEngine = false;
    console.log(`[CollisionComponent] resumeSimulation() using engine: "${this.selectedEngine}"`);
    this.animate();
  }

  resetSimulation(): void {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
    this.isPlaying = false;
    this.isPaused = false;
    this.hasLoggedCurrentRunEngine = false;
    this.physicsMathService.resetEngineLogMarker();
    this.collisionCount = 0;
    this.currentX = this.xPosition;
    this.currentY = this.yPosition;
    this.vx = 5;
    this.vy = 0;
    console.log(`[CollisionComponent] resetSimulation() | active selection: "${this.selectedEngine}"`);
    this.drawStaticFrame();
    this.updateCalculations();
  }

  animate(): void {
    if (!this.isPlaying || this.isPaused) return;
    if (!this.ctx || !this.canvas) return;

    if (!this.hasLoggedCurrentRunEngine) {
      this.hasLoggedCurrentRunEngine = true;
      const fnName =
        this.selectedEngine === 'wasm'
          ? 'mathService.stepWasm() -> wasm.stepSimulation() + readSnapshot()'
          : 'mathService.stepTypeScript() -> computeMetricsTypeScript()';
      console.log(
        `[CollisionComponent.animate] Executing isolated path [${this.selectedEngine.toUpperCase()}]: ${fnName}`
      );
    }

    const snapshot = this.physicsMathService.step(
      {
        x: this.currentX,
        y: this.currentY,
        vx: this.vx,
        vy: this.vy,
        radius: this.ball.radius,
        mass: this.ball.mass,
        gravity: this.gravity,
        friction: this.friction,
        restitution: this.restitution,
        width: this.canvasWidth,
        height: this.canvasHeight,
        collisionCount: this.collisionCount,
      },
      this.selectedEngine
    );

    this.applySnapshot(snapshot);

    this.clearCanvas();
    this.drawGrid();
    this.drawBall();

    if (!snapshot.stopped) {
      this.animationId = requestAnimationFrame(() => this.animate());
    } else {
      this.vx = 0;
      this.vy = 0;
      this.isPaused = true;
      console.log(
        `[CollisionComponent.animate] Simulation settled under [${this.selectedEngine.toUpperCase()}] after ${this.collisionCount} collisions.`
      );
      this.clearCanvas();
      this.drawGrid();
      this.drawBall();
      this.updateCalculations();
    }
  }

  private applySnapshot(snapshot: PhysicsSnapshot): void {
    this.currentX = snapshot.x;
    this.currentY = snapshot.y;
    this.vx = snapshot.vx;
    this.vy = snapshot.vy;
    this.collisionCount = snapshot.collisionCount;

    this.speed = snapshot.speed;
    this.kineticEnergy = snapshot.kineticEnergy;
    this.potentialEnergy = snapshot.potentialEnergy;
    this.totalEnergy = snapshot.totalEnergy;
    this.momentum = snapshot.momentum;

    this.formatFormulaStrings();
  }

  private formatFormulaStrings(): void {
    const height = this.canvasHeight - this.currentY;
    this.speedFormula = `√(${this.vx.toFixed(1)}² + ${this.vy.toFixed(1)}²) = ${this.speed.toFixed(2)}`;
    this.velocityFormula = `(${this.vx.toFixed(1)}, ${this.vy.toFixed(1)})`;
    this.keFormula = `½×${this.ball.mass}×${this.speed.toFixed(1)}² = ${this.kineticEnergy.toFixed(1)}`;
    this.peFormula = `${this.ball.mass}×${this.gravity}×${height.toFixed(1)} = ${this.potentialEnergy.toFixed(1)}`;
    this.totalFormula = `${this.kineticEnergy.toFixed(1)} + ${this.potentialEnergy.toFixed(1)} = ${this.totalEnergy.toFixed(1)}`;
    this.momentumFormula = `${this.ball.mass}×${this.speed.toFixed(1)} = ${this.momentum.toFixed(1)}`;
  }

  private clearCanvas(): void {
    if (this.ctx) this.ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight);
  }

  drawGrid(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;

    ctx.beginPath();
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;

    for (let x = 0; x <= this.canvasWidth; x += 50) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.canvasHeight);
    }
    for (let y = 0; y <= this.canvasHeight; y += 50) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.canvasWidth, y);
    }
    ctx.stroke();

    ctx.fillStyle = '#666';
    ctx.font = `${this.canvasWidth < 400 ? 8 : 10}px Arial`;
    for (let x = 0; x <= this.canvasWidth; x += 100) {
      ctx.fillText(x.toString(), x, this.canvasHeight - 5);
    }
    for (let y = 0; y <= this.canvasHeight; y += 100) {
      ctx.fillText(y.toString(), 5, y + 3);
    }
  }

  drawInitialPositionPreview(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    ctx.save();

    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#dc3545';
    ctx.strokeStyle = '#c82333';
    ctx.lineWidth = 2;

    const renderX = Math.max(
      this.ball.radius + 1,
      Math.min(this.canvasWidth - this.ball.radius - 1, this.xPosition)
    );
    const renderY = Math.max(
      this.ball.radius + 1,
      Math.min(this.canvasHeight - this.ball.radius - 1, this.yPosition)
    );

    ctx.beginPath();
    ctx.arc(renderX, renderY, this.ball.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.globalAlpha = 0.7;
    ctx.fillStyle = '#212529';
    ctx.font = `${this.canvasWidth < 400 ? 10 : 12}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('Start', renderX, renderY - 25);
    ctx.restore();
  }

  drawBall(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;

    const strokePadding = 1;
    const minX = this.ball.radius + strokePadding;
    const maxX = this.canvasWidth - this.ball.radius - strokePadding;
    const minY = this.ball.radius + strokePadding;
    const maxY = this.canvasHeight - this.ball.radius - strokePadding;

    const clampedX = Math.max(minX, Math.min(maxX, this.currentX));
    const clampedY = Math.max(minY, Math.min(maxY, this.currentY));
    const renderX = Math.round(clampedX);
    const renderY = Math.round(clampedY);

    const gradient = ctx.createRadialGradient(
      renderX - this.ball.radius * 0.3,
      renderY - this.ball.radius * 0.3,
      this.ball.radius * 0.2,
      renderX,
      renderY,
      this.ball.radius
    );
    gradient.addColorStop(0, '#ff6b6b');
    gradient.addColorStop(1, '#c44569');

    ctx.beginPath();
    ctx.arc(renderX, renderY, this.ball.radius, 0, Math.PI * 2);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.strokeStyle = '#92278f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.closePath();
  }

  updateCalculations(): void {
    const snapshot = this.physicsMathService.computeMetricsTypeScript({
      x: this.currentX,
      y: this.currentY,
      vx: this.vx,
      vy: this.vy,
      radius: this.ball.radius,
      mass: this.ball.mass,
      gravity: this.gravity,
      friction: this.friction,
      restitution: this.restitution,
      width: this.canvasWidth,
      height: this.canvasHeight,
      collisionCount: this.collisionCount,
    });
    this.applySnapshot(snapshot);
  }

  updatePosition(): void {
    this.currentX = this.xPosition;
    this.currentY = this.yPosition;

    if (this.ctx && this.canvas) {
      this.clearCanvas();
      this.drawGrid();
      this.drawInitialPositionPreview();
      if (this.isPlaying) this.drawBall();
    }
    this.updateCalculations();
  }
}
