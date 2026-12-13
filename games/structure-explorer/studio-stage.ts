import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

type Frame = { orthographic: boolean; width: number; height: number; zoom: number };
type ContactShadow = { x: number; y: number; width: number; height: number; opacity: number; angle?: number };
type StudioLighting = 'warm' | 'neutral' | 'dark-lab';

const LIGHTING = {
  warm: { key: '#fff8ef', rim: '#f2cf9e', sky: '#fffbf4', ground: '#a79279', shadow: '#77634c' },
  neutral: { key: '#ffffff', rim: '#dbe5f0', sky: '#ffffff', ground: '#7b8794', shadow: '#3a4654' },
  'dark-lab': { key: '#f5f9ff', rim: '#7cb4e8', sky: '#e6efff', ground: '#62788f', shadow: '#0c1118' },
};

/**
 * Demand-rendered tabletop for procedurally generated or imported exhibits.
 * Future exhibit budgets: 500 KB to 1.2 MB for logic, geometry and textures,
 * 15,000 to 40,000 triangles and at most 40 draw calls per exhibit. Prefer
 * Meshopt and 256/512 px WebP, with InstancedMesh for repeated particles.
 */
export class StudioStage {
  readonly scene = new THREE.Scene();
  readonly canvas: HTMLCanvasElement;
  readonly #renderer: THREE.WebGLRenderer;
  readonly #ortho = new THREE.OrthographicCamera(-7, 7, 5, -5, .1, 100);
  readonly #perspective = new THREE.PerspectiveCamera(30, 1, .1, 100);
  readonly #coarsePointer = matchMedia('(pointer: coarse)');
  readonly #shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly #observer: ResizeObserver;
  #environment: THREE.WebGLRenderTarget | null = null;
  #camera: THREE.OrthographicCamera | THREE.PerspectiveCamera = this.#perspective;
  #frame = 0;
  #disposed = false;
  #width = 1;
  #height = 1;

