import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const {
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  Shape,
  ExtrudeGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  TorusGeometry,
  CanvasTexture,
  SRGBColorSpace,
  PlaneGeometry,
  DoubleSide,
} = THREE;
const point = (x, y, z) => new Vector3(x, y, z);
const tint = (color, metalness, roughness) =>
  new MeshStandardMaterial({ color, metalness, roughness });
// A reproducible microfinish breaks up perfectly uniform CAD surfaces. The
// ceramic has fired specks, metal picks up a directional satin grain.
function finish(material, metal = false) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext("2d"),
    pixels = ctx.createImageData(192, 192);
  let seed = 711;
  function noise() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let y = 0; y < 192; y++) {
    const streak = metal ? noise() * 18 : 0;
    for (let x = 0; x < 192; x++) {
      const i = 4 * (y * 192 + x),
        n = noise(),
        g = Math.round(
          249 - streak - (metal ? n * 9 : n > 0.96 ? 26 + n * 8 : n * 8),
        );
      pixels.data.set([g, g, g, 255], i);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.6, 1.6);
  map.colorSpace = SRGBColorSpace;
  material.map = map;
  return material;
}
const palette = {
  bone: finish(tint(0xe5ddc9, 0.04, 0.38)),
  ivory: finish(tint(0xf7efd9, 0.06, 0.31)),
  paper: finish(tint(0xe9dfc6, 0.01, 0.82)),
  copper: tint(0xc0784e, 0.85, 0.28),
  edge: tint(0x8e4e31, 0.71, 0.41),
  brass: tint(0xb7995a, 0.86, 0.27),
  steel: finish(tint(0xb2b4aa, 0.84, 0.32), true),
  darkSteel: tint(0x606963, 0.76, 0.44),
  teal: tint(0x215953, 0.39, 0.31),
  rubber: tint(0x323932, 0.02, 0.7),
};

