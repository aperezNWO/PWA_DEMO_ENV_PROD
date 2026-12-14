import {
  Component,
  OnInit,
  AfterViewInit,
  OnDestroy,
  ElementRef,
  viewChild,
  inject,
  signal,
  computed,
  effect,
  afterNextRender
} from '@angular/core';
import { ActivatedRoute         } from '@angular/router';
import { BackendService         } from 'src/app/_services/BackendService/backend.service';
import { SpeechService          } from 'src/app/_services/__Utils/SpeechService/speech.service';
import { BaseReferenceComponent } from 'src/app/_components/base-reference/base-reference.component';
import { ConfigService          } from 'src/app/_services/__Utils/ConfigService/config.service';
import { OrbitControls          } from 'three/examples/jsm/controls/OrbitControls.js';
import { Tween, Easing, Group   } from '@tweenjs/tween.js';
import { CommonModule           } from '@angular/common';
import { ReactiveFormsModule    } from '@angular/forms';
import { SharedModule           } from '../../../shared/shared.module';
import { PAGE_TITLE_LOG, PAGE_TITLE_NO_SOUND, PAGE_GAMES_HANOI_3D } from 'src/app/_models/common';
import * as THREE from 'three';

export interface HanoiMove {
  from: number;
  to: number;
}

export interface HanoiSceneConfig {
  numDisks:         number;
  cameraFov:        number;
  cameraY:          number;
  cameraZ:          number;
  ambientIntensity: number;
  tweenDuration:    number;
  tweenLiftHeight:  number;
  bgColor:          string;
  towerColor:       string;
  diskColors:       string[];
}

// Default 6 disks and highest velocity (lowest tweenDuration = 100ms)
const DEFAULT_CONFIG: HanoiSceneConfig = {
  numDisks:         6,
  cameraFov:        75,
  cameraY:          10,
  cameraZ:          15,
  ambientIntensity: 0.8,
  tweenDuration:    100,
  tweenLiftHeight:  8,
  bgColor:          '#1a1a1a',
  towerColor:       '#888888',
  diskColors:       ['#e74c3c', '#3498db', '#2ecc71', '#f39c12', '#9b59b6', '#1abc9c', '#e67e22', '#ec407a'],
};

