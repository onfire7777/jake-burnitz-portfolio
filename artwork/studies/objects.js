import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import layout from "./labels.json";
import { shelf, chosen } from "./shelf.js";
import { spread } from "./solids.js";

// Three desk objects, one per project, each built around a piece of paper
// that says what the project just did: a typewriter you talk to, a card index
// that hands back one card, a library shelf that gives up one manual. Every
// word on them is real and is set in labels.html.

const {
  Group,
  Mesh,
  InstancedMesh,
  MeshStandardMaterial,
  Matrix4,
  Quaternion,
  Vector3,
  Shape,
  ExtrudeGeometry,
  BufferGeometry,
  BufferAttribute,
  BoxGeometry,
  CylinderGeometry,
  SphereGeometry,
  PlaneGeometry,
  CanvasTexture,
  SRGBColorSpace,
  DoubleSide,
} = THREE;
const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => value * value * (3 - 2 * value);
const tint = (color, metalness, roughness) =>
  new MeshStandardMaterial({ color, metalness, roughness });
// A reproducible microfinish breaks up perfectly uniform CAD surfaces. The
// enamel has fired specks, metal picks up a directional satin grain.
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
  // The typewriter's enamel: the pale green of a 1950s portable. Its wrinkle
  // is laid on by coat().
  mint: tint(0xb2cbb5, 0.06, 0.31),
  // The stock the labels are printed on, so a card's edge matches its face.
  paper: tint(0xefe7d3, 0, 0.86),
  buff: tint(0xcbb588, 0, 0.84),
  copper: tint(0xc0784e, 0.85, 0.28),
  brass: tint(0xb7995a, 0.86, 0.27),
  // Turned and pressed steel is plain satin. The grain is kept for the one
  // flat strip that is laid out along it, the scale bar: on a round part it
  // would change direction from one side to the next.
  steel: tint(0xb2b4aa, 0.84, 0.32),
  brushed: finish(tint(0xb2b4aa, 0.84, 0.32), true),
  darkSteel: tint(0x606963, 0.76, 0.44),
  teal: tint(0x1f5a53, 0.1, 0.5),
  rubber: tint(0x2b302c, 0.02, 0.7),
  // Polished plating on the raised letters of a badge, and the black
  // moulding of a knob.
  chrome: tint(0xd9dcd6, 1, 0.12),
  bakelite: tint(0x1d1f1e, 0, 0.24),
  cloth: [0xd8ceb7, 0x86927f, 0x3e4440, 0xc4b08a].map((color) =>
    tint(color, 0, 0.9),
  ),
  oxblood: tint(0x7a1d2c, 0, 0.82),
};
palette.cloth.forEach((cloth, i) => (palette["cloth" + i] = cloth));

// Two finishes are tiles made in MaterialCraft and laid on as normal maps:
// the typewriter's enamel is a wrinkle finish, and the painted steel of the
// tray and the trough is hammertone. For each: the material that takes it,
// the size of one tile in the scene, and how deep it is pressed.
const coats = { wrinkle: ["mint", 0.4, 0.35], hammertone: ["teal", 0.6, 0.35] };
export function coat(name, map) {
  const [material, tile, depth] = coats[name];
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.setScalar(1 / (spread * tile));
  palette[material].normalMap = map;
  palette[material].normalScale.setScalar(depth);
}

// A pool of shade for the sheet under a footprint, in a deep tone of that
// sheet: a wide soft one, and a tight dark one where the object stands.
export function pool([width, depth, z = 0], shade) {
  const reach = Math.min(0.7, 0.25 + 0.5 * Math.min(width, depth)),
    scale = 48,
    tile = document.createElement("canvas");
  tile.width = Math.round((width + 2 * reach) * scale);
  tile.height = Math.round((depth + 2 * reach) * scale);
  const ctx = tile.getContext("2d"),
    ink = [shade >> 16, (shade >> 8) & 255, shade & 255].join(","),
    away = 2 * tile.width;
  // Only the blurred shadow of the rectangle lands on the tile.
  ctx.shadowOffsetX = away;
  for (const [blur, strength] of [
    [0.9 * reach, 0.5],
    [0.2, 0.6],
  ]) {
    ctx.shadowColor = `rgba(${ink},${strength})`;
    ctx.shadowBlur = blur * scale;
    ctx.fillRect(reach * scale - away, reach * scale, width * scale, depth * scale);
  }
  const map = new CanvasTexture(tile);
  map.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(
    new PlaneGeometry(width + 2 * reach, depth + 2 * reach),
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.012, z);
  return mesh;
}

