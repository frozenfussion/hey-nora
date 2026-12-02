import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';

export class Avatar {
  private renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  private camera = new THREE.PerspectiveCamera(22, 1, 0.01, 100);
  private scene = new THREE.Scene();
  private vrm?: VRM;
  private height = 1.6;
  private bottom = 0;
  private generation = 0;
  private mood = 'relaxed';
  private then = performance.now();
  private blinkAt = 2 + Math.random() * 3;

  constructor(
    private host: HTMLElement,
    private mouth: () => number[],
  ) {
    this.host.append(this.renderer.domElement);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.add(new THREE.HemisphereLight(0xfff5e1, 0x95847c, 1.75));
    const softbox = new THREE.DirectionalLight(0xfff1df, 2.1);
    softbox.position.set(2, 3, 4);
    this.scene.add(softbox, this.camera);
    new ResizeObserver(() => this.frameCamera()).observe(host);
    this.frameCamera();
    this.renderer.setAnimationLoop(this.frame);
  }

  async load(url: string) {
    const generation = ++this.generation;
    const manager = new THREE.LoadingManager();
    // VRM is a self-contained binary. Embedded textures may use blob URLs.
    manager.setURLModifier((path) => {
      if (path === url || path.startsWith('blob:') || path.startsWith('data:')) return path;
      throw Error('Export a self-contained VRM 1.0 file.');
    });
    const loader = new GLTFLoader(manager);
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(url);
    const vrm: VRM | undefined = gltf.userData.vrm;
    if (!vrm || vrm.meta.metaVersion !== '1' || generation !== this.generation) {
      VRMUtils.deepDispose(gltf.scene);
      if (generation !== this.generation) return false;
      throw Error('Choose a VRM 1.0 character exported from VRoid Studio.');
    }
    if (this.vrm) {
      this.scene.remove(this.vrm.scene);
      VRMUtils.deepDispose(this.vrm.scene);
    }
    this.vrm = vrm;
    this.poseArms(vrm, 0);
    vrm.humanoid.getNormalizedBoneNode('leftLowerArm')?.rotation.set(0, -0.22, -0.06);
    vrm.humanoid.getNormalizedBoneNode('rightLowerArm')?.rotation.set(0, 0.22, 0.06);
    vrm.update(0);
    vrm.scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(vrm.scene, true);
    this.height = bounds.max.y - bounds.min.y;
    this.bottom = bounds.min.y;
    if (vrm.lookAt) vrm.lookAt.target = this.camera;
    this.scene.add(vrm.scene);
    this.frameCamera();
    vrm.springBoneManager?.reset();
    this.host.dataset.model = 'ready';
    return true;
  }

  expression(text: string) {
    this.mood = /wow|surpris|amazing|goodness|really\?/i.test(text)
      ? 'surprised'
      : /lovely|hello|hiya|great|glad|good|happy|love|wonderful|!/i.test(text)
        ? 'happy'
        : 'relaxed';
  }

  private poseArms(vrm: VRM, breath: number) {
    const forward = -0.07 - 0.012 * breath;
    const drop = 1.39 + 0.01 * breath;
    vrm.humanoid.getNormalizedBoneNode('leftUpperArm')?.rotation.set(forward, 0, -drop);
    vrm.humanoid.getNormalizedBoneNode('rightUpperArm')?.rotation.set(forward, 0, drop);
  }

  private frameCamera() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const mobile = matchMedia('(max-width:720px)').matches;
    const target = this.bottom + this.height * (mobile ? 0.765 : 0.5);
    const distance =
      (this.height * (mobile ? 0.49 : 1.03)) / (2 * Math.tan(THREE.MathUtils.degToRad(11)));
    this.camera.aspect = w / h;
    this.camera.position.set(0, target, distance);
    this.camera.lookAt(0, target, 0);
    this.camera.updateProjectionMatrix();
  }

  private frame = (now: number) => {
    const dt = Math.min(0.05, (now - this.then) / 1000);
    this.then = now;
    const t = now / 1000;
    if (this.vrm) {
      const { humanoid, expressionManager: face } = this.vrm;
      const values = this.mouth();
      const amplitude = values.reduce((a, b) => a + b, 0);
      ['aa', 'ih', 'ou', 'ee', 'oh'].forEach((v, i) => face?.setValue(v, values[i]));
      if (t > this.blinkAt + 0.18) this.blinkAt = t + 2.4 + Math.random() * 3.8;
      face?.setValue('blink', Math.max(0, 1 - Math.abs(t - this.blinkAt - 0.09) / 0.09));
      for (const mood of ['relaxed', 'happy', 'surprised']) {
        const target = mood === this.mood ? 0.14 + 0.36 * amplitude : 0;
        face?.setValue(mood, THREE.MathUtils.damp(face.getValue(mood) ?? 0, target, 5, dt));
      }
      const head = humanoid.getNormalizedBoneNode('head');
      if (head)
        head.rotation.set(
          0.025 * Math.sin(t * 1.1) + 0.055 * amplitude * Math.sin(t * 5),
          0.048 * Math.sin(t * 0.82),
          0.027 * Math.sin(t * 0.65),
        );
      const spine = humanoid.getNormalizedBoneNode('spine');
      const breath = Math.sin(t * 1.6);
      if (spine)
        spine.rotation.set(0.015 * breath, 0.016 * Math.sin(t * 0.73), 0.012 * Math.sin(t));
      this.vrm.scene.position.y = 0.0025 * breath;
      this.poseArms(this.vrm, breath);
      this.vrm.update(dt);
    }
    this.renderer.render(this.scene, this.camera);
  };
}