@Component({
  selector: 'app-game-hanoi3d',
  templateUrl: './game-hanoi3d.component.html',
  styleUrl: './game-hanoi3d.component.css',
  providers: [{ provide: PAGE_TITLE_LOG, useValue: PAGE_GAMES_HANOI_3D }],
  imports: [
      CommonModule,
      SharedModule,
      ReactiveFormsModule,
  ],
  standalone: true,
})
export class GameHanoi3dComponent extends BaseReferenceComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly rendererContainer = viewChild<ElementRef>('rendererContainer');

  readonly config = signal<HanoiSceneConfig>({
    ...DEFAULT_CONFIG,
    diskColors: [...DEFAULT_CONFIG.diskColors],
  });

  readonly numDisks         = computed(() => this.config().numDisks);
  readonly cameraFov        = computed(() => this.config().cameraFov);
  readonly cameraY          = computed(() => this.config().cameraY);
  readonly cameraZ          = computed(() => this.config().cameraZ);
  readonly ambientIntensity = computed(() => this.config().ambientIntensity);
  readonly tweenDuration    = computed(() => this.config().tweenDuration);
  readonly tweenLiftHeight  = computed(() => this.config().tweenLiftHeight);
  readonly bgColor          = computed(() => this.config().bgColor);
  readonly towerColor       = computed(() => this.config().towerColor);
  readonly diskColors       = computed(() => this.config().diskColors);

  private readonly currentMoveSignal  = signal<number>(0);
  private readonly isAnimatingSignal  = signal<boolean>(false);
  private readonly movesSignal        = signal<HanoiMove[]>([]);
  private readonly hasStartedSignal   = signal<boolean>(false);
  private readonly isPausedSignal     = signal<boolean>(false);
  private readonly showControlsSignal = signal<boolean>(false);

  readonly currentMove  = computed(() => this.currentMoveSignal());
  readonly isAnimating  = computed(() => this.isAnimatingSignal());
  readonly moves        = computed(() => this.movesSignal());
  readonly totalMoves   = computed(() => this.movesSignal().length);
  readonly hasStarted   = computed(() => this.hasStartedSignal());
  readonly isPaused     = computed(() => this.isPausedSignal());
  readonly showControls = computed(() => this.showControlsSignal());

  readonly progressPct = computed(() =>
    this.totalMoves() > 0
      ? Math.round((this.currentMoveSignal() / this.totalMoves()) * 100)
      : 0
  );

  readonly isSolved = computed(() =>
    this.hasStarted() && this.totalMoves() > 0 && this.currentMoveSignal() >= this.totalMoves()
  );

  readonly statusMessage = computed(() => {
    if (this.isSolved()) {
      return `Puzzle solved in ${this.totalMoves()} moves (${this.numDisks()} disks).`;
    }
    if (!this.hasStarted()) {
      return `Ready with ${this.numDisks()} disks (${this.totalMoves()} moves). Press Start to begin.`;
    }
    if (this.isPaused()) {
      return `Paused at move ${this.currentMove()} of ${this.totalMoves()}.`;
    }
    const nextMove = this.moves()[this.currentMove()];
    const moveDesc = nextMove ? `Tower ${nextMove.from + 1} → Tower ${nextMove.to + 1}` : 'Finalizing';
    return `Running move ${Math.min(this.currentMove() + 1, this.totalMoves())} of ${this.totalMoves()} (${moveDesc}).`;
  });

  private scene!:        THREE.Scene;
  private camera!:       THREE.PerspectiveCamera;
  private renderer!:     THREE.WebGLRenderer;
  private controls!:     OrbitControls;
  private ambientLight!: THREE.AmbientLight;
  private tweenGroup     = new Group();

  private disks:  THREE.Mesh[] = [];
  private towers: THREE.Mesh[] = [];

  private animationFrameId: number | null = null;
  private readonly TOWER_SPACING = 6;
  private resizeObserver: ResizeObserver | null = null;

  constructor() {
    super(
      inject(ConfigService),
      inject(BackendService),
      inject(ActivatedRoute),
      inject(SpeechService),
      PAGE_TITLE_NO_SOUND
    );

    afterNextRender(() => {
      this.initScene();
      this.animate();
    });

    effect(() => {
      if (this.isSolved()) {
        console.log('🎉 Puzzle solved! Total moves:', this.totalMoves());
      }
    });
  }

  ngOnInit(): void {}
  ngAfterViewInit(): void {}

  ngOnDestroy(): void {
    this.cleanupScene();
  }

  private initScene(): void {
    const el = this.rendererContainer()!.nativeElement;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.config().bgColor);

    this.camera = new THREE.PerspectiveCamera(
      this.config().cameraFov,
      el.offsetWidth / el.offsetHeight,
      0.1,
      1000
    );
    this.camera.position.set(0, this.config().cameraY, this.config().cameraZ);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(el.offsetWidth, el.offsetHeight);
    el.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);

    this.resizeObserver = new ResizeObserver(() => this.onContainerResize(el));
    this.resizeObserver.observe(el);

    this.ambientLight = new THREE.AmbientLight(0xffffff, this.config().ambientIntensity);
    this.scene.add(this.ambientLight);

    const baseGeo = new THREE.BoxGeometry(22, 0.3, 4);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x4a3728 });
    const base    = new THREE.Mesh(baseGeo, baseMat);
    base.position.set(0, -0.15, 0);
    this.scene.add(base);

    this.createTowers();
    this.createDisks();
    this.solveHanoi(this.config().numDisks, 0, 2, 1);
  }

  private createTowers(): void {
    const geo = new THREE.CylinderGeometry(0.2, 0.2, 5, 32);
    const mat = new THREE.MeshStandardMaterial({ color: this.config().towerColor });
    for (let i = 0; i < 3; i++) {
      const tower = new THREE.Mesh(geo, mat);
      tower.position.set((i - 1) * this.TOWER_SPACING, 2.5, 0);
      this.towers.push(tower);
      this.scene.add(tower);
    }
  }

  private createDisks(): void {
    const cfg    = this.config();
    const colors = cfg.diskColors;
    for (let i = 0; i < cfg.numDisks; i++) {
      const radius   = Math.max(0.5, 2.5 - (i * 0.3));
      const geo      = new THREE.CylinderGeometry(radius, radius, 0.6, 32);
      const colorVal = colors[i] ?? `#${new THREE.Color().setHSL(i / cfg.numDisks, 0.7, 0.5).getHexString()}`;
      const mat      = new THREE.MeshStandardMaterial({ color: new THREE.Color(colorVal) });
      const disk     = new THREE.Mesh(geo, mat);
      disk.position.set(-this.TOWER_SPACING, (i * 0.7) + 0.3, 0);
      this.disks.push(disk);
      this.scene.add(disk);
    }
  }

  private solveHanoi(n: number, s: number, t: number, a: number): void {
    if (n > 0) {
      this.solveHanoi(n - 1, s, a, t);
      this.movesSignal.update(moves => [...moves, { from: s, to: t }]);
      this.solveHanoi(n - 1, a, t, s);
    }
  }

  private onContainerResize(el: HTMLElement): void {
    if (!this.renderer || !this.camera) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private animateMove(): void {
    if (this.currentMoveSignal() >= this.totalMoves()) return;
    if (this.isAnimatingSignal())                       return;
    if (!this.hasStartedSignal())                       return;
    if (this.isPausedSignal())                          return;

    this.isAnimatingSignal.set(true);

    const move     = this.movesSignal()[this.currentMoveSignal()];
    const sourceX  = (move.from - 1) * this.TOWER_SPACING;
    const targetX  = (move.to   - 1) * this.TOWER_SPACING;
    const duration = this.config().tweenDuration;
    const liftH    = this.config().tweenLiftHeight;

    const disksOnSource = this.disks
      .filter(d => Math.abs(d.position.x - sourceX) < 0.5)
      .sort((a, b) => b.position.y - a.position.y);

    if (disksOnSource.length > 0) {
      const disk          = disksOnSource[0];
      const disksOnTarget = this.disks.filter(d => Math.abs(d.position.x - targetX) < 0.5);
      const targetY       = (disksOnTarget.length * 0.7) + 0.3;

      new Tween(disk.position, this.tweenGroup)
        .to({ y: liftH }, duration)
        .easing(Easing.Quadratic.Out)
        .onComplete(() => {
          new Tween(disk.position, this.tweenGroup)
            .to({ x: targetX }, duration)
            .easing(Easing.Quadratic.InOut)
            .onComplete(() => {
              new Tween(disk.position, this.tweenGroup)
                .to({ y: targetY }, duration)
                .easing(Easing.Bounce.Out)
                .onComplete(() => {
                  this.currentMoveSignal.update(m => m + 1);
                  this.isAnimatingSignal.set(false);
                })
                .start();
            })
            .start();
        })
        .start();
    } else {
      console.error('No disk found at source!', sourceX);
      this.currentMoveSignal.update(m => m + 1);
      this.isAnimatingSignal.set(false);
    }
  }

  private animate(): void {
    this.animationFrameId = requestAnimationFrame(() => this.animate());
    this.tweenGroup.update();
    this.controls.update();

    if (!this.isAnimating()) {
      this.animateMove();
    }

    this.renderer.render(this.scene, this.camera);
  }

  startPuzzle(): void {
    this.hasStartedSignal.set(true);
    this.isPausedSignal.set(false);
  }

  togglePause(): void {
    this.isPausedSignal.update(v => !v);
  }

  toggleControls(): void {
    this.showControlsSignal.update(v => !v);
  }

  resetToDefaults(): void {
    this.config.set({ ...DEFAULT_CONFIG, diskColors: [...DEFAULT_CONFIG.diskColors] });
    this.restart();
  }

  setNumDisks(value: number): void {
    this.config.update(c => ({ ...c, numDisks: value }));
  }

  setCameraFov(value: number): void {
    this.config.update(c => ({ ...c, cameraFov: value }));
    if (this.camera) {
      this.camera.fov = value;
      this.camera.updateProjectionMatrix();
    }
  }

  setCameraY(value: number): void {
    this.config.update(c => ({ ...c, cameraY: value }));
    if (this.camera) this.camera.position.setY(value);
  }

  setCameraZ(value: number): void {
    this.config.update(c => ({ ...c, cameraZ: value }));
    if (this.camera) this.camera.position.setZ(value);
  }

  setAmbientIntensity(value: number): void {
    this.config.update(c => ({ ...c, ambientIntensity: value }));
    if (this.ambientLight) this.ambientLight.intensity = value;
  }

  setTweenDuration(value: number): void {
    this.config.update(c => ({ ...c, tweenDuration: value }));
  }

  setTweenLiftHeight(value: number): void {
    this.config.update(c => ({ ...c, tweenLiftHeight: value }));
  }

  setBgColor(value: string): void {
    this.config.update(c => ({ ...c, bgColor: value }));
    if (this.scene) this.scene.background = new THREE.Color(value);
  }

  setTowerColor(value: string): void {
    this.config.update(c => ({ ...c, towerColor: value }));
    this.towers.forEach(t =>
      (t.material as THREE.MeshStandardMaterial).color.set(value)
    );
  }

  setDiskColor(index: number, value: string): void {
    this.config.update(c => {
      const diskColors  = [...c.diskColors];
      diskColors[index] = value;
      return { ...c, diskColors };
    });
    if (this.disks[index]) {
      (this.disks[index].material as THREE.MeshStandardMaterial).color.set(value);
    }
  }

  restart(): void {
    this.cleanupScene();

    this.currentMoveSignal.set(0);
    this.isAnimatingSignal.set(false);
    this.movesSignal.set([]);
    this.hasStartedSignal.set(false);
    this.isPausedSignal.set(false);

    this.disks      = [];
    this.towers     = [];
    this.tweenGroup = new Group();

    this.initScene();
    this.animate();
  }

  private cleanupScene(): void {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.tweenGroup.removeAll();
    this.disks.forEach(d => {
      d.geometry.dispose();
      (d.material as THREE.Material).dispose();
    });
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}