  constructor(private readonly host: HTMLElement, onResize: () => void, options?: { lighting?: StudioLighting }) {
    const declaredLighting = host.closest<HTMLElement>('[data-studio-lighting]')?.dataset.studioLighting;
    const lighting = LIGHTING[options?.lighting ??
      (declaredLighting === 'dark-lab' || declaredLighting === 'neutral' ? declaredLighting : 'warm')];
    this.#renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.#renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.#renderer.toneMappingExposure = 1.05;
    this.#renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.#renderer.setClearColor(0x000000, 0);
    this.canvas = this.#renderer.domElement;
    this.#ortho.position.z = this.#perspective.position.z = 24;

    const key = new THREE.DirectionalLight(lighting.key, 2.35);
    key.position.set(-3, 7, 10);
    const rim = new THREE.DirectionalLight(lighting.rim, 1.15);
    rim.position.set(3, 4, -7);
    this.scene.add(key, rim, new THREE.HemisphereLight(lighting.sky, lighting.ground, 1.2));
    this.#shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      color: lighting.shadow, map: shadowTexture(), transparent: true, depthWrite: false, toneMapped: false,
    }));
    this.#shadow.position.z = -5;
    this.#shadow.renderOrder = -1;
    this.scene.add(this.#shadow);
    this.restoreEnvironment();
    this.#observer = new ResizeObserver(onResize);
    this.#observer.observe(host);
  }

  get camera() { return this.#camera; }

  restoreEnvironment(): void {
    this.#environment?.dispose();
    const pmrem = new THREE.PMREMGenerator(this.#renderer);
    const room = new RoomEnvironment();
    try {
      this.#environment = pmrem.fromScene(room, .05, .1, 100, { size: 128 });
      this.scene.environment = this.#environment.texture;
      this.scene.environmentIntensity = .52;
    } finally {
      room.dispose();
      pmrem.dispose();
    }
  }

  resize(): void {
    this.#width = Math.max(1, this.host.clientWidth);
    this.#height = Math.max(1, this.host.clientHeight);
    const mobile = this.#coarsePointer.matches || window.innerWidth <= 760;
    const ratio = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2);
    if (this.#renderer.getPixelRatio() !== ratio) this.#renderer.setPixelRatio(ratio);
    this.#renderer.setSize(this.#width, this.#height, false);
  }

  frame({ orthographic, width, height, zoom }: Frame): void {
    if (orthographic) {
      this.#camera = this.#ortho;
      this.#ortho.left = -width / 2;
      this.#ortho.right = width / 2;
      this.#ortho.top = height / 2;
      this.#ortho.bottom = -height / 2;
      this.#ortho.zoom = zoom;
    } else {
      this.#camera = this.#perspective;
      this.#perspective.aspect = width / height;
      const fieldHeight = 2 * this.#perspective.position.z * Math.tan(THREE.MathUtils.degToRad(this.#perspective.fov / 2));
      this.#perspective.zoom = zoom * fieldHeight / height;
    }
    this.#camera.updateProjectionMatrix();
  }

  contact({ x, y, width, height, opacity, angle = 0 }: ContactShadow): void {
    this.#shadow.visible = opacity > 0;
    this.#shadow.position.x = x;
    this.#shadow.position.y = y;
    this.#shadow.scale.set(width, height, 1);
    this.#shadow.rotation.z = angle;
    this.#shadow.material.opacity = opacity;
  }

  render(): void {
    if (this.#disposed) return;
    this.#renderer.render(this.scene, this.#camera);
    const { calls, triangles, frame } = this.#renderer.info.render;
    const data = this.host.dataset;
    data.threeReady = 'true';
    data.drawCalls = String(calls);
    data.triangles = String(triangles);
    data.renderFrame = String(frame);
  }

  requestFrame(run: FrameRequestCallback): void {
    this.cancelFrame();
    if (!this.#disposed) this.#frame = requestAnimationFrame(time => {
      this.#frame = 0;
      run(time);
    });
  }

  cancelFrame(): void {
    if (this.#frame) cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.cancelFrame();
    this.#observer.disconnect();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse(object => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material);
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      }
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    textures.forEach(texture => texture.dispose());
    this.#environment?.dispose();
    this.#renderer.dispose();
    this.canvas.remove();
  }
}

function shadowTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,.7)');
  gradient.addColorStop(.42, 'rgba(255,255,255,.36)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function manageScene(host: HTMLElement, stage: StudioStage, hooks: {
  draw: () => void;
  motion: MediaQueryList;
  pause: () => void;
  settle: () => void;
  cleanup: () => void;
}) {
  let active = true, visible = true, blurred = false, lost = false, disposed = false;
  const events = new AbortController(), options = { signal: events.signal };
  const live = () => active && visible && !blurred && !lost && !disposed && !document.hidden;
  const drawable = () => (live() || (!host.dataset.threeReady && !lost && active && !disposed && !document.hidden))
    && host.clientWidth > 0 && host.clientHeight > 0;
  function resize() {
    if (!drawable()) return;
    stage.resize();
    hooks.draw();
  }
  function stop() {
    hooks.pause();
    stage.cancelFrame();
  }
  function freeze() { blurred = true; stop(); }
  function resume() { blurred = false; resize(); }
  const observer = new IntersectionObserver(records => {
    visible = Boolean(records.at(-1)?.isIntersecting);
    if (visible) resize();
    else stop();
  });
  observer.observe(host);
  stage.canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    delete host.dataset.threeReady;
    stop();
  }, options);
  stage.canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    stage.restoreEnvironment();
    resize();
  }, options);
  window.addEventListener('blur', freeze, options);
  window.addEventListener('focus', resume, options);
  window.addEventListener('pagehide', event => { if (event.persisted) freeze(); else destroy(); }, options);
  window.addEventListener('pageshow', event => { if (event.persisted) resume(); }, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) freeze(); else resume(); }, options);
  hooks.motion.addEventListener('change', () => {
    hooks.settle();
    if (drawable()) stage.requestFrame(hooks.draw);
  }, options);
  function destroy() {
    if (disposed) return;
    disposed = true;
    stop();
    events.abort();
    observer.disconnect();
    for (const key of ['threeReady','drawCalls','triangles','renderFrame']) delete host.dataset[key];
    hooks.cleanup();
    stage.dispose();
  }
  stage.resize();
  return {
    live, drawable, resize, destroy,
    get disposed() { return disposed; },
    setActive(next: boolean) {
      active = next;
      if (next) resize();
      else stop();
    },
  };
}
