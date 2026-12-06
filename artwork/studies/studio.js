import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { studies, pool, coat } from "./objects.js";
import { unpack } from "./solids.js";
import layout from "./labels.json";
import finishes from "./finishes.json";
import packs from "./solids.json";

export async function createStudio() {
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  const canvas = renderer.domElement;
  canvas.className = "study-canvas";
  canvas.setAttribute("aria-hidden", "true");
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  // The studio light, the finishes, and for each object the sheet of
  // lettering it carries and its solid parts.
  const prints = {},
    solids = {};
  let texture;
  try {
    const loader = new THREE.TextureLoader(),
      sharp = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    [texture] = await Promise.all([
      new HDRLoader().loadAsync(
        new URL("../engine/studio-light.hdr", import.meta.url).href,
      ),
      ...Object.keys(studies).map(async (name) => {
        const map = await loader.loadAsync(
          new URL(
            "./labels-" + name + ".webp?v=" + layout[name].version,
            import.meta.url,
          ).href,
        );
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = sharp;
        prints[name] = map;
      }),
      ...Object.keys(finishes).map(async (name) => {
        const map = await loader.loadAsync(
          new URL("./finish-" + name + ".webp?v=" + finishes[name], import.meta.url).href,
        );
        map.anisotropy = sharp;
        coat(name, map);
      }),
      ...Object.keys(studies).map(async (name) => {
        const pack = await import(
          new URL(
            "./solids-" + name + ".js?v=" + packs[name].version,
            import.meta.url,
          ).href
        );
        solids[name] = pack.default;
      }),
    ]);
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
  texture.mapping = THREE.EquirectangularReflectionMapping;
  const generator = new THREE.PMREMGenerator(renderer),
    environment = generator.fromEquirectangular(texture);
  generator.dispose();
  texture.dispose();
  const scene = new THREE.Scene();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.55;
  scene.environmentRotation.y = -0.6;
  scene.add(new THREE.HemisphereLight(0xfffaed, 0xb8b0a0, 0.16));
  const key = new THREE.DirectionalLight(0xfff2d9, 2.4);
  key.position.set(-4.2, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(768, 768);
  key.shadow.radius = 10;
  key.shadow.blurSamples = 9;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.015;
  Object.assign(key.shadow.camera, {
    left: -4.5,
    right: 4.5,
    top: 4.5,
    bottom: -4.5,
    near: 0.5,
    far: 20,
  });
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe6f1ed, 0.6);
  rim.position.set(4, 3, -4);
  scene.add(rim);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18),
    new THREE.ShadowMaterial({ opacity: 0.42, depthWrite: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const camera = new THREE.OrthographicCamera(-3.4, 3.4, 2.1, -2.1, 0.01, 40),
    inventory = new Map();
  let active,
    width = canvas.width,
    height = canvas.height;
  // An object is put together from its pack the first time it is asked for.
  const build = (name) => {
    if (!inventory.has(name)) {
      const study = studies[name](prints[name], unpack(solids[name]));
      study.root.add(pool(study.shadow, study.shade));
      inventory.set(name, study);
    }
    return inventory.get(name);
  };
  return {
    canvas,
    // Builds an object and has its shaders compiled while the page carries
    // on, so that the first frame of it is an ordinary frame.
    async prime(name) {
      await renderer.compileAsync(build(name).root, camera, scene);
    },
    // Without a size, the frame is drawn at the size of the last one.
    draw(name, phase, turn, w = width, h = height) {
      const study = build(name);
      if (active !== study) {
        if (active) scene.remove(active.root);
        active = study;
        scene.add(study.root);
        floor.material.color.set(study.shade);
      }
      if (width !== w || height !== h) {
        width = w;
        height = h;
        renderer.setSize(w, h, false);
      }
      // A pose says how far the frame should have opened with it; without
      // word from the pose, the frame follows the phase.
      const open = study.pose(phase) ?? phase;
      study.root.rotation.y = turn;
      const span = (study.size + (study.zoomOut || 0) * open) / 2,
        shift = study.shift || 0;
      camera.left = (-span * w) / h + shift;
      camera.right = (span * w) / h + shift;
      camera.top = span;
      camera.bottom = -span;
      camera.position.set(...study.camera);
      camera.lookAt(0, study.center + (study.follow || 0) * open, 0);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
  };
}