function part(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function box(parent, w, h, d, x, y, z, material, radius = 0.065) {
  return part(
    parent,
    new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2)),
    material,
    x,
    y,
    z,
  );
}
function post(parent, r, h, x, y, z, material, r2 = r) {
  return part(parent, new CylinderGeometry(r, r2, h, 24), material, x, y, z);
}
function wire(parent, coords, rad, material, steps = 28) {
  const path = new CatmullRomCurve3(
    coords.map((p) => point(...p)),
    false,
    "centripetal",
  );
  return part(parent, new TubeGeometry(path, steps, rad, 9, false), material);
}
function ring(parent, r, thickness, x, y, z, material) {
  const mesh = part(
    parent,
    new TorusGeometry(r, thickness, 8, 32),
    material,
    x,
    y,
    z,
  );
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}
function screw(parent, x, y, z, r = 0.075) {
  post(parent, r, 0.024, x, y, z, palette.steel);
  box(
    parent,
    r * 1.35,
    0.008,
    r * 0.19,
    x,
    y + 0.014,
    z,
    palette.darkSteel,
    0.003,
  ).rotation.y = 0.6;
}
function outline(parent, coords, height, at, material, bevel = 0.045) {
  const shape = new Shape();
  shape.moveTo(coords[0][0], -coords[0][1]);
  coords.slice(1).forEach(([x, z]) => shape.lineTo(x, -z));
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geometry.rotateX(-Math.PI / 2);
  return part(parent, geometry, material, 0, at, 0);
}
function plate(parent, w, d, h, y, mat, notch = true) {
  const x = w / 2,
    z = d / 2,
    b = 0.11;
  const corners = [
    [-x + b, -z],
    [x - b, -z],
    [x, -z + b],
    [x, z - b],
    [x - b, z],
    ...(notch
      ? [
          [x * 0.54, z],
          [x * 0.48, z - 0.13],
          [x * 0.34, z - 0.13],
          [x * 0.29, z],
        ]
      : []),
    [-x + b, z],
    [-x, z - b],
    [-x, -z + b],
  ];
  return outline(parent, corners, h, y, mat, 0.025);
}
// Group static geometry by finish. A wire or forty identical fasteners cost
// one draw call per rigid part, while animated pins and leaves stay independent.
function batch(group) {
  const buckets = new Map();
  for (const mesh of [...group.children]) {
    if (!mesh.isMesh || Array.isArray(mesh.material)) continue;
    mesh.updateMatrix();
    const transformed = mesh.geometry.index
      ? mesh.geometry.toNonIndexed()
      : mesh.geometry.clone();
    transformed.applyMatrix4(mesh.matrix);
    const bucket = buckets.get(mesh.material) || [];
    bucket.push(transformed);
    buckets.set(mesh.material, bucket);
    group.remove(mesh);
    mesh.geometry.dispose();
  }
  for (const [material, geometries] of buckets) {
    part(group, mergeGeometries(geometries, false), material);
    geometries.forEach((g) => g.dispose());
  }
}
function decal(parent, width, depth, x, y, z, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = Math.round((768 * depth) / width);
  const ctx = canvas.getContext("2d");
  paint(ctx, canvas.width, canvas.height);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const surface = part(parent, new PlaneGeometry(width, depth), mat, x, y, z);
  surface.rotation.x = -Math.PI / 2;
  surface.castShadow = false;
}
function voice() {
  const root = new Group(),
    shell = new Group();
  root.add(shell);
  box(shell, 5.6, 0.14, 1.83, 0, 0.105, 0, palette.rubber, 0.065);
  plate(shell, 5.68, 1.91, 0.22, 0.18, palette.steel);
  box(shell, 4.98, 0.17, 1.34, -0.02, 0.43, 0, palette.rubber);
  // Stacked end cheeks and a milled copper lip frame the recessed transducer.
  for (const side of [-1, 1]) {
    box(shell, 5.16, 0.18, 0.205, 0, 0.57, 0.76 * side, palette.bone);
    box(shell, 4.97, 0.038, 0.025, 0, 0.563, 0.871 * side, palette.edge, 0.01);
    for (const x of [-2.43, 2.42]) screw(shell, x, 0.664, 0.76 * side, 0.06);
  }
  box(shell, 0.52, 0.36, 1.43, -2.53, 0.53, 0, palette.ivory);
  box(shell, 0.42, 0.31, 1.42, 2.58, 0.515, 0, palette.bone);
  for (const x of [-2.57, 2.6]) {
    for (const z of [-0.42, 0.42]) screw(shell, x, 0.716, z, 0.06);
  }
  const pins = [];
  for (let i = 0; i < 15; i++) {
    const x = -2.1 + i * 0.293;
    box(
      shell,
      0.18,
      0.15,
      1.23,
      x,
      0.55,
      0,
      i % 3 === 0 ? palette.ivory : palette.bone,
      0.043,
    );
    box(shell, 0.046, 0.016, 1.07, x + 0.133, 0.536, 0, palette.rubber, 0.007);
    for (const z of [-0.39, 0.39])
      post(shell, 0.061, 0.032, x, 0.649, z, palette.edge);
    const pin = new Group();
    root.add(pin);
    pin.position.x = x;
    for (const z of [-0.39, 0.39])
      post(pin, 0.034, 0.73, 0, 0.49, z, palette.copper);
    wire(
      pin,
      [
        [0, 0.84, -0.39],
        [0, 0.9, -0.36],
        [0, 0.915, 0],
        [0, 0.9, 0.36],
        [0, 0.84, 0.39],
      ],
      0.038,
      palette.copper,
      20,
    );
    pins.push(pin);
    batch(pin);
  }
  // A few visible winding turns and two insulated terminals identify the input.
  const axle = post(shell, 0.196, 0.58, 2.99, 0.465, 0, palette.teal);
  axle.rotation.z = Math.PI / 2;
  const loop = [];
  for (let i = 0; i <= 215; i++) {
    const t = i / 215,
      angle = t * Math.PI * 12;
    loop.push([
      2.79 + 0.445 * t,
      0.465 + 0.231 * Math.cos(angle),
      0.231 * Math.sin(angle),
    ]);
  }
  wire(shell, loop, 0.032, palette.copper, 215);
  for (const x of [2.76, 3.27])
    post(shell, 0.275, 0.055, x, 0.465, 0, palette.darkSteel).rotation.z =
      Math.PI / 2;
  post(shell, 0.12, 0.06, 3.304, 0.465, 0, palette.brass).rotation.z =
    Math.PI / 2;
  for (const x of [-1.86, -1.69, -1.52, -1.35])
    box(shell, 0.04, 0.047, 0.014, x, 0.275, 0.981, palette.darkSteel, 0.006);
  batch(shell);
  return {
    root,
    size: 4.45,
    center: 0.53,
    camera: [5.6, 6.2, 8.8],
    pose(amount) {
      pins.forEach((pin, i) => {
        const wave = Math.max(0, Math.cos(i * 0.54 - 2.25 - amount * 4.1));
        pin.position.y =
          -0.21 + 0.57 * wave * wave + 0.055 * Math.sin(i * 1.65 + amount * 2);
      });
    },
  };
}
function memory() {
  const root = new Group(),
    base = new Group();
  root.add(base);
  box(base, 4.32, 0.15, 2.7, 0, 0.12, 0, palette.rubber, 0.08);
  plate(base, 4.55, 2.93, 0.2, 0.22, palette.steel);
  plate(base, 4.29, 2.67, 0.11, 0.445, palette.teal);
  box(base, 3.79, 0.13, 2.25, 0.13, 0.59, 0, palette.paper, 0.075);
  const underside = 0.669;
  batch(base);
  decal(base, 3.22, 1.88, 0.25, underside, 0, (ctx, w, h) => {
    ctx.fillStyle = "#283e34";
    ctx.font = "bold 31px monospace";
    ctx.fillText("SOURCE EVIDENCE", 14, 43);
    ctx.strokeStyle = "#69847a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, 68);
    ctx.lineTo(w - 12, 68);
    ctx.stroke();
    ctx.font = "bold 26px monospace";
    ctx.fillText("JAKE BURNITZ PORTFOLIO", 14, 128);
    ctx.font = "50px Georgia";
    ctx.fillText("Keep portfolio sections still", 14, 219);
    ctx.fillText("during native scrolling", 14, 283);
    ctx.font = "25px monospace";
    ctx.fillText("Commit 75fac24", 14, h - 30);
  });
  const leaves = [];
  for (let i = 0; i < 3; i++) {
    const pivot = new Group(),
      leaf = new Group();
    root.add(pivot);
    pivot.add(leaf);
    pivot.position.set(-1.77, 0.76 + i * 0.17, 0);
    leaf.position.x = 1.78;
    plate(
      leaf,
      3.72,
      2.37,
      0.093,
      0,
      [palette.paper, palette.bone, palette.ivory][i],
    );
    // Recessed inlay and pressed registration marks are visible between leaves.
    box(leaf, 0.105, 0.012, 1.95, -1.52, 0.117, 0, palette.edge, 0.006);
    for (const end of [-1, 1])
      ring(leaf, 0.099, 0.02, -1.76, 0.117, 0.76 * end, palette.brass);
    batch(leaf);
    if (i === 2)
      decal(leaf, 3.1, 1.93, 0.12, 0.123, 0, (ctx, w, h) => {
        ctx.strokeStyle = "#7e8c7d";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(10, 66);
        ctx.lineTo(w - 12, 66);
        ctx.stroke();
        ctx.fillStyle = "#315b4a";
        ctx.font = "24px monospace";
        ctx.fillText("MNEMOSYNE  /  RECALL", 12, 46);
        ctx.font = "118px Georgia";
        ctx.fillText("Scroll fix", 7, 231);
        ctx.font = "39px Georgia";
        ctx.fillText("Section-entry animation removed", 12, 308);
        ctx.font = "25px monospace";
        ctx.fillText("Portfolio commit 75fac24", 13, h - 32);
      });
    leaves.push(pivot);
  }
  const binding = new Group();
  root.add(binding);
  for (const z of [-0.77, 0.77]) {
    wire(
      binding,
      [
        [-1.75, 0.5, z],
        [-1.76, 1.16, z],
        [-1.87, 1.42, z],
        [-2.08, 1.41, z],
        [-2.18, 1.23, z],
        [-2.18, 0.48, z],
      ],
      0.052,
      palette.copper,
      32,
    );
    post(binding, 0.1, 0.05, -2.16, 0.474, z, palette.brass);
  }
  batch(binding);
  return {
    root,
    size: 4.58,
    center: 0.49,
    zoomOut: 2.32,
    follow: 1.6,
    camera: [4.0, 8.0, 8.25],
    pose(amount) {
      leaves.forEach((leaf, i) => {
        leaf.rotation.z = 0.018 + i * 0.026 + amount * [1.04, 1.25, 1.46][i];
        leaf.rotation.y = amount * [-0.085, -0.015, 0.09][i];
      });
    },
  };
}
const smooth = (value) => value * value * (3 - 2 * value);
function skills() {
  const root = new Group(),
    bed = new Group();
  root.add(bed);
  // The actual silhouette follows the conductors. Open ivory between the three
  // branches leaves each destination identifiable even at phone width.
  const contour = [
    [-0.52, 1.72],
    [0.53, 1.72],
    [0.62, 0.7],
    [1.08, 0.41],
    [2.03, -0.62],
    [2.26, -0.74],
    [2.19, -1.19],
    [1.82, -1.43],
    [1.52, -1.3],
    [0.59, -0.55],
    [0.52, -1.67],
    [0.35, -1.91],
    [-0.04, -1.91],
    [-0.1, -1.8],
    [-0.24, -1.8],
    [-0.31, -1.91],
    [-0.51, -1.8],
    [-0.61, -0.56],
    [-1.6, -1.37],
    [-1.91, -1.4],
    [-2.19, -1.11],
    [-2.23, -0.84],
    [-2.03, -0.62],
    [-1.07, 0.39],
    [-0.62, 0.7],
  ];
  outline(bed, contour, 0.13, 0.115, palette.darkSteel, 0.07);
  outline(bed, contour, 0.24, 0.29, palette.bone, 0.065);
  const sites = [
    [-1.83, -0.96],
    [0, -1.57],
    [1.83, -0.96],
  ];
  for (const [x, z] of sites) {
    const sign = Math.sign(x);
    for (const dx of [-0.1, 0.1]) {
      wire(
        bed,
        [
          [dx, 0.608, 0.27],
          [dx + sign * 0.35, 0.608, -0.16],
          [x * 0.59 + dx, 0.608, z * 0.6],
          [x + dx, 0.608, z],
        ],
        0.038,
        palette.copper,
      );
    }
    post(bed, 0.23, 0.085, x, 0.61, z, palette.teal);
    ring(bed, 0.158, 0.027, x, 0.664, z, palette.brass);
    post(bed, 0.082, 0.032, x, 0.659, z, palette.darkSteel);
  }
  const stops = [
    [-0.87, -0.34],
    [0, -0.78],
    [0.87, -0.34],
  ];
  for (const [x, z] of stops) {
    post(bed, 0.13, 0.05, x, 0.624, z, palette.edge);
    post(bed, 0.078, 0.044, x, 0.668, z, palette.brass);
  }
  for (let i = 0; i <= 22; i++) {
    const a = -1.13 + (i * 2.26) / 22;
    const mark = box(
      bed,
      0.018,
      0.017,
      i % 5 === 1 ? 0.115 : 0.064,
      Math.sin(a) * 0.71,
      0.608,
      0.34 - Math.cos(a) * 0.71,
      palette.darkSteel,
      0.004,
    );
    mark.rotation.y = -a;
  }
  for (const [x, z] of sites) {
    for (const offset of [-0.23, 0.23])
      screw(bed, x + offset, 0.59, z + 0.21, 0.045);
    ring(bed, 0.205, 0.01, x, 0.659, z, palette.edge);
  }
  post(bed, 0.21, 0.08, 0, 0.62, 1.36, palette.teal);
  ring(bed, 0.146, 0.02, 0, 0.674, 1.36, palette.brass);
  post(bed, 0.072, 0.026, 0, 0.674, 1.36, palette.steel);
  wire(
    bed,
    [
      [0, 0.61, 1.36],
      [0, 0.61, 0.91],
      [0, 0.61, 0.5],
    ],
    0.047,
    palette.copper,
  );
  for (const x of [-0.3, 0.3]) screw(bed, x, 0.58, 1.48, 0.059);
  // A physically constrained wiper swings around a fixed pivot. Raised detents
  // land precisely on the outer lines or the center line.
  const lift = new Group();
  root.add(lift);
  lift.position.set(0, 0.642, 0.34);
  post(lift, 0.285, 0.085, 0, 0, 0, palette.steel);
  post(lift, 0.185, 0.08, 0, 0.074, 0, palette.brass);
  box(lift, 0.215, 0.085, 1.3, 0, 0.083, -0.54, palette.brass, 0.04);
  box(lift, 0.143, 0.038, 0.65, 0, 0.143, -0.43, palette.ivory, 0.018);
  for (const z of [-0.62, -0.54, -0.46, -0.38, -0.3])
    box(lift, 0.109, 0.01, 0.016, 0, 0.165, z, palette.edge, 0.002);
  post(lift, 0.113, 0.132, 0, 0.105, -1.15, palette.copper);
  post(lift, 0.078, 0.018, 0, 0.177, -1.15, palette.ivory);
  screw(lift, 0, 0.139, 0, 0.115);
  batch(bed);
  batch(lift);
  return {
    root,
    size: 4.48,
    center: 0.52,
    shift: 0.53,
    camera: [4.9, 8.6, 6.9],
    pose(amount) {
      lift.rotation.y = 0.86 - smooth(amount) * 1.73;
    },
  };
}
export const studies = { voice, memory, skills };
