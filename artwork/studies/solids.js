import { BufferAttribute, BufferGeometry } from "three";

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
    const place = new Uint16Array(bytes.buffer, start + at[0], 3 * points),
      facing = new Int8Array(bytes.buffer, start + at[1], 3 * points),
      index = new (wide ? Uint32Array : Uint16Array)(
        bytes.buffer,
        start + at[2],
        3 * faces,
      ),
      position = new Float32Array(3 * points),
      normal = new Float32Array(3 * points),
      uv = new Float32Array(2 * points);
    for (let i = 0; i < points; i++) {
      const [x, y, z] = [0, 1, 2].map(
          (k) => low[k] + (place[3 * i + k] / 65535) * span[k],
        ),
        n = [0, 1, 2].map((k) => facing[3 * i + k] / 127),
        size = Math.hypot(...n) || 1,
        [ax, ay, az] = n.map(Math.abs);
      position.set([x, y, z], 3 * i);
      normal.set(
        n.map((v) => v / size),
        3 * i,
      );
      // A finish is laid on at one scale everywhere: each face takes it flat,
      // from the side it most nearly faces.
      uv.set(
        ax >= ay && ax >= az ? [z * 0.6, y * 0.6] : ay >= az ? [x * 0.6, z * 0.6] : [x * 0.6, y * 0.6],
        2 * i,
      );
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("normal", new BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new BufferAttribute(uv, 2));
    geometry.setIndex(new BufferAttribute(index.slice(), 1));
    return { group, part, finish, geometry };
  });
}
