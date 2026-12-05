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
  cos = (degrees) => Math.cos((degrees * Math.PI) / 180),
  // Faces that meet at less than this are one surface; sharper is an edge.
  crease = cos(38),
  // Faces that meet at less than this lie in one plane: one flat.
  level = cos(0.5),
  // A flat this many times the size of anything else it meets at a point
  // gives that point its normal.
  ruling = 8,
  weld = 1e5,
  // The finishes the page has a material for (the palette in objects.js).
  finishes =
    "mint teal ivory bone brass copper steel chrome darkSteel rubber bakelite paper buff cloth0 cloth1 cloth2 cloth3 oxblood".split(
      " ",
    );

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
// the scene's frame, three to a triangle. The normals in the file are left
// behind: body() works them out again from the triangles, the same way for
// every body.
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
      // A mirrored node would turn its triangles inside out, so they are
      // turned back.
      const mirrored =
          dot([m[0], m[1], m[2]], cross([m[4], m[5], m[6]], [m[8], m[9], m[10]])) < 0,
        corners = [];
      for (const primitive of gltf.meshes[node.mesh].primitives) {
        if ((primitive.mode ?? 4) !== 4) continue;
        const place = read(primitive.attributes.POSITION),
          order =
            primitive.indices === undefined
              ? Array.from({ length: place.length / 3 }, (_, i) => i)
              : read(primitive.indices);
        for (let t = 0; t < order.length; t += 3)
          for (const i of mirrored
            ? [order[t], order[t + 2], order[t + 1]]
            : [order[t], order[t + 1], order[t + 2]]) {
            const [x, y, z] = place.slice(3 * i, 3 * i + 3);
            corners.push(
              (m[0] * x + m[4] * y + m[8] * z + m[12]) * scale,
              (m[1] * x + m[5] * y + m[9] * z + m[13]) * scale,
              (m[2] * x + m[6] * y + m[10] * z + m[14]) * scale,
            );
          }
      }
      if (corners.length) found.push({ name: node.name, corners });
    }
    for (const child of node.children || []) walk(child, m);
  }
  for (const root of gltf.scenes[gltf.scene ?? 0].nodes)
    walk(root, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return found;
}

// Things that turn out to belong together: join two, or ask which set one
// is in.
function sets(count) {
  const up = Array.from({ length: count }, (_, i) => i),
    find = (i) => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    };
  return { find, join: (a, b) => (up[find(a)] = find(b)) };
}

