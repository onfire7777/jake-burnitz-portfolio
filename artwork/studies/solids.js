import { BufferAttribute, BufferGeometry } from "three";

// How much of a finish's own square a unit of the scene takes up on a solid
// part.
export const spread = 0.6;

// The numbers are packed as steps from one to the next; adding them up in
// place gives them back.
function sum(values, stride) {
  for (let i = stride; i < values.length; i++) values[i] += values[i - stride];
  return values;
}

// The bodies of one object as pack-solids.mjs wrote them: for each its group,
// its part, its finish, and its geometry in the scene's frame.
export function unpack(pack) {
  const text = atob(pack),
    bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const length = new DataView(bytes.buffer).getUint32(0, true),
    bodies = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))),
    start = Math.ceil((4 + length) / 4) * 4;
  return bodies.map(({ group, part, finish, points, faces, wide, at, low, span }) => {
    const place = sum(new Uint16Array(bytes.buffer, start + at[0], 3 * points), 3),
      facing = sum(new Int8Array(bytes.buffer, start + at[1], 3 * points), 3),
      index = sum(
        new (wide ? Uint32Array : Uint16Array)(bytes.buffer, start + at[2], 3 * faces),
        1,
      ),
      position = new Float32Array(3 * points),
      normal = new Float32Array(3 * points),
      uv = new Float32Array(2 * points);
    // Plain arithmetic, no lists made per point: an object has tens of
    // thousands of points, and this runs on the page the reader is scrolling.
    for (let i = 0; i < points; i++) {
      const a = 3 * i,
        x = low[0] + (place[a] / 65535) * span[0],
        y = low[1] + (place[a + 1] / 65535) * span[1],
        z = low[2] + (place[a + 2] / 65535) * span[2],
        nx = facing[a] / 127,
        ny = facing[a + 1] / 127,
        nz = facing[a + 2] / 127,
        size = Math.hypot(nx, ny, nz) || 1,
        ax = Math.abs(nx),
        ay = Math.abs(ny),
        az = Math.abs(nz);
      position[a] = x;
      position[a + 1] = y;
      position[a + 2] = z;
      normal[a] = nx / size;
      normal[a + 1] = ny / size;
      normal[a + 2] = nz / size;
      // A finish is laid on at one scale everywhere: each face takes it flat,
      // from the side it most nearly faces.
      const side = ax >= ay && ax >= az,
        top = !side && ay >= az;
      uv[2 * i] = (side ? z : x) * spread;
      uv[2 * i + 1] = (side ? y : top ? z : y) * spread;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("normal", new BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new BufferAttribute(uv, 2));
    geometry.setIndex(new BufferAttribute(index.slice(), 1));
    return { group, part, finish, geometry };
  });
}