function part(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
// An edge is rounded only where the rounding is large enough to be seen.
function box(parent, w, h, d, x, y, z, material, radius = 0.065) {
  const round = Math.min(radius, w / 2, h / 2, d / 2);
  return part(
    parent,
    round < 0.012
      ? new BoxGeometry(w, h, d)
      : new RoundedBoxGeometry(w, h, d, round > 0.05 ? 3 : 2, round),
    material,
    x,
    y,
    z,
  );
}
function post(parent, r, h, x, y, z, material, r2 = r, sides = 24) {
  return part(parent, new CylinderGeometry(r, r2, h, sides), material, x, y, z);
}
// A cylinder lying along x: a roller, a rod, a shaft.
function rod(parent, r, length, x, y, z, material, sides = 24) {
  const mesh = post(parent, r, length, x, y, z, material, r, sides);
  mesh.rotation.z = Math.PI / 2;
  return mesh;
}
// Group static geometry by finish. A shelf of books or a grille of eighty
// holes costs one draw call per finish, while the parts that move stay
// independent.
function batch(group) {
  const buckets = new Map();
  for (const mesh of [...group.children]) {
    if (!mesh.isMesh || mesh.isInstancedMesh || Array.isArray(mesh.material))
      continue;
    mesh.updateMatrix();
    const transformed = mesh.geometry.index
      ? mesh.geometry.toNonIndexed()
      : mesh.geometry.clone();
    transformed.applyMatrix4(mesh.matrix);
    const key = mesh.material.uuid + (mesh.castShadow ? "s" : "");
    const bucket = buckets.get(key) || { mesh, geometries: [] };
    bucket.geometries.push(transformed);
    buckets.set(key, bucket);
    group.remove(mesh);
    mesh.geometry.dispose();
  }
  for (const { mesh, geometries } of buckets.values()) {
    part(group, mergeGeometries(geometries, false), mesh.material).castShadow =
      mesh.castShadow;
    geometries.forEach((g) => g.dispose());
  }
}
// The baked sheet of lettering for one object, as a material, with the map of
// where each label sits on it.
function printed(map, at) {
  return {
    at,
    material: new MeshStandardMaterial({ map, metalness: 0, roughness: 0.86 }),
  };
}
// The part of the sheet a label occupies, in texture coordinates.
function region(print, name) {
  const [w, h] = print.at.size,
    [x, y, lw, lh] = print.at[name];
  return {
    left: (x + 0.5) / w,
    right: (x + lw - 0.5) / w,
    top: 1 - (y + 0.5) / h,
    bottom: 1 - (y + lh - 0.5) / h,
    shape: lh / lw,
  };
}
// A label faces +z. Its width is given in the scene; its height follows the
// artwork, so the type is never stretched.
function label(parent, print, name, wide, x, y, z) {
  const area = region(print, name),
    geometry = new PlaneGeometry(wide, wide * area.shape),
    uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      area.left + uv.getX(i) * (area.right - area.left),
      area.bottom + uv.getY(i) * (area.top - area.bottom),
    );
  const mesh = part(parent, geometry, print.material, x, y, z);
  mesh.castShadow = false;
  return mesh;
}
// Move a frame's parts into its parent so they can be batched with it.
function settle(frame) {
  const parent = frame.parent;
  frame.updateMatrix();
  for (const mesh of [...frame.children]) {
    mesh.updateMatrix();
    mesh.matrix.premultiply(frame.matrix);
    mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    parent.add(mesh);
  }
  parent.remove(frame);
}
// The solid parts are modelled in SolidCraft, each in its place on the object
// and named for the group it moves with and the finish it takes (see
// pack-solids.mjs). `mount` hands one group to the node that carries it:
// `origin` is the node whose frame the parts were modelled in, and the node
// may stand anywhere in it.
const moved = new Matrix4();
function mount(solids, group, node, origin = node) {
  node.updateWorldMatrix(true, false);
  origin.updateWorldMatrix(true, false);
  moved.copy(node.matrixWorld).invert().multiply(origin.matrixWorld);
  for (const solid of solids)
    if (solid.group === group)
      part(node, solid.geometry.applyMatrix4(moved), palette[solid.finish]);
}

