// Pack the solids modelled in SolidCraft for the page. Each object is one
// design, exported as artwork/studies/solids/<object>.glb, in which every body
// is named <group>.<part>.<finish>: what it moves with, what it is, and what
// it is made of. Here each body is welded, given normals that keep its edges
// crisp and its fillets smooth, and written as small integers. The result is
// one module per object, site/assets/developer/solids-<object>.js, and
// artwork/studies/solids.json, which says what each holds. With --list it also
// prints every body's box in the modeller's millimetres (X right, Y away from
// the reader, Z up), to check a design against its drawing.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// A test can point it at another pair of folders.
const list = process.argv.includes("--list"),
  [source = "artwork/studies/solids", destination = "site/assets/developer"] =
    process.argv.slice(2).filter((word) => !word.startsWith("--")),
  // SolidCraft writes metres with Y up; a unit in the scene is 100 mm.
  scale = 10,
  // Faces that meet at less than this are one surface; sharper is an edge.
  crease = Math.cos((38 * Math.PI) / 180),
  weld = 1e5;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  unit = (a) => {
    const length = Math.hypot(...a) || 1;
    return [a[0] / length, a[1] / length, a[2] / length];
  };

// Column-major 4x4 matrices, as glTF writes them.
function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) out[4 * c + r] += a[4 * k + r] * b[4 * c + k];
  return out;
}
function local({ matrix, translation: t = [0, 0, 0], rotation: q = [0, 0, 0, 1], scale: s = [1, 1, 1] }) {
  if (matrix) return matrix;
  const [x, y, z, w] = q;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

// The bodies in a GLB: every named node that carries a mesh, as corners in
// the scene's frame, three to a triangle, with the normals the modeller gave
// them if it gave any.
function bodies(file, name) {
  if (file.readUInt32LE(0) !== 0x46546c67) throw new Error(name + " is not a GLB");
  const size = file.readUInt32LE(12),
    gltf = JSON.parse(file.subarray(20, 20 + size).toString("utf8")),
    bin = file.subarray(20 + size + 8);
  function read(index) {
    const accessor = gltf.accessors[index],
      view = gltf.bufferViews[accessor.bufferView],
      width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type],
      [bytes, get] = {
        5126: [4, "readFloatLE"],
        5125: [4, "readUInt32LE"],
        5123: [2, "readUInt16LE"],
        5121: [1, "readUInt8"],
      }[accessor.componentType],
      stride = view.byteStride || bytes * width,
      start = (view.byteOffset || 0) + (accessor.byteOffset || 0),
      out = [];
    for (let i = 0; i < accessor.count; i++)
      for (let k = 0; k < width; k++) out.push(bin[get](start + i * stride + k * bytes));
    return out;
  }
  const found = [];
  function walk(index, parent) {
    const node = gltf.nodes[index],
      m = multiply(parent, local(node));
    if (node.mesh !== undefined && node.name) {
      // Normals go by the inverse transpose: the cofactors over the
      // determinant. A mirrored node would turn its triangles inside out, so
      // they are turned back.
      const a = [m[0], m[1], m[2]],
        b = [m[4], m[5], m[6]],
        c = [m[8], m[9], m[10]],
        det = dot(a, cross(b, c)),
        cofactors = [cross(b, c), cross(c, a), cross(a, b)],
        corners = [],
        normals = [];
      let given = true;
      for (const primitive of gltf.meshes[node.mesh].primitives) {
        if ((primitive.mode ?? 4) !== 4) continue;
        const place = read(primitive.attributes.POSITION),
          facing =
            primitive.attributes.NORMAL === undefined
              ? null
              : read(primitive.attributes.NORMAL),
          order =
            primitive.indices === undefined
              ? Array.from({ length: place.length / 3 }, (_, i) => i)
              : read(primitive.indices);
        if (!facing) given = false;
        for (let t = 0; t < order.length; t += 3)
          for (const i of det < 0
            ? [order[t], order[t + 2], order[t + 1]]
            : [order[t], order[t + 1], order[t + 2]]) {
            const [x, y, z] = place.slice(3 * i, 3 * i + 3);
            corners.push(
              (m[0] * x + m[4] * y + m[8] * z + m[12]) * scale,
              (m[1] * x + m[5] * y + m[9] * z + m[13]) * scale,
              (m[2] * x + m[6] * y + m[10] * z + m[14]) * scale,
            );
            if (facing)
              normals.push(
                ...unit(
                  [0, 1, 2].map(
                    (k) =>
                      (facing[3 * i] * cofactors[0][k] +
                        facing[3 * i + 1] * cofactors[1][k] +
                        facing[3 * i + 2] * cofactors[2][k]) /
                      det,
                  ),
                ),
              );
          }
      }
      if (corners.length)
        found.push({ name: node.name, corners, normals: given ? normals : null });
    }
    for (const child of node.children || []) walk(child, m);
  }
  for (const root of gltf.scenes[gltf.scene ?? 0].nodes)
    walk(root, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return found;
}

function body({ corners, normals: given }) {
  // Weld: corners that share a place share a point.
  const points = [],
    seen = new Map(),
    faces = [],
    carried = [];
  for (let t = 0; t < corners.length; t += 9) {
    const face = [];
    for (let c = 0; c < 9; c += 3) {
      const p = [corners[t + c], corners[t + c + 1], corners[t + c + 2]],
        key = p.map((v) => Math.round(v * weld)).join(",");
      if (!seen.has(key)) seen.set(key, points.push(p) - 1);
      face.push(seen.get(key));
    }
    const [a, b, c] = face.map((i) => points[i]),
      n = cross(sub(b, a), sub(c, a));
    if (new Set(face).size < 3 || Math.hypot(...n) < 1e-14) continue;
    faces.push(face);
    // Each corner's own normal where the modeller gave one, else the face's.
    carried.push(given ? [0, 3, 6].map((c) => given.slice(t + c, t + c + 3)) : unit(n));
  }
  // Without normals from the modeller, a corner takes the faces around it
  // that lie within the crease angle, each weighed by its angle there, so the
  // thin triangles a fillet is cut into do not pull the shading.
  const around = points.map(() => []);
  if (!given)
    faces.forEach((face, f) =>
      face.forEach((point, c) => {
        const here = points[point],
          to = unit(sub(points[face[(c + 1) % 3]], here)),
          from = unit(sub(points[face[(c + 2) % 3]], here));
        around[point].push([f, Math.acos(Math.max(-1, Math.min(1, dot(to, from))))]);
      }),
    );
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  for (const face of faces)
    for (const point of face)
      for (let i = 0; i < 3; i++) {
        low[i] = Math.min(low[i], points[point][i]);
        high[i] = Math.max(high[i], points[point][i]);
      }
  // A point is written once for every different normal it carries.
  const span = high.map((v, i) => v - low[i] || 1),
    written = new Map(),
    place = [],
    facing = [],
    index = [];
  faces.forEach((face, f) =>
    face.forEach((point, c) => {
      let normal = given ? carried[f][c] : [0, 0, 0];
      if (!given)
        for (const [other, angle] of around[point])
          if (dot(carried[f], carried[other]) >= crease)
            for (let i = 0; i < 3; i++) normal[i] += carried[other][i] * angle;
      const n = unit(normal).map((v) => Math.round(v * 127)),
        key = point + ":" + n.join(",");
      if (!written.has(key)) {
        written.set(key, place.length / 3);
        place.push(
          ...points[point].map((v, i) => Math.round(((v - low[i]) / span[i]) * 65535)),
        );
        facing.push(...n);
      }
      index.push(written.get(key));
    }),
  );
  return { low, span, place, facing, index };
}

const manifest = {};
for (const file of (await readdir(source)).filter((name) => name.endsWith(".glb")).sort()) {
  const object = file.slice(0, -4),
    packed = [],
    chunks = [];
  let offset = 0,
    count = 0;
  for (const found of bodies(await readFile(`${source}/${file}`), file).sort((a, b) =>
    a.name < b.name ? -1 : 1,
  )) {
    const [group, part, finish] = found.name.split(".");
    if (!finish) throw new Error(`${file}: "${found.name}" should be <group>.<part>.<finish>`);
    const made = body(found),
      points = made.place.length / 3,
      wide = points > 65535,
      arrays = [
        new Uint16Array(made.place),
        new Int8Array(made.facing),
        wide ? new Uint32Array(made.index) : new Uint16Array(made.index),
      ],
      at = [];
    for (const array of arrays) {
      // Every array starts on a boundary of four bytes.
      offset = Math.ceil(offset / 4) * 4;
      at.push(offset);
      chunks.push([offset, Buffer.from(array.buffer)]);
      offset += array.byteLength;
    }
    count += made.index.length / 3;
    if (list) {
      const high = made.low.map((v, i) => v + made.span[i]),
        mm = (a, b) => `${(a * 100).toFixed(1)}..${(b * 100).toFixed(1)}`;
      console.log(
        `  ${found.name}  X ${mm(made.low[0], high[0])}  Y ${mm(-high[2], -made.low[2])}  Z ${mm(made.low[1], high[1])}  ${made.index.length / 3} faces${found.normals ? "" : "  (no normals given)"}`,
      );
    }
    packed.push({
      group,
      part,
      finish,
      points,
      faces: made.index.length / 3,
      wide,
      at,
      low: made.low.map((v) => +v.toFixed(5)),
      span: made.span.map((v) => +v.toFixed(5)),
    });
  }
  const data = Buffer.alloc(Math.ceil(offset / 4) * 4);
  for (const [at, chunk] of chunks) chunk.copy(data, at);
  const head = Buffer.from(JSON.stringify(packed)),
    lead = Buffer.alloc(4);
  lead.writeUInt32LE(head.length);
  // The numbers start on a boundary of four bytes as well.
  const pad = Buffer.alloc((4 - ((4 + head.length) % 4)) % 4, 32),
    pack = Buffer.concat([lead, head, pad, data]);
  await writeFile(
    `${destination}/solids-${object}.js`,
    `export default "${pack.toString("base64")}";\n`,
  );
  manifest[object] = {
    version: createHash("sha256").update(pack).digest("hex").slice(0, 10),
    bodies: packed.length,
    faces: count,
    bytes: pack.length,
  };
  console.log(object, packed.length, "bodies", count, "faces", pack.length, "bytes");
}
await writeFile(`${source}.json`, JSON.stringify(manifest, null, 2) + "\n");
