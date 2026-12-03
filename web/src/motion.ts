import { MathUtils, Object3D } from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';

export type Mode = 'ready' | 'listening' | 'thinking' | 'talking';
const { damp, clamp, smoothstep } = MathUtils;
const random = MathUtils.randFloat;
const vowels = ['aa', 'ih', 'ou', 'ee', 'oh'];

// Animate the normalized skeleton so that each model keeps its own bone axes and proportions.
export class Motion {
  mode: Mode = 'ready';
  private mood = 'relaxed';
  private gaze = new Object3D();
  private nextShift = 0;
  private weight = 0;
  private weightTarget = 0.5;
  private glance = 0;
  private glanceUntil = 0;
  private nextBlink = 1.7;
  private doubleBlink = false;
  private hand = 1;
  private beat = -10;
  private duration = 1;
  private strength = 0;
  private phrasePending = false;
  private quiet = 1;
  private energy = 0;
  private left = 0;
  private right = 0;
  private nextNod = 0;
  private nodStart = -10;
  private time = 0;
  private restHipX: number;

  constructor(private vrm: VRM, private height: number) {
    this.restHipX = vrm.humanoid.getNormalizedBoneNode('hips')?.position.x ?? 0;
    if (vrm.lookAt) vrm.lookAt.target = this.gaze;
    this.update(0.1, [0, 0, 0, 0, 0]);
  }