// BurnOS. A typewriter with a microphone where the keys would be: you talk,
// it types. The sheet in it is the brief from the sentence beside it.
function voice(map, solids) {
  const print = printed(map, layout.voice),
    root = new Group(),
    body = new Group();
  root.add(body);
  // What does not move is solid: the pressed, enamelled shell on its base pan
  // and feet, a low deck in front and the carriage housing behind, with the
  // well the platen lies in; the paper table and its wire; the microphone in
  // its yoke; the name and the rating plate on the front.
  mount(solids, "body", body);
  mount(solids, "stand", body);
  const deck = 0.53,
    front = 1.29,
    axis = { y: 1.09, z: -0.72, r: 0.26 };

  // The platen and its two knobs turn as the paper feeds.
  const roller = new Group();
  roller.position.set(0, axis.y, axis.z);
  root.add(roller);
  mount(solids, "roller", roller, root);
  batch(roller);

  // The sheet is one strip: it rides over the platen, turns behind it and
  // stands up against the paper table, which leans back by `lean`.
  const lean = 0.24,
    sheet = region(print, "sheet"),
    // The artwork is 2.6 wide; below it the paper is blank.
    wide = 2.6,
    long = wide * sheet.shape,
    along = (s) =>
      sheet.top + clamp(s / long) * (sheet.bottom - sheet.top),
    across = (x) =>
      sheet.left + (x / wide + 0.5) * (sheet.right - sheet.left),
    paper = print.material.clone();
  paper.side = DoubleSide;
  const page = new Group();
  page.position.set(0, 0.985, -0.995);
  page.rotation.x = -lean;
  root.add(page);
  const rows = 10,
    rise = part(page, new PlaneGeometry(wide, 1, 1, rows), paper);
  // On the platen the sheet runs from the back (`from`) round to where it
  // goes under (`to`). The type strikes at `strike`, in plain view above the
  // line guide. A short length is out of sight between the platen and the
  // foot of the standing part.
  const arc = { from: 2.2, strike: 0.8, to: -0.25, r: axis.r + 0.006 },
    hidden = 0.12,
    standing = (struck) => struck - hidden - arc.r * (arc.from - arc.strike);
  // A strip of the sheet that can be laid anywhere on the platen.
  function strip(steps) {
    const geometry = new BufferGeometry(),
      faces = [];
    for (let i = 0; i < steps; i++)
      faces.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
    for (const [name, size] of [
      ["position", 3],
      ["normal", 3],
      ["uv", 2],
    ])
      geometry.setAttribute(
        name,
        new BufferAttribute(new Float32Array((steps + 1) * 2 * size), size),
      );
    geometry.setIndex(faces);
    const mesh = part(root, geometry, paper, 0, axis.y, axis.z);
    mesh.castShadow = false;
    // It never leaves the platen, so one fixed bound serves every pose.
    geometry.boundingSphere = new THREE.Sphere(new Vector3(), 1.4);
    return geometry;
  }
  // Lay a strip: the part of the sheet between two distances from its top
  // edge and between two x, with `struck` the distance now under the type.
  // What is not written yet shows blank paper.
  function lay(geometry, struck, from, to, x0, x1, written) {
    const spot = geometry.attributes.position,
      normal = geometry.attributes.normal,
      uv = geometry.attributes.uv,
      steps = spot.count / 2 - 1,
      // Only what is on the platen is drawn, and the steps are spent there.
      first = Math.max(from, struck - (arc.from - arc.strike) * arc.r),
      last = Math.max(first, Math.min(to, struck + (arc.strike - arc.to) * arc.r));
    for (let i = 0; i <= steps; i++) {
      const s = first + ((last - first) * i) / steps,
        a = arc.strike + (struck - s) / arc.r,
        y = Math.sin(a),
        z = Math.cos(a),
        v = written ? along(s) : sheet.bottom;
      spot.setXYZ(2 * i, x0, arc.r * y, arc.r * z);
      spot.setXYZ(2 * i + 1, x1, arc.r * y, arc.r * z);
      normal.setXYZ(2 * i, 0, y, z);
      normal.setXYZ(2 * i + 1, 0, y, z);
      uv.setXY(2 * i, across(x0), v);
      uv.setXY(2 * i + 1, across(x1), v);
    }
    spot.needsUpdate = normal.needsUpdate = uv.needsUpdate = true;
  }
  const lap = {
    above: strip(12),
    typed: strip(6),
    ahead: strip(6),
    below: strip(6),
  };
  // Where the lines and letters fall on the sheet, measured when the artwork
  // was baked.
  const typing = layout.voice.typing,
    pixel = long / layout.voice.sheet[3],
    pitch = typing.pitch * pixel,
    top = (line) => (typing.top + typing.pitch * line) * pixel,
    base = (line) => top(line) + typing.rise * pixel,
    column = (letters) =>
      -wide / 2 + (typing.left + typing.advance * letters) * pixel,
    // The heading is on the page already. The three limits are typed while
    // the sentence is spoken, each over its own stretch of the movement, with
    // a line feed between; then the sheet is wound up to be read.
    script = [
      [3, 0.08, 0.28],
      [4, 0.33, 0.53],
      [5, 0.58, 0.72],
    ],
    wound = { from: 0.72, struck: 2.75 - standing(0) },
    start = standing(base(script[0][0]));

  // The line guide across the platen carries the paper scale; the bail behind
  // the top holds the sheet down with two rollers.
  const guide = new Group();
  guide.position.set(0, axis.y + 0.31 * Math.sin(0.38), axis.z + 0.31 * Math.cos(0.38));
  guide.rotation.x = -0.38;
  body.add(guide);
  box(guide, 4.12, 0.13, 0.03, 0, 0, -0.017, palette.brushed, 0.012);
  label(guide, print, "scale", 3.3, 0, 0, 0.001);
  settle(guide);
  const bail = { y: axis.y + 0.31 * Math.sin(1.78), z: axis.z + 0.31 * Math.cos(1.78) };
  rod(body, 0.02, 4.12, 0, bail.y, bail.z, palette.steel, 12);
  for (const x of [-0.8, 0.8])
    rod(body, 0.062, 0.15, x, bail.y, bail.z, palette.rubber);
  // The type guide rides the scale and travels with the line being typed.
  const carrier = new Group();
  root.add(carrier);
  mount(solids, "carrier", carrier);
  batch(carrier);

  // Where the keys would be: a speaker to answer through, a meter that shows
  // it is listening, and the microphone.
  const speaker = { x: -1.42, z: 0.51 };
  for (let q = -6; q <= 6; q++)
    for (let r = -6; r <= 6; r++) {
      const x = (q + r / 2) * 0.1,
        z = r * 0.0866;
      if (Math.hypot(x, z) < 0.475)
        post(body, 0.029, 0.012, speaker.x + x, deck + 0.001, speaker.z + z, palette.rubber, 0.029, 10);
    }
  // The meter stands in a case on the deck. Its dial lies at the bottom of
  // the bezel's window, the needle turns over it about a point below the
  // window, as on the artwork, and a pane of glass closes it. The group sits
  // in the middle of the case's slanted face, x across it and y up it.
  const meter = new Group();
  meter.position.set(0.03, 0.736, 0.504);
  meter.rotation.x = Math.atan2(0.4, 0.74) - Math.PI / 2;
  root.add(meter);
  mount(solids, "meter", meter, root);
  const dial = label(meter, print, "dial", 0.86, 0, 0, 0.005),
    dialTall = dial.geometry.parameters.height,
    hand = new Group();
  hand.position.set(0, -dialTall / 2 - (dialTall * 78) / 240, 0.014);
  meter.add(hand);
  box(hand, 0.011, 0.345, 0.005, 0, 0.345, 0, palette.rubber, 0.002);
  part(
    meter,
    new PlaneGeometry(0.86, dialTall),
    new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.04,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
    0,
    0,
    0.03,
  ).castShadow = false;
  batch(meter);

  // A pilot lamp in the blue of the orb BurnOS shows on the desktop.
  const lamp = new MeshStandardMaterial({
    color: 0x1c2f8f,
    emissive: 0x4a6bff,
    roughness: 0.25,
  });
  part(root, new SphereGeometry(0.052, 20, 12), lamp, 0.86, deck + 0.03, 1.02)
    .scale.y = 0.62;
  // What a rating plate says, printed on the plate riveted to the front.
  label(body, print, "plate", 0.7, 1.5, 0.345, front + 0.014);
  batch(body);

  const rowSpots = rise.geometry.attributes.position,
    rowUv = rise.geometry.attributes.uv;
  return {
    root,
    size: 4.3,
    center: 0.95,
    zoomOut: 1.3,
    follow: 0.74,
    shadow: [4.68, 2.66, 0.01],
    shade: 0x070f40,
    camera: [5.4, 6.1, 8.9],
    pose(amount) {
      // Which line the type is on, how many letters of it are down, how far
      // the sheet has been fed, and whether it is listening.
      let line = script[0][0],
        letters = 0,
        struck = base(line),
        heard = 0,
        // How far back to the margin the type guide has returned after a line.
        back = 1,
        ended = 0;
      script.forEach(([index, from, to], i) => {
        if (amount < from) return;
        const next = script[i + 1];
        ended = typing.lines[index];
        if (amount < to) {
          line = index;
          letters = Math.floor((ended * (amount - from)) / (to - from) + 1e-6);
          struck = base(index);
          heard = Math.min(1, (amount - from) / 0.025, (to - amount) / 0.025);
        } else if (next) {
          line = next[0];
          letters = 0;
          back = smooth(clamp((amount - to) / (next[1] - to)));
          struck = base(index) + (base(line) - base(index)) * back;
        } else {
          const wind = clamp((amount - wound.from) / (1 - wound.from));
          line = index + 1;
          letters = 0;
          back = smooth(clamp(4 * wind));
          struck =
            base(index) + (wound.struck - base(index)) * (1 - (1 - wind) ** 2);
        }
      });
      carrier.position.x = letters
        ? column(letters)
        : column(ended) + (column(0) - column(ended)) * back;
      const feed = standing(struck);
      roller.rotation.x = -struck / axis.r;
      // The standing part of the sheet, with the slight backward bow a page
      // takes above its support.
      for (let row = 0; row <= rows; row++) {
        const s = (feed * row) / rows,
          high = feed - s,
          bow = -0.045 * Math.max(0, high - 0.95) ** 2;
        for (const i of [2 * row, 2 * row + 1]) {
          rowSpots.setY(i, high);
          rowSpots.setZ(i, bow);
          rowUv.setXY(i, i % 2 ? sheet.right : sheet.left, along(s));
        }
      }
      rowSpots.needsUpdate = rowUv.needsUpdate = true;
      rise.geometry.computeVertexNormals();
      rise.geometry.computeBoundingSphere();
      // On the platen: the lines already typed, the line being typed as far
      // as it has got, and blank paper after that.
      const edge = top(line),
        reach = column(letters);
      lay(lap.above, struck, -1, edge, -wide / 2, wide / 2, true);
      lay(lap.typed, struck, edge, edge + pitch, -wide / 2, reach, true);
      lay(lap.ahead, struck, edge, edge + pitch, reach, wide / 2, false);
      lay(lap.below, struck, edge + pitch, edge + 9, -wide / 2, wide / 2, false);
      // The meter moves while it is being spoken to and rests between lines.
      const level =
        heard *
        (0.55 + 0.25 * Math.sin(amount * 190 + 0.6) + 0.12 * Math.sin(amount * 71));
      hand.rotation.z = (38 - 76 * clamp(level)) * (Math.PI / 180);
      lamp.emissiveIntensity = 0.25 + 1.45 * heard;
      // The frame follows the sheet as it rises.
      return (feed - start) / (2.75 - start);
    },
  };
}

