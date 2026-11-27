// Deterministic decorative arrow maze for the home screen (same output on server and client).
const CELL = 30;
export const MAZE_W = 12;
export const MAZE_H = 22;
const COLORS = ["#c0392b", "#2e9e6b", "#2b6cb0", "#7b3fa0", "#d98c1f", "#1e8a8a", "#c2477a", "#4a3aa8", "#8a9a1a"];
const DIRS: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

function rng(seed: number) {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export type MazeArrow = { d: string; head: string; color: string };

export function buildMaze(): MazeArrow[] {
    const r = rng(11);
    const used = new Set<string>();
    const free = (x: number, y: number) => x >= 0 && y >= 0 && x < MAZE_W && y < MAZE_H && !used.has(`${x},${y}`);
    const out: MazeArrow[] = [];
    let n = 0;
    for (let y = 0; y < MAZE_H; y++)
        for (let x = 0; x < MAZE_W; x++) {
            if (!free(x, y)) continue;
            const cells: [number, number][] = [[x, y]];
            used.add(`${x},${y}`);
            const target = 3 + Math.floor(r() * 5);
            let dir = Math.floor(r() * 4);
            while (cells.length < target) {
                const [cx, cy] = cells[cells.length - 1];
                const order = r() < 0.6 ? [dir, (dir + 1) % 4, (dir + 3) % 4] : [(dir + 1) % 4, (dir + 3) % 4, dir];
                const next = order.find((k) => free(cx + DIRS[k][0], cy + DIRS[k][1]));
                if (next === undefined) break;
                dir = next;
                cells.push([cx + DIRS[dir][0], cy + DIRS[dir][1]]);
                used.add(`${cells.at(-1)![0]},${cells.at(-1)![1]}`);
            }
            if (cells.length < 2) continue;
            const pts = cells.map(([cx, cy]) => [cx * CELL + CELL / 2, cy * CELL + CELL / 2]);
            const [ex, ey] = pts[pts.length - 1];
            const [px, py] = pts[pts.length - 2];
            const dx = Math.sign(ex - px), dy = Math.sign(ey - py);
            const tip = [ex + dx * 14, ey + dy * 14];
            const a = [ex - dy * 11, ey + dx * 11];
            const b = [ex + dy * 11, ey - dx * 11];
            out.push({
                d: "M" + pts.map((p) => p.join(" ")).join("L"),
                head: [tip, a, b].map((p) => p.join(",")).join(" "),
                color: COLORS[n++ % COLORS.length],
            });
        }
    return out;
}
export const CELL_SIZE = CELL;