function body(corners) {
  // Weld: corners that share a place share a point.
  const points = [],
    seen = new Map(),
    faces = [],
    flat = [],
    area = [];
  for (let t = 0; t < corners.length; t += 9) {
    const face = [];
    for (let c = 0; c < 9; c += 3) {
      const p = [corners[t + c], corners[t + c + 1], corners[t + c + 2]],
        key = p.map((v) => Math.round(v * weld)).join(",");
      if (!seen.has(key)) seen.set(key, points.push(p) - 1);
      face.push(seen.get(key));
    }
    const [a, b, c] = face.map((i) => points[i]),
      n = cross(sub(b, a), sub(c, a)),
      size = Math.hypot(...n);
    if (new Set(face).size < 3 || size < 1e-14) continue;
    faces.push(face);
    flat.push(unit(n));
    area.push(size / 2);
  }
  // Two faces along an edge are one flat if they lie in one plane, and one
  // surface if they meet at less than the crease angle. A corner shares its
  // normal with every corner at the same point that it reaches across such
  // edges, so the shading never breaks along a smooth edge.
  const flats = sets(faces.length),
    fans = sets(3 * faces.length),
    along = new Map();
  faces.forEach((face, f) =>
    face.forEach((point, c) => {
      const next = face[(c + 1) % 3],
        key = point < next ? point + "," + next : next + "," + point,
        met = along.get(key) || along.set(key, []).get(key);
      for (const [g, d] of met) {
        const turn = dot(flat[f], flat[g]),
          e = (d + 1) % 3,
          [here, there] = faces[g][d] === point ? [d, e] : [e, d];
        if (turn >= level) flats.join(f, g);
        if (turn >= crease) {
          fans.join(3 * f + c, 3 * g + here);
          fans.join(3 * f + ((c + 1) % 3), 3 * g + there);
        }
      }
      met.push([f, c]);
    }),
  );
  // Faces chained one to the next round a gentle curve are no flat: in a
  // flat every face faces the way the whole does. The others stand each for
  // itself.
  const way = new Map();
  faces.forEach((_, f) => {
    const sum = way.get(flats.find(f)) || way.set(flats.find(f), [0, 0, 0]).get(flats.find(f));
    for (let i = 0; i < 3; i++) sum[i] += flat[f][i] * area[f];
  });
  const bent = new Set(
      faces.map((_, f) => flats.find(f)).filter((all, f) => dot(flat[f], unit(way.get(all))) < level),
    ),
    of = faces.map((_, f) => (bent.has(flats.find(f)) ? faces.length + f : flats.find(f))),
    size = new Map(),
    around = new Map();
  faces.forEach((face, f) => {
    size.set(of[f], (size.get(of[f]) || 0) + area[f]);
    face.forEach((point, c) => {
      const here = points[point],
        to = unit(sub(points[face[(c + 1) % 3]], here)),
        from = unit(sub(points[face[(c + 2) % 3]], here)),
        fan = fans.find(3 * f + c);
      (around.get(fan) || around.set(fan, []).get(fan)).push([
        f,
        Math.acos(Math.max(-1, Math.min(1, dot(to, from)))),
      ]);
    });
  });
  // Where one flat is far larger than everything else that meets at the
  // point, the normal is the flat's own: the flat stays flat right up to the
  // fillet that runs out of it, and the fillet starts off level with it.
  // Elsewhere it is the faces' normals, each weighed by the angle it takes up
  // at the point, so the thin triangles a curved surface is cut into do not
  // pull the shading.
  const normals = new Map();
  for (const [fan, met] of around) {
    const one = new Map(met.map(([f]) => [of[f], f])),
      [first, second] = [...one.keys()].sort((a, b) => size.get(b) - size.get(a));
    let normal = [0, 0, 0];
    if (second !== undefined && size.get(first) >= ruling * size.get(second))
      normal = flat[one.get(first)];
    else
      for (const [f, angle] of met)
        for (let i = 0; i < 3; i++) normal[i] += flat[f][i] * angle;
    normals.set(
      fan,
      unit(normal).map((v) => Math.round(v * 127)),
    );
  }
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
      const fan = fans.find(3 * f + c);
      if (!written.has(fan)) {
        written.set(fan, place.length / 3);
        place.push(
          ...points[point].map((v, i) => Math.round(((v - low[i]) / span[i]) * 65535)),
        );
        facing.push(...normals.get(fan));
      }
      index.push(written.get(fan));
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
    if (!finishes.includes(finish))
      throw new Error(`${file}: the page has no material for "${found.name}"`);
    const made = body(found.corners),
      points = made.place.length / 3,
      wide = points > 65535,
      // Each number is written as its step from the one before it (three
      // before, for a coordinate). Neighbours are close, the steps are small,
      // and the file a browser is sent comes out about a quarter smaller.
      // The arrays wrap, so adding the steps up again gives the numbers back.
      steps = (values, stride) =>
        values.map((value, i) => value - (i < stride ? 0 : values[i - stride])),
      arrays = [
        new Uint16Array(steps(made.place, 3)),
        new Int8Array(steps(made.facing, 3)),
        new (wide ? Uint32Array : Uint16Array)(steps(made.index, 1)),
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
        `  ${found.name}  X ${mm(made.low[0], high[0])}  Y ${mm(-high[2], -made.low[2])}  Z ${mm(made.low[1], high[1])}  ${made.index.length / 3} faces`,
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
