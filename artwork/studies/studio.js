import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { studies } from "./objects.js";

function contactShadow(width, depth) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 128;
  const ctx = tile.getContext("2d"),
    fade = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  fade.addColorStop(0, "rgba(57,45,32,.23)");
  fade.addColorStop(0.5, "rgba(57,45,32,.15)");
  fade.addColorStop(0.82, "rgba(57,45,32,.045)");
  fade.addColorStop(1, "rgba(57,45,32,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(tile);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.012;
  return mesh;
}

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
  renderer.toneMappingExposure = 0.91;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  let texture;
  try {
    texture = await new HDRLoader().loadAsync(
      new URL("../engine/studio-light.hdr", import.meta.url).href,
    );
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
  scene.environmentIntensity = 1.09;
  scene.environmentRotation.y = -0.6;
  scene.add(new THREE.HemisphereLight(0xfffaed, 0xb8b0a0, 0.27));
  const key = new THREE.DirectionalLight(0xfff2d9, 1.25);
  key.position.set(-3.2, 9, 3);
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
  const rim = new THREE.DirectionalLight(0xe6f1ed, 0.7);
  rim.position.set(4, 3, -4);
  scene.add(rim);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18),
    new THREE.ShadowMaterial({
      color: 0x4f4537,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const camera = new THREE.OrthographicCamera(-3.4, 3.4, 2.1, -2.1, 0.01, 40),
    inventory = new Map();
  let active, width, height;
  return {
    canvas,
    draw(name, phase, turn, w, h) {
      if (!inventory.has(name)) {
        const study = studies[name]();
        study.root.add(
          contactShadow(
            name === "voice" ? 6.6 : 5.8,
            name === "voice" ? 2.9 : 4.7,
          ),
        );
        inventory.set(name, study);
      }
      const study = inventory.get(name);
      if (active !== study) {
        if (active) scene.remove(active.root);
        active = study;
        scene.add(study.root);
      }
      if (width !== w || height !== h) {
        width = w;
        height = h;
        renderer.setSize(w, h, false);
      }
      study.pose(phase);
      study.root.rotation.y = turn;
      const span = (study.size + (study.zoomOut || 0) * phase) / 2,
        shift = study.shift || 0;
      camera.left = (-span * w) / h + shift;
      camera.right = (span * w) / h + shift;
      camera.top = span;
      camera.bottom = -span;
      camera.position.set(...study.camera);
      camera.lookAt(0, study.center + (study.follow || 0) * phase, 0);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
  };
}