// Mnemosyne. A card index: everything it was told is filed as evidence, and
// a question brings one card up with its source on it.
function memory(map, solids) {
  const print = printed(map, layout.memory),
    root = new Group(),
    tray = new Group();
  root.add(tray);
  // The tray is a solid: a pressed steel shell with a rolled rim, and on its
  // front what every card drawer carries, a label in a brass holder and a
  // pull. Inside, the follower the cards lean on and the rail it slides on.
  mount(solids, "tray", tray);
  const floor = 0.13,
    front = 1.45;
  // The label lies on the front, behind the lips of its holder.
  label(tray, print, "drawer", 1.26, 0, 0.6, front + 0.004);
  batch(tray);
  // The cards lean back with the follower, from just behind the front wall.
  const rest = -0.17,
    pitch = 0.046,
    first = 0.98,
    slots = 42;

  // Forty-two slots: four guides, the card the answer is on, and the rest.
  const guides = [
      [0, "evidence", -0.72],
      [13, "beliefs", -0.24],
      [24, "procedures", 0.24],
      [33, "lessons", 0.72],
    ],
    answer = 7,
    plain = [],
    leaves = [];
  for (let slot = 0; slot < slots; slot++) {
    const guide = guides.find(([at]) => at === slot),
      leaf = { slot, z: first - slot * pitch };
    if (guide) {
      const [, name, tab] = guide,
        outline = new Shape(),
        half = 0.29;
      outline.moveTo(-1.07, 0);
      outline.lineTo(1.07, 0);
      outline.lineTo(1.07, 1.3);
      outline.lineTo(tab + half + 0.04, 1.3);
      outline.lineTo(tab + half, 1.5);
      outline.lineTo(tab - half, 1.5);
      outline.lineTo(tab - half - 0.04, 1.3);
      outline.lineTo(-1.07, 1.3);
      outline.closePath();
      leaf.group = new Group();
      part(
        leaf.group,
        new ExtrudeGeometry(outline, { depth: 0.022, bevelEnabled: false }),
        palette.buff,
      );
      label(leaf.group, print, "tab-" + name, 0.5, tab, 1.4, 0.0235);
    } else if (slot === answer) {
      leaf.group = new Group();
      part(
        leaf.group,
        new BoxGeometry(2.1, 1.3, 0.014),
        palette.paper,
        0,
        0.65,
        0,
      );
      label(leaf.group, print, "card", 2.1, 0, 0.65, 0.0078);
    } else {
      leaf.index = plain.length;
      plain.push(leaf);
    }
    if (leaf.group) {
      leaf.group.position.set(0, floor, leaf.z);
      root.add(leaf.group);
    }
    leaves.push(leaf);
  }
  const blank = new BoxGeometry(2.1, 1.3, 0.012);
  blank.translate(0, 0.65, 0);
  const cards = new InstancedMesh(blank, palette.paper, plain.length);
  cards.castShadow = cards.receiveShadow = true;
  // Paper from different years is not all one white.
  let seed = 29;
  const shade = new THREE.Color();
  plain.forEach((leaf) => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    const age = seed / 4294967296;
    cards.setColorAt(leaf.index, shade.setRGB(1 - 0.05 * age, 1 - 0.07 * age, 1 - 0.13 * age));
  });
  root.add(cards);
  const place = new Matrix4(),
    spot = new Vector3(),
    turn = new Quaternion(),
    unit = new Vector3(1, 1, 1),
    axisX = new Vector3(1, 0, 0);
  return {
    root,
    size: 3.45,
    center: 0.62,
    zoomOut: 0.12,
    follow: 0.05,
    shadow: [2.5, 2.9],
    shade: 0x1c040a,
    camera: [4.5, 5.5, 8.5],
    pose(amount) {
      // The cards in front of the answer fall forward one after another, the
      // way fingers walk through a drawer; then the answer comes up.
      const walk = clamp(amount / 0.55),
        lift = smooth(clamp((amount - 0.4) / 0.5));
      for (const leaf of leaves) {
        let pitchBack = rest,
          up = 0;
        if (leaf.slot < answer)
          pitchBack += 0.46 * smooth(clamp((walk * (answer + 3) - leaf.slot) / 3));
        else if (leaf.slot === answer) {
          pitchBack += 0.07 * lift;
          up = 1.0 * lift;
        }
        if (leaf.group) {
          leaf.group.rotation.x = pitchBack;
          leaf.group.position.y = floor + up;
        } else {
          place.compose(
            spot.set(0, floor, leaf.z),
            turn.setFromAxisAngle(axisX, pitchBack),
            unit,
          );
          cards.setMatrixAt(leaf.index, place);
        }
      }
      cards.instanceMatrix.needsUpdate = true;
      cards.computeBoundingSphere();
    },
  };
}