  setMode(mode: Mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'talking') this.phrasePending = true;
    if (mode === 'ready' || mode === 'listening') {
      this.mood = 'relaxed';
      this.beat = -10;
      this.phrasePending = false;
      this.nextNod = this.time + 0.45;
      for (const name of vowels) this.vrm.expressionManager?.setValue(name, 0);
    }
  }

  phrase(text: string) {
    this.phrasePending = true;
    this.mood = /\b(wow|surpris\w*|amazing|goodness|whoa|gosh)\b/i.test(text) ? 'surprised'
      : /\b(hi|hey|hello|hiya|lovely|great|glad|good|happy|love|wonderful|delighted)\b|!/i.test(text) ? 'happy' : 'relaxed';
  }

  private rotate(name: VRMHumanBoneName, x: number, y: number, z: number, dt: number) {
    const r = this.vrm.humanoid.getNormalizedBoneNode(name)?.rotation;
    if (r) r.set(damp(r.x, x, 10, dt), damp(r.y, y, 10, dt), damp(r.z, z, 10, dt));
  }

  private arm(side: 'left' | 'right', lift: number, sway: number, breath: number, dt: number) {
    const sign = side === 'left' ? 1 : -1;
    this.rotate(`${side}Shoulder`, -0.04 * lift, -sign * 0.08 * lift, sign * (0.035 * breath + 0.12 * lift), dt);
    this.rotate(`${side}UpperArm`, -0.10 - 0.83 * lift + 0.035 * sway, -sign * 0.10 * lift,
      -sign * (1.31 - 0.37 * lift + 0.025 * sway), dt);
    this.rotate(`${side}LowerArm`, -0.09 * lift, -sign * (0.22 + 1.5 * lift), sign * (0.04 + 0.25 * lift), dt);
    this.rotate(`${side}Hand`, sign * (0.12 + 0.85 * lift), -sign * 0.12 * lift, sign * (0.07 + 0.15 * lift), dt);
    for (const [i, finger] of (['Index', 'Middle', 'Ring', 'Little'] as const).entries()) {
      const curl = (0.14 + 0.04 * i) * (1 - 0.73 * lift);
      this.rotate(`${side}${finger}Proximal`, 0, sign * (1.5 - i) * 0.045 * lift, -sign * curl, dt);
      this.rotate(`${side}${finger}Intermediate`, 0, 0, -sign * curl, dt);
    }
  }

  update(dt: number, mouth: number[]) {
    const t = this.time += dt;
    const talking = this.mode === 'talking';
    const listening = this.mode === 'listening';
    const thinking = this.mode === 'thinking';
    const volume = talking ? Math.min(1, mouth.reduce((sum, value) => sum + value, 0)) : 0;
    this.energy = damp(this.energy, volume, 9, dt);
    const onset = volume > 0.14 && this.quiet > 0.16;
    this.quiet = volume < 0.10 ? this.quiet + dt : 0;
    const elapsed = t - this.beat;
    if (talking && volume > 0.10 && elapsed > this.duration * 0.72 &&
        (this.phrasePending || onset || elapsed > this.duration + 0.25)) {
      this.beat = t;
      this.duration = random(1.15, 1.85);
      this.strength = 0.64 + 0.36 * volume;
      this.hand *= -1;
      this.phrasePending = false;
    }
    const phase = clamp((t - this.beat) / this.duration, 0, 1);
    const stroke = talking ? smoothstep(phase, 0, 0.23) * (1 - smoothstep(phase, 0.48, 1)) : 0;
    const lift = stroke * this.strength * (0.87 + 0.13 * this.energy);
    this.left = damp(this.left, lift * (this.hand > 0 ? 1 : 0.20), 12, dt);
    this.right = damp(this.right, lift * (this.hand < 0 ? 1 : 0.20), 12, dt);

    if (t >= this.nextShift) {
      this.weightTarget = -Math.sign(this.weightTarget) * random(0.38, 1);
      this.nextShift = t + random(3, 6);
      this.glance = Math.random() < 0.55 ? random(-1, 1) : 0;
      this.glanceUntil = t + random(0.8, 1.6);
    }
    this.weight = damp(this.weight, this.weightTarget, 1.2, dt);
    const glance = thinking ? 0.86 : this.mode === 'ready' && t < this.glanceUntil ? this.glance : 0;
    const breath = Math.sin(t * 1.55 + 0.24 * Math.sin(t * 0.7));
    const hips = this.vrm.humanoid.getNormalizedBoneNode('hips');
    if (hips) hips.position.x = this.restHipX + this.weight * this.height * 0.009;
    this.rotate('hips', 0, 0.025 * this.weight, -0.02 * this.weight, dt);
    this.arm('left', this.left, this.weight + breath * 0.3, breath, dt);
    this.arm('right', this.right, -this.weight + breath * 0.3, breath, dt);
    const accent = this.left - this.right;
    this.rotate('spine', listening ? 0.095 : 0.045 * lift, 0.09 * accent, 0.026 * this.weight, dt);
    this.rotate('chest', -0.026 * breath, -0.05 * accent, 0, dt);
    if (listening && t > this.nextNod) {
      this.nodStart = t;
      this.nextNod = t + random(1.8, 3.4);
    }
    const nod = listening ? Math.sin(Math.PI * clamp((t - this.nodStart) / 0.64, 0, 1)) : 0;
    this.rotate('head', thinking ? -0.10 : 0.10 * nod + 0.08 * lift - 0.02 * breath,
      0.22 * glance - 0.08 * accent, thinking ? 0.145 : 0.072 * accent - 0.035 * this.weight, dt);
    const head = this.vrm.humanoid.getRawBoneNode('head');
    const eyeHeight = head ? head.matrixWorld.elements[13] : this.height * 0.9;
    this.gaze.position.set(damp(this.gaze.position.x, glance * this.height * 1.8, 7, dt),
      damp(this.gaze.position.y, eyeHeight + this.height * (thinking ? 1.2 : 0.04), 7, dt), this.height);
    this.gaze.updateMatrixWorld();
    this.face(dt, mouth, talking);
  }

  private face(dt: number, mouth: number[], talking: boolean) {
    const face = this.vrm.expressionManager;
    if (!face) return;
    vowels.forEach((v, i) => face.setValue(v, talking ? mouth[i] : 0));
    const blinkTime = this.time - this.nextBlink;
    const blink = smoothstep(blinkTime, 0, 0.075) * (1 - smoothstep(blinkTime, 0.075, 0.19));
    if (face.getExpression('blink')) face.setValue('blink', blink);
    else {
      face.setValue('blinkLeft', blink);
      face.setValue('blinkRight', blink);
    }
    if (blinkTime > 0.19) {
      this.doubleBlink = !this.doubleBlink && Math.random() < 0.18;
      this.nextBlink = this.time + (this.doubleBlink ? 0.10 : random(2.1, 5.2));
    }
    for (const mood of ['happy', 'surprised', 'relaxed']) {
      const preset = face.getExpression(mood);
      if (!preset) continue;
      // Some imported presets explicitly block vowels even at a very small weight.
      if (talking && preset.overrideMouth !== 'none') { face.setValue(mood, 0); continue; }
      const target = talking && this.mood === mood ? (mood === 'relaxed' ? 0.43 : 0.76)
        : mood === 'happy' ? 0.12 : mood === 'relaxed' ? 0.17 : 0;
      face.setValue(mood, damp(preset.weight, target, 8, dt));
    }
  }
}
