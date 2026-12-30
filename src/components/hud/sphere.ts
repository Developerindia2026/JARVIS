/** Geometry of the wireframe globe: an icosahedron, divided and rounded. No imports, no canvas. */
export type Mesh = { /** x, y, z of every point */ points: Float32Array; /** Two point numbers per line */ edges: Uint16Array };

export function buildGlobe(divisions: number): Mesh {
  const g = (1 + Math.sqrt(5)) / 2;
  const points = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]];
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const middles = new Map<number, number>();
  const middle = (a: number, b: number) => {
    const key = Math.min(a, b) * 65_536 + Math.max(a, b);
    if (!middles.has(key)) middles.set(key, points.push(points[a].map((value, axis) => value + points[b][axis])) - 1);
    return middles.get(key)!;
  };
  for (let i = 0; i < divisions; i += 1) {
    // Rounded first, so that the new points lie evenly
    points.forEach((point) => round(point));
    faces = faces.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
    });
  }
  points.forEach((point) => round(point));
  const edges = faces.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]]).filter(([a, b]) => a < b);
  return { points: new Float32Array(points.flat()), edges: new Uint16Array(edges.flat()) };
}

function round(point: number[]): void {
  const length = Math.hypot(...point);
  point.forEach((value, axis) => (point[axis] = value / length));
}