// The Universal AI Skills Library. One shelf of it, with the real names on
// the spines, and the router on a rail above: it runs to the one manual the
// task needs, and that one comes out.
function skills(map, solids) {
  const print = printed(map, layout.skills),
    root = new Group(),
    unit = new Group(),
    frame = new Group(),
    stack = new Group(),
    pulled = new Group(),
    carriage = new Group();
  unit.position.z = 0.2;
  root.add(unit);
  unit.add(frame, stack, pulled, carriage);
  const floor = 0.06,
    top = 1.68,
    end = 1.91,
    deep = 0.96,
    rail = top + 0.13;
  // A book trough folded from enamelled sheet steel, its ends swept like
  // bookends; two rods across the top on cast brackets; and the range this
  // shelf holds in a label holder on the right end.
  mount(solids, "frame", frame, unit);
  label(frame, print, "range", 0.64, end + 0.004, 1.32, -0.475).rotation.y =
    Math.PI / 2;
  batch(frame);

  // Fifteen cloth-bound manuals: boards, a spine with its hinge grooves and a
  // block of pages. Their thickness and height come from the skills they
  // stand for (see shelf.js), and so does where each label sits.
  mount(solids, "stack", stack, unit);
  mount(solids, "pulled", pulled);
  const gap = 0.014,
    widths = shelf.map(([, lines]) => 0.15 + 0.0003 * lines),
    fit = (3.6 - gap * (shelf.length - 1)) / widths.reduce((a, b) => a + b),
    target = {},
    // A spine label starts just above the foot of the manual.
    spine = { wide: 0.143, foot: 0.07 };
  spine.tall = spine.wide * region(print, "spine-" + chosen).shape;
  let x = -1.8;
  shelf.forEach(([name, , files], i) => {
    const thick = widths[i] * fit,
      tall = 1.34 + (0.2 * Math.min(files, 12)) / 12,
      at = x + thick / 2,
      mark = spine.foot + spine.tall / 2;
    x += thick + gap;
    if (name !== chosen)
      return label(stack, print, "spine-" + name, spine.wide, at, floor + mark, 0.002);
    // The one that comes out is modelled about its own middle.
    Object.assign(target, { x: at, thick, tall });
    label(pulled, print, "spine-" + name, spine.wide, 0, mark - tall / 2, deep / 2 + 0.002);
    label(pulled, print, "cover", 0.83, thick / 2 + 0.002, 0, 0).rotation.y =
      Math.PI / 2;
    batch(pulled);
    target.shade = pool([thick, deep], 0x5a3a04);
    target.shade.position.set(0, 0.004 - tall / 2, 0);
    pulled.add(target.shade);
  });
  batch(stack);

  // The router rides the rods: an enamelled block on four brass bushings,
  // with its name in a holder, a thumb screw on top, and the pointer that
  // comes to rest over one spine.
  carriage.position.set(0, rail, -0.02);
  mount(solids, "carriage", carriage, unit);
  label(carriage, print, "router", 0.6, 0, 0, 0.184);
  batch(carriage);
  return {
    root,
    size: 3.5,
    center: 0.95,
    follow: -0.12,
    shift: 0.135,
    shadow: [3.82, 1.15, -0.275],
    shade: 0x5a3a04,
    camera: [5.0, 6.2, 8.8],
    pose(amount) {
      // The carriage runs to the manual, the manual slides out and steps
      // down onto the desk, then turns its cover to the reader.
      const run = smooth(clamp(amount / 0.46)),
        slide = smooth(clamp((amount - 0.4) / 0.36)),
        down = smooth(clamp((slide - 0.6) / 0.4)),
        show = smooth(clamp((amount - 0.68) / 0.32));
      carriage.position.x = -1.5 + (target.x + 1.5) * run;
      pulled.position.set(
        target.x + 0.16 * show,
        floor * (1 - down) + target.tall / 2,
        -deep / 2 + 1.3 * slide,
      );
      target.shade.material.opacity = down;
      pulled.rotation.y = -0.95 * show;
    },
  };
}
export const studies = { voice, memory, skills };
