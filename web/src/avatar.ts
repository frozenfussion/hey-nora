import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { Motion, type Mode } from './motion';
import { StageView } from './view';

export class Avatar {
  private renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  private camera = new THREE.PerspectiveCamera(22, 1, 0.01, 100);
  private scene = new THREE.Scene();
  private vrm?: VRM;
  private height = 1.6;
  private bottom = 0;
  private generation = 0;
  private head = new THREE.Vector3(0, 1.45, 0);
  private centerX = 0;
  private motion?: Motion;
  private mode: Mode = 'ready';
  private view: StageView;
  private zoom = 1;
  private then = performance.now();

  constructor(
    private host: HTMLElement,
    private mouth: () => number[],
  ) {
    this.view = new StageView(host);
    this.zoom = this.view.zoom;
    this.host.append(this.renderer.domElement);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.add(new THREE.HemisphereLight(0xfff5e1, 0x95847c, 1.75));
    const softbox = new THREE.DirectionalLight(0xfff1df, 2.1);
    softbox.position.set(2, 3, 4);
    this.scene.add(softbox, this.camera);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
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
    this.scene.add(vrm.scene);
    vrm.update(0);
    vrm.scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(vrm.scene, true);
    this.height = bounds.max.y - bounds.min.y;
    this.bottom = bounds.min.y;
    this.camera.near = this.height * 0.005;
    this.camera.far = this.height * 100;
    this.camera.updateProjectionMatrix();
    this.centerX = (bounds.max.x + bounds.min.x) / 2;
    this.head.set(this.centerX, this.bottom + 0.9 * this.height, 0);
    vrm.humanoid.getRawBoneNode('head')?.getWorldPosition(this.head);
    this.motion = new Motion(vrm, this.height);
    this.motion.setMode(this.mode);
    this.frameCamera();
    vrm.springBoneManager?.reset();
    this.host.dataset.model = 'ready';
    return true;
  }

  setMode(mode: Mode) {
    this.mode = mode;
    this.motion?.setMode(mode);
  }

  phrase(text: string) {
    this.motion?.phrase(text);
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frameCamera();
  }

  private frameCamera() {
    const h = this.height;
    const z = this.zoom;
    const upper = Math.min(1, z);
    const close = Math.max(0, z - 1);
    // Vertical spans are relative to the character. Keep the crown visible and
    // allow shoulder room on narrow stages, including custom head proportions.
    const crown = this.bottom + h;
    const headSize = THREE.MathUtils.clamp(crown - this.head.y, 0.09 * h, 0.25 * h);
    const faceSpan = Math.max(2.05 * headSize, 0.29 * h);
    const lerp = THREE.MathUtils.lerp;
    const span = lerp(lerp(1.09 * h, 0.57 * h, upper), faceSpan, close);
    const width = lerp(lerp(0.52 * h, 0.45 * h, upper), 0.22 * h, close);
    const targetY = lerp(lerp(this.bottom + h / 2, crown - 0.245 * h, upper),
      this.head.y + headSize * 0.12, close);
    const targetX = lerp(this.centerX, this.head.x, upper);
    const distance = Math.max(span, width / this.camera.aspect) /
      (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.camera.position.set(targetX, targetY, this.head.z + distance);
    this.camera.lookAt(targetX, targetY, this.head.z);
  }

  private frame = (now: number) => {
    const dt = Math.min(0.12, (now - this.then) / 1000);
    this.then = now;
    if (this.zoom !== this.view.zoom) {
      this.zoom = THREE.MathUtils.damp(this.zoom, this.view.zoom, 8, dt);
      if (Math.abs(this.zoom - this.view.zoom) < 0.001) this.zoom = this.view.zoom;
      this.frameCamera();
    }
    this.motion?.update(dt, this.mouth());
    this.vrm?.update(dt);
    this.renderer.render(this.scene, this.camera);
  };
}
