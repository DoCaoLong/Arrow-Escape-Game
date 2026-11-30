// SVG game UI. Main game mutations are exclusively performed by the server API.
import { sfx, isMuted, setMuted } from "./sound.mjs";
export function mountGame() {
    const $ = (id) => document.getElementById(id),
        NS = "http://www.w3.org/2000/svg",
        STEP = 30,
        PAD = 34,
        MAX_LEVEL = 400;
    const modeNames = { easy: "Dễ", medium: "Vừa", hard: "Khó" };
    let mode = localStorage.getItem("ae-mode") || "easy";
    if (!Object.hasOwn(modeNames, mode)) mode = "easy";
    const lives = () => ({ easy: 5, medium: 3, hard: 1 })[mode];
    const hintLimit = () => ({ easy: 5, medium: 3, hard: 1 })[mode];
    let level = 1,
        board,
        active = new Map(),
        gatesActive = new Map(),
        hearts = 0,
        hints = 0,
        mistakes = 0,
        undos = 0,
        busy = false,
        generation = 0,
        session = null,
        disposed = false;
    const controller = new AbortController();
    function node(tag, attrs = {}) {
        let el = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        return el;
    }
    function xy(p) {
        return [PAD + p[0] * STEP, PAD + p[1] * STEP];
    }
    function rounded(path) {
        let p = path.map(xy),
            s = `M ${p[0].join(" ")}`;
        for (let i = 1; i < p.length - 1; i++) {
            let [x, y] = p[i],
                [a, b] = p[i - 1],
                [c, d] = p[i + 1],
                r = 7;
            let l = Math.hypot(x - a, y - b),
                m = Math.hypot(c - x, d - y);
            s += ` L ${x + ((a - x) * r) / l} ${y + ((b - y) * r) / l} Q ${x} ${y} ${x + ((c - x) * r) / m} ${y + ((d - y) * r) / m}`;
        }
        return s + ` L ${p.at(-1).join(" ")}`;
    }
    function pieceElement(p, onMove = move) {
        const g = node("g", {
            class: "piece",
            tabindex: 0,
            role: "button",
            "aria-label": `Mũi tên ${p.path[0].join(", ")}`,
            "data-id": p.id,
        });
        const d = rounded(p.path);
        g.append(
            node("path", { d, class: "line" }),
            node("path", { d, class: "hit" }),
        );
        const [x, y] = xy(p.path.at(-1)),
            { dx, dy } = p;
        g.append(
            node("polygon", {
                points: `${x + dx * 9},${y + dy * 9} ${x - dx * 12 - dy * 10},${y - dy * 12 + dx * 10} ${x - dx * 12 + dy * 10},${y - dy * 12 - dx * 10}`,
            }),
        );
        if (p.keys?.length) {
            const [a, b] = xy(p.path[0]);
            g.classList.add("key-piece");
            g.append(node("circle", { cx: a, cy: b, r: 11, class: "key-dot" }));
            const t = node("text", { x: a, y: b + 3.5, class: "key-label" });
            t.textContent = p.keys.length;
            const title = node("title");
            title.textContent = `Chìa khóa cổng: ${p.keys.join(", ")}`;
            g.append(title);
            g.append(t);
        }
        g.addEventListener("click", () => onMove(p, g));
        g.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onMove(p, g);
            }
        });
        return g;
    }
    function gateElement(g) {
        const [a, b] = xy([g.x, g.y]),
            [c, d] = xy([g.u, g.v]),
            x = (a + c) / 2,
            y = (b + d) / 2,
            dx = g.u - g.x,
            dy = g.v - g.y;
        const el = node("g", { class: "gate", "data-gate": g.id });
        el.append(
            node("line", {
                x1: x - dy * 12,
                y1: y + dx * 12,
                x2: x + dy * 12,
                y2: y - dx * 12,
            }),
            node("circle", { cx: x, cy: y, r: 10 }),
        );
        const t = node("text", { x, y: y + 3.5 });
        t.textContent = g.count ?? g.pending.size;
        const title = node("title");
        title.textContent = `Cổng ${g.id}: còn ${g.count ?? g.pending.size} chìa`;
        el.append(t, title);
        return el;
    }
    // Zoom/pan: the board's viewBox is a sub-rectangle of the full board; reset on every new game session.
    let view = { z: 1, cx: 0, cy: 0, id: null };
    const MAX_ZOOM = 6;
    const bw = () => 2 * PAD + (board.w - 1) * STEP,
        bh = () => 2 * PAD + (board.h - 1) * STEP;
    function applyView() {
        const W = bw(),
            H = bh();
        view.z = Math.min(MAX_ZOOM, Math.max(1, view.z));
        const vw = W / view.z,
            vh = H / view.z;
        view.cx = Math.min(W - vw / 2, Math.max(vw / 2, view.cx));
        view.cy = Math.min(H - vh / 2, Math.max(vh / 2, view.cy));
        $("board").setAttribute("viewBox", `${view.cx - vw / 2} ${view.cy - vh / 2} ${vw} ${vh}`);
        $("board").style.overflow = view.z > 1.001 ? "hidden" : "visible";
        const zr = $("zoomReset");
        if (zr) zr.hidden = view.z <= 1.001;
    }
    function zoomAt(clientX, clientY, newZ) {
        const svg = $("board"),
            ctm = svg.getScreenCTM?.();
        if (!board || !ctm) return;
        const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
        const W = bw(),
            H = bh(),
            vw = W / view.z,
            vh = H / view.z;
        const fx = (pt.x - (view.cx - vw / 2)) / vw,
            fy = (pt.y - (view.cy - vh / 2)) / vh;
        view.z = Math.min(MAX_ZOOM, Math.max(1, newZ));
        const nw = W / view.z,
            nh = H / view.z;
        view.cx = pt.x - fx * nw + nw / 2;
        view.cy = pt.y - fy * nh + nh / 2;
        applyView();
    }
    // Button zoom keeps the current view center (no layout/CTM needed).
    function zoomButton(f) {
        if (!board) return;
        view.z = Math.min(MAX_ZOOM, Math.max(1, view.z * f));
        applyView();
    }
    {
        const svg = $("board"),
            opt = { signal: controller.signal },
            pts = new Map();
        let pan = null,
            pinch = null,
            suppress = false;
        svg.addEventListener(
            "wheel",
            (e) => {
                if (!board) return;
                e.preventDefault();
                zoomAt(e.clientX, e.clientY, view.z * Math.exp(-e.deltaY / 300));
            },
            { passive: false, signal: controller.signal },
        );
        svg.addEventListener(
            "pointerdown",
            (e) => {
                pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
                if (pts.size === 2) {
                    const [a, b] = [...pts.values()];
                    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: view.z };
                    pan = null;
                } else if (pts.size === 1) pan = { x: e.clientX, y: e.clientY, moved: false };
            },
            opt,
        );
        window.addEventListener(
            "pointermove",
            (e) => {
                const prev = pts.get(e.pointerId);
                if (!prev || !board) return;
                pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
                if (pts.size === 2 && pinch) {
                    const [a, b] = [...pts.values()];
                    zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
                    suppress = true;
                } else if (pan && pts.size === 1) {
                    if (!pan.moved && Math.hypot(e.clientX - pan.x, e.clientY - pan.y) > 6) pan.moved = true;
                    if (pan.moved) {
                        suppress = true;
                        const k = svg.getScreenCTM?.()?.a;
                        if (view.z > 1 && k) {
                            view.cx -= (e.clientX - prev.x) / k;
                            view.cy -= (e.clientY - prev.y) / k;
                            applyView();
                        }
                    }
                }
            },
            opt,
        );
        const up = (e) => {
            pts.delete(e.pointerId);
            if (pts.size < 2) pinch = null;
            if (!pts.size) {
                pan = null;
                setTimeout(() => (suppress = false), 0);
            }
        };
        window.addEventListener("pointerup", up, opt);
        window.addEventListener("pointercancel", up, opt);
        svg.addEventListener(
            "click",
            (e) => {
                if (suppress) {
                    e.stopPropagation();
                    e.preventDefault();
                }
            },
            { capture: true, signal: controller.signal },
        );
        $("zoomIn").addEventListener("click", () => zoomButton(1.5), opt);
        $("zoomOut").addEventListener("click", () => zoomButton(1 / 1.5), opt);
        $("zoomReset").addEventListener(
            "click",
            () => {
                if (!board) return;
                view = { z: 1, cx: bw() / 2, cy: bh() / 2, id: board.id };
                applyView();
            },
            opt,
        );
    }
    function draw() {
        const svg = $("board");
        svg.replaceChildren();
        if (view.id !== board.id) view = { z: 1, cx: bw() / 2, cy: bh() / 2, id: board.id };
        applyView();
        for (let y = 0; y < board.h; y++)
            for (let x = 0; x < board.w; x++)
                if (!board.mask || board.mask[y]?.[x] === "1")
                svg.append(
                    node("circle", {
                        cx: PAD + x * STEP,
                        cy: PAD + y * STEP,
                        r: 2,
                        fill: "var(--dot)",
                    }),
                );
        for (const p of active.values()) svg.append(pieceElement(p));
        for (const g of gatesActive.values()) svg.append(gateElement(g));
    }
    function update() {
        $("level").textContent = `Level ${level}`;
        $("hearts").innerHTML = Array.from(
            { length: lives() },
            (_, i) => `<span class="${i >= hearts ? "lost" : ""}">♥</span>`,
        ).join("");
        $("stars").innerHTML = Array.from(
            { length: 3 },
            (_, i) => `<span class="${i >= score() ? "lost" : ""}">★</span>`,
        ).join("");
        $("hintCount").textContent = hints;
        $("hint").disabled = !hints || busy;
        for (const id of ["levels", "mode", "settings"])
            $(id).disabled = busy;
        $("remaining").textContent =
            `Còn ${active.size} / ${board.total} mũi tên${board.gates?.length ? ` • ${gatesActive.size} cổng khóa` : ""}`;
    }
    function score() {
        return Math.max(1, 3 - Math.min(2, mistakes + undos));
    }

    const key = (x, y) => `${x},${y}`;
    const edgeKey = (x, y, u, v) => [key(x, y), key(u, v)].sort().join("|");
    async function request(body, url = "/api/game", method = "POST") {
        const response = await fetch(url, {
            method,
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const data = await response.json();
        if (!response.ok) {
            const e = new Error(data.error || "Lỗi kết nối");
            e.status = response.status;
            throw e;
        }
        return data;
    }
    function adopt(s) {
        session = s;
        board = s;
        level = s.level;
        mode = s.mode;
        active = new Map(s.pieces.map((p) => [p.id, p]));
        gatesActive = new Map(s.gates.map((g) => [g.id, g]));
        hearts = s.hearts;
        hints = s.hints;
        mistakes = s.mistakes;
        inHome = false;
        setUrl(s.mode, s.level);
        clock = { t0: performance.now(), base: s.elapsedMs };
        tick();
    }
    // Current level lives in the URL (?mode=easy&level=5) so reload returns to the game, not the menu.
    function setUrl(m, l) {
        try {
            history.replaceState(history.state, "", `/?mode=${m}&level=${l}`);
        } catch {}
    }
    function clearUrl() {
        try {
            history.replaceState(history.state, "", "/");
        } catch {}
    }
    function urlTarget() {
        const q = new URLSearchParams(location.search);
        const m = q.get("mode"),
            l = Number(q.get("level"));
        return Object.hasOwn(modeNames, m) && Number.isInteger(l) && l >= 1 && l <= MAX_LEVEL ? { mode: m, level: l } : null;
    }
    let pending = null;
    // Mirrors maxUnlocked() on the server: level N opens after clearing level N-1 in that mode.
    const unlockedUpTo = (m) => Math.min(MAX_LEVEL, (Number(player?.progress?.[m]) || 0) + 1);
    function enter(t) {
        pending = null;
        t = { ...t, level: Math.min(t.level, unlockedUpTo(t.mode)) };
        mode = t.mode;
        document.body.classList.remove("choosing-mode");
        if (player.saved && player.saved.mode === t.mode && player.saved.level === t.level) return resumeGame();
        return start(t.level, { skipTutorial: true });
    }
    function fmt(ms) {
        const t = Math.floor(Math.max(0, ms) / 1000);
        return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
    }
    let inHome = false,
        clock = null,
        player = null,
        lastCheck = 0;
    function tick() {
        if (!session || !clock || inHome) return;
        const el = $("timer");
        if (session.status !== "playing") {
            el.textContent = "⏱ " + fmt(session.elapsedMs) + (session.limitMs ? " / " + fmt(session.limitMs) : "");
            return;
        }
        const elapsed = clock.base + performance.now() - clock.t0;
        el.textContent = session.limitMs
            ? "⏳ " + fmt(session.limitMs - elapsed)
            : "⏱ " + fmt(elapsed);
        el.classList.toggle("urgent", !!session.limitMs && session.limitMs - elapsed < 10000);
        if (session.limitMs && elapsed >= session.limitMs && !busy && !movesPending() && performance.now() - lastCheck > 1500) {
            lastCheck = performance.now();
            syncTimeout();
        }
    }
    async function syncTimeout() {
        const token = generation;
        try {
            const { state } = await request({ action: "state", id: session.id });
            if (disposed || token !== generation) return;
            adopt(state);
            draw();
            update();
            if (state.status !== "playing") finish(state.status === "won");
        } catch {}
    }
    const timer = setInterval(tick, 250);
    function say(s) {
        $("message").textContent = s;
    }
    async function start(n, { skipTutorial = false } = {}) {
        if (busy || disposed) return;
        resetMoves();
        busy = true;
        const token = ++generation;
        const requestedMode = mode;
        document.body.dataset.mode = mode;
        document.body.classList.remove("choosing-mode");
        $("mode").textContent = modeNames[mode];
        if ($("modal").open) $("modal").close();
        for (const id of ["levels", "mode", "settings", "hint"])
            $(id).disabled = true;
        say("Đang tạo màn chơi trên server…");
        try {
            const rect = document
                .querySelector(".board-wrap")
                .getBoundingClientRect();
            const aspect =
                requestedMode === "easy"
                    ? 9 / 16
                    : rect.width / Math.max(1, rect.height);
            const { state } = await request({
                action: "start",
                level: n,
                mode: requestedMode,
                aspect,
            });
            if (disposed || token !== generation) return;
            adopt(state);
            localStorage.setItem("ae-mode", mode);
            localStorage.setItem("ae-hard-level", n);
            draw();
            busy = false;
            update();
            say(
                board.gates.length
                    ? "Mũi tên vàng cấp chìa; số đỏ là số chìa còn thiếu."
                    : `${lives()} mạng, ${hintLimit()} gợi ý. Chạm mũi tên để giải phóng.`,
            );
            if (board.gates.length && !skipTutorial) showLockTutorial();
        } catch (e) {
            if (disposed) return;
            busy = false;
            if (e.status === 401) {
                player = null;
                session = null;
                document.body.classList.add("choosing-mode");
                return login("Phiên người chơi đã hết, hãy nhập lại tên.");
            }
            if (session) {
                adopt(session);
                document.body.dataset.mode = mode;
                $("mode").textContent = modeNames[mode];
                draw();
                update();
            } else {
                for (const id of ["levels", "mode", "settings"])
                    $(id).disabled = false;
                chooseMode(true);
                const note = document.createElement("p");
                note.textContent = "Không thể tạo màn: " + e.message;
                $("modalContent").prepend(note);
            }
            say("Không thể tạo màn: " + e.message);
        }
    }
    async function recover(e) {
        if (disposed) return;
        try {
            const { state } = await request({
                action: "state",
                id: session.id,
            });
            if (disposed) return;
            busy = false;
            adopt(state);
            draw();
            update();
            say("Đã đồng bộ lại: " + e.message);
            if (state.status !== "playing") finish(state.status === "won");
        } catch {
            if (disposed) return;
            busy = false;
            update();
            say("Phiên chơi không còn hợp lệ. Hãy nhấn Chơi lại.");
        }
    }
    // Same rule as the server's blocker(): lets the arrow start moving instantly on click.
    // The server stays authoritative: its answer is applied when it arrives (and corrects any mismatch).
    function predictBlock(p) {
        const cells = new Map(),
            gates = new Map();
        for (const q of active.values()) for (const [x, y] of q.path) cells.set(key(x, y), q.id);
        for (const gt of gatesActive.values()) gates.set(edgeKey(gt.x, gt.y, gt.u, gt.v), gt);
        let [x, y] = p.path.at(-1);
        while (x >= 0 && x < board.w && y >= 0 && y < board.h) {
            const u = x + p.dx,
                v = y + p.dy,
                gt = gates.get(edgeKey(x, y, u, v));
            if (gt) return { gate: gt.id, x: (x + u) / 2, y: (y + v) / 2 };
            const other = cells.get(key(u, v));
            if (other && other !== p.id) return { id: other, x: u, y: v };
            x = u;
            y = v;
        }
        return null;
    }
    // Continuous play: every click animates at once using the local prediction and updates the local
    // board; moves are sent to the server one by one (in click order). The server stays authoritative:
    // any mismatch, error or timeout re-syncs the board from the server once the queue is idle.
    let moveQueue = [],
        pumping = false,
        lastSent = 0,
        desync = null;
    const animating = new Set();
    const movesPending = () => pumping || moveQueue.length > 0 || animating.size > 0;
    function resetMoves() {
        moveQueue = [];
        animating.clear();
        desync = null;
    }
    function refreshGates() {
        const svg = $("board");
        svg.querySelectorAll(".gate").forEach((el) => el.remove());
        for (const gt of gatesActive.values()) svg.append(gateElement(gt));
    }
    async function move(p, g) {
        if (
            busy ||
            disposed ||
            !session ||
            session.status !== "playing" ||
            !active.has(p.id) ||
            animating.has(p.id) ||
            hearts <= 0 ||
            $("modal").open
        )
            return;
        const token = generation;
        const guess = predictBlock(p);
        document
            .querySelectorAll(".suggested")
            .forEach((el) => el.classList.remove("suggested"));
        animating.add(p.id);
        if (guess) {
            sfx("hit");
            g.classList.add("bad");
            hearts--;
            mistakes++;
            say(guess.gate ? "Cổng đang khóa!" : "Bị chắn đường!");
        } else {
            sfx(p.keys?.length ? "key" : "whoosh");
            if (p.keys?.length) setTimeout(() => sfx("whoosh"), 90);
            active.delete(p.id);
            for (const id of p.keys ?? []) {
                const gt = gatesActive.get(id);
                if (gt && --gt.count <= 0) gatesActive.delete(id);
            }
            say(
                p.keys?.length
                    ? `Đã thu ${p.keys.length} chìa khóa; còn ${gatesActive.size} cổng.`
                    : "Đường đi thông thoáng!",
            );
            if (p.keys?.length) refreshGates();
        }
        update();
        moveQueue.push({ id: p.id, guess, token });
        pump();
        const played = await animate(p, g, guess);
        animating.delete(p.id);
        if (!played || disposed || token !== generation) return;
        if (guess) g.classList.remove("bad");
        else g.remove();
        settle(token);
    }
    async function pump() {
        if (pumping) return;
        pumping = true;
        try {
            while (moveQueue.length && !disposed) {
                const m = moveQueue[0];
                if (m.token !== generation) {
                    moveQueue.shift();
                    continue;
                }
                const wait = 150 - (Date.now() - lastSent);
                if (wait > 0) await new Promise((r) => setTimeout(r, wait));
                lastSent = Date.now();
                let res;
                try {
                    res = await request({
                        action: "move",
                        id: session.id,
                        revision: session.revision,
                        arrowId: m.id,
                    });
                } catch (e) {
                    if (m.token === generation) {
                        moveQueue = [];
                        desync = e;
                    }
                    break;
                }
                moveQueue.shift();
                if (m.token !== generation || disposed) continue;
                session = res.state;
                if (res.result.timeout || !!res.result.hit !== !!m.guess) {
                    moveQueue = [];
                    desync = true;
                    break;
                }
            }
        } finally {
            pumping = false;
        }
        settle(generation);
    }
    function settle(token) {
        if (token !== generation || disposed || movesPending() || !session) return;
        if (desync) {
            const e = desync;
            desync = null;
            if (e instanceof Error) return recover(e);
            adopt(session);
            draw();
            update();
            if (session.status !== "playing") return finish(session.status === "won");
            return say("Đã đồng bộ lại với máy chủ.");
        }
        hearts = session.hearts;
        hints = session.hints;
        mistakes = session.mistakes;
        update();
        if (session.status !== "playing") finish(session.status === "won");
    }
    $("hint").onclick = async () => {
        if (busy || disposed || !session) return;
        if (pumping || moveQueue.length) {
            // moves are still being sent: wait for them (instead of ignoring the click)
            say("Đang gửi nước đi…");
            const t0 = Date.now();
            while ((pumping || moveQueue.length) && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 40));
            if (pumping || moveQueue.length) return;
        }
        // keep the same minimum gap as moves (server rate limit between actions)
        const gap = 150 - (Date.now() - lastSent);
        if (gap > 0) await new Promise((r) => setTimeout(r, gap));
        if (
            busy ||
            !hints ||
            !session ||
            session.status !== "playing" ||
            disposed
        )
            return;
        busy = true;
        update();
        lastSent = Date.now();
        try {
            const { state, result } = await request({
                action: "hint",
                id: session.id,
                revision: session.revision,
            });
            if (disposed) return;
            adopt(state);
            draw();
            if (result.timeout) {
                busy = false;
                update();
                return finish(false);
            }
            document
                .querySelector(`[data-id="${result.hintId}"]`)
                ?.classList.add("suggested");
            sfx("hint");
            busy = false;
            update();
            say("Mũi tên được tô sáng có thể thoát.");
        } catch (e) {
            await recover(e);
        }
    };
    function practiceBlocker(
        p,
        activeMap = active,
        gateMap = gatesActive,
        layout = board,
    ) {
        const map = new Map();
        for (const q of activeMap.values())
            if (q.id !== p.id)
                for (const [x, y] of q.path) map.set(key(x, y), q.id);
        let [x, y] = p.path.at(-1);
        while (x >= 0 && x < layout.w && y >= 0 && y < layout.h) {
            const u = x + p.dx,
                v = y + p.dy,
                g = gateMap.get(edgeKey(x, y, u, v));
            if (g) return { gate: g.id, x: (x + u) / 2, y: (y + v) / 2 };
            if (map.has(key(u, v)))
                return { id: map.get(key(u, v)), x: u, y: v };
            x = u;
            y = v;
        }
        return null;
    }
    // Slide along the actual bent track, then continue straight from the head.
    // Distance (board units) needed to leave the whole screen, not just the board.
    function exitDistance(layout) {
        const base = Math.max(layout.w, layout.h) * STEP;
        if (layout !== board) return base;
        const k = $("board").getScreenCTM?.()?.a;
        return k ? Math.max(base, (Math.max(innerWidth, innerHeight) * 1.2) / k) : base * 2;
    }
    function animate(p, g, hit, layout = board, isValid = null) {
        const token = generation,
            path = p.path.map(xy),
            lengths = [0];
        for (let i = 1; i < path.length; i++)
            lengths.push(lengths.at(-1) + STEP);
        const total = lengths.at(-1),
            end = path.at(-1),
            line = g.querySelector(".line"),
            hitPath = g.querySelector(".hit"),
            arrow = g.querySelector("polygon");
        let dist = hit
            ? Math.max(
                  5,
                  Math.hypot(...xy([hit.x, hit.y]).map((v, i) => v - end[i])) -
                      14,
              )
            : total + exitDistance(layout);
        // Slower, smoother: duration grows with arrow length; ease-in-out cubic (no abrupt start/stop).
        const duration = hit ? 560 : 1000;
        // hit: smooth bounce; escape: moves from the first frame and keeps accelerating out of the screen
        const ease = hit
            ? (f) => (f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2)
            : (f) => 0.3 * f + 0.7 * f * f;
        let begin;
        function pos(s) {
            if (s >= total)
                return [
                    end[0] + p.dx * (s - total),
                    end[1] + p.dy * (s - total),
                ];
            let i = Math.min(
                    path.length - 2,
                    Math.max(0, Math.floor(s / STEP)),
                ),
                t = (s - lengths[i]) / STEP;
            return [
                path[i][0] + (path[i + 1][0] - path[i][0]) * t,
                path[i][1] + (path[i + 1][1] - path[i][1]) * t,
            ];
        }
        return new Promise((resolve) => {
            function frame(t) {
                if (token !== generation || (isValid && !isValid())) {
                    resolve(false);
                    return;
                }
                begin ??= t;
                let f = Math.min(1, (t - begin) / duration),
                    shift =
                        dist *
                        (hit ? Math.sin(ease(f) * Math.PI) : ease(f));
                let pts = [pos(shift)];
                for (let s = STEP; s < total; s += STEP)
                    if (s > shift && s < total + shift) pts.push(pos(s));
                pts.push(pos(total + shift));
                let d = "M " + pts.map((v) => v.join(" ")).join(" L ");
                line.setAttribute("d", d);
                hitPath.setAttribute("d", d);
                arrow.setAttribute(
                    "transform",
                    `translate(${p.dx * shift} ${p.dy * shift})`,
                );
                if (f < 1) requestAnimationFrame(frame);
                else resolve(true);
            }
            requestAnimationFrame(frame);
        });
    }
    function show(html) {
        $("modalContent").innerHTML = html;
        if (!$("modal").open) $("modal").showModal();
    }

    function miniLayout(required) {
        const pieces = [];
        for (let y = 0; y < 6; y += 2) {
            pieces.push({
                id: pieces.length,
                path: [
                    [2, y + 1],
                    [1, y + 1],
                    [0, y + 1],
                    [0, y],
                    [1, y],
                    [2, y],
                ],
                dx: 1,
                dy: 0,
            });
            pieces.push({
                id: pieces.length,
                path: [
                    [3, y],
                    [3, y + 1],
                    [4, y + 1],
                    [4, y],
                    [5, y],
                    [5, y + 1],
                ],
                dx: 0,
                dy: 1,
            });
        }
        // The right column clears from bottom to top. Left pieces clear once their row is free.
        const owners = [5, 3, 4, 1].slice(0, required);
        const gates = [
            {
                id: 1,
                x: 2,
                y: 0,
                u: 3,
                v: 0,
                edge: edgeKey(2, 0, 3, 0),
                pending: new Set(owners),
            },
        ];
        for (const id of owners) pieces[id].keys = [1];
        return { w: 6, h: 6, pieces, gates };
    }
    function showLockTutorial() {
        const required = Math.min(
            4,
            Math.max(1, ...board.gates.map((g) => g.count)),
        );
        show(
            `<div class="lock-tutorial practice mini-practice"><button type="button" id="tutorialClose" class="tutorial-close" aria-label="Đóng hướng dẫn" title="Đóng hướng dẫn">×</button><small class="tutorial-kicker">LEVEL ${level} · MÀN TẬP</small><h2>Chơi thử cơ chế khóa</h2><div class="mini-status"><span id="miniCount"></span><span>♥ Không mất mạng</span></div><div class="tutorial-stage"><svg id="miniBoard" role="group" aria-label="Bàn chơi thử tương tác"></svg></div><div class="mini-progress"><i id="miniProgress"></i></div><div class="practice-instruction" aria-live="polite"><strong id="practiceTitle"></strong><p id="practiceText"></p></div><div class="practice-legend"><span><i class="gold-dot"></i> Mũi tên cấp chìa</span><span><i class="red-dot"></i> Chìa còn thiếu</span></div><div class="practice-actions"><button id="tutorialReplay">↻ Chơi lại</button><button id="tutorialStart" class="primary">Bỏ qua · Vào game</button></div></div>`,
        );
        const svg = $("miniBoard");
        let layout,
            items,
            locks,
            revision = 0,
            busy = false;
        function sayMini(title, desc) {
            $("practiceTitle").textContent = title;
            $("practiceText").textContent = desc;
        }
        function updateMini() {
            $("miniCount").textContent = `Còn ${items.size}/6 mũi tên`;
            $("miniProgress").style.width = `${(100 * (6 - items.size)) / 6}%`;
        }
        function drawMini() {
            svg.replaceChildren();
            svg.setAttribute(
                "viewBox",
                `0 0 ${2 * PAD + 5 * STEP} ${2 * PAD + 5 * STEP}`,
            );
            for (let y = 0; y < 6; y++)
                for (let x = 0; x < 6; x++)
                    svg.append(
                        node("circle", {
                            cx: PAD + x * STEP,
                            cy: PAD + y * STEP,
                            r: 2,
                            fill: "var(--dot)",
                        }),
                    );
            for (const p of items.values()) svg.append(pieceElement(p, tap));
            for (const g of locks.values()) svg.append(gateElement(g));
        }
        async function tap(p, el) {
            if (busy || !items.has(p.id)) return;
            busy = true;
            const token = revision,
                valid = () =>
                    token === revision && svg.isConnected && $("modal").open;
            const hit = practiceBlocker(p, items, locks, layout);
            svg.querySelectorAll(".suggested").forEach((e) =>
                e.classList.remove("suggested"),
            );
            if (hit) {
                el.classList.add("bad");
                sayMini(
                    hit.gate
                        ? "Cổng đỏ đang chặn đường!"
                        : "Có mũi tên chắn đường!",
                    hit.gate
                        ? "Hãy giải phóng mũi tên vàng để giảm số trên khóa."
                        : "Tìm một mũi tên có đường thoát thông thoáng trước.",
                );
            }
            if (!(await animate(p, el, hit, layout, valid)) || !valid()) return;
            if (hit) {
                el.replaceWith(pieceElement(p, tap));
            } else {
                items.delete(p.id);
                el.remove();
                let changed = false;
                for (const [edge, g] of locks) {
                    if (g.pending.delete(p.id)) {
                        changed = true;
                        const old = svg.querySelector(`[data-gate="${g.id}"]`);
                        if (!g.pending.size) {
                            locks.delete(edge);
                            old?.remove();
                            sayMini(
                                "Cổng đã mở!",
                                "Tiếp tục giải phóng các mũi tên còn lại.",
                            );
                        } else {
                            old?.replaceWith(gateElement(g));
                            sayMini(
                                `Đã thu chìa · còn ${g.pending.size}`,
                                "Tìm tiếp mũi tên vàng có thể thoát.",
                            );
                        }
                    }
                }
                if (!changed)
                    sayMini(
                        "Đường đi thông thoáng!",
                        "Tiếp tục chọn mũi tên không bị chắn.",
                    );
            }
            busy = false;
            updateMini();
            if (!items.size) {
                sayMini(
                    "✓ Hoàn thành màn tập!",
                    "Bạn đã mở khóa và giải phóng toàn bộ mũi tên.",
                );
                $("tutorialStart").textContent = "Bắt đầu chơi →";
            }
        }
        function reset() {
            revision++;
            busy = false;
            layout = miniLayout(required);
            items = new Map(layout.pieces.map((p) => [p.id, p]));
            locks = new Map(layout.gates.map((g) => [g.edge, g]));
            drawMini();
            updateMini();
            sayMini(
                "Thử mũi tên xanh ở góc trên trái",
                `Cổng đỏ cần ${required} chìa. Nhấn mũi tên để thoát khỏi lưới.`,
            );
            $("tutorialStart").textContent = "Bỏ qua · Vào game";
        }
        const closeTutorial = () => {
            revision++;
            $("modal").close();
        };
        $("tutorialReplay").onclick = reset;
        $("tutorialStart").onclick = closeTutorial;
        $("tutorialClose").onclick = closeTutorial;
        reset();
    }

    function finish(win) {
        if (win && player) {
            const done = ((player.cleared ??= {})[mode] ??= []);
            if (!done.includes(level)) done.push(level);
            (player.progress ??= {})[mode] = Math.max(player.progress[mode] ?? 0, level);
        }
        sfx(win ? "win" : "lose");
        if (win) {
            show(
                `<h2>Hoàn thành!</h2><div style="font-size:44px;color:var(--accent)">${"★".repeat(score())}${"☆".repeat(3 - score())}</div><p>Bạn đã vượt qua Level ${level} trong <b>${fmt(session.elapsedMs)}</b>.</p><button class="primary" id="next">${level === MAX_LEVEL ? "Chọn màn" : "Màn tiếp theo →"}</button><button id="again">Chơi lại</button><button id="goHome">Trang chủ</button>`,
            );
            $("next").onclick = () =>
                level === MAX_LEVEL ? openLevels() : start(level + 1);
        } else
            show(
                `<h2>${session?.timedOut ? "Hết giờ!" : "Hết lượt!"}</h2><p>${session?.timedOut ? "Bạn đã hết thời gian của màn này." : "Hãy thử một thứ tự khác."}</p><button class="primary" id="again">Thử lại</button><button id="goHome">Trang chủ</button>`,
            );
        $("again").onclick = () => start(level, { skipTutorial: true });
        $("goHome").onclick = () => location.reload();
    }
    function chooseMode(initial = false) {
        if (initial) document.body.classList.add("choosing-mode");
        const info = {
            easy: { icon: "🌱", tag: "Thư giãn", desc: "Màn dọc 9:16", lives: 5, hints: 5 },
            medium: { icon: "⚡", tag: "Thử thách", desc: "Lưới trung bình", lives: 3, hints: 3 },
            hard: { icon: "🔥", tag: "Cao thủ", desc: "Toàn màn hình", lives: 1, hints: 1 },
        };
        show(
            `<h2>Chọn độ khó</h2><p>${initial ? "Chọn chế độ để bắt đầu chơi." : "Đổi chế độ sẽ bắt đầu lại màn hiện tại."}</p><div class="mode-options">${Object.entries(modeNames)
                .map(
                    ([k, v]) =>
                        `<button type="button" data-choice="${k}" class="mode-card ${mode === k ? "selected" : ""}"><span class="mc-icon">${info[k].icon}</span><span class="mc-body"><span class="mc-title">${v}<em>${info[k].tag}</em></span><span class="mc-desc">${info[k].desc}</span><span class="mc-chips"><i>❤ ${info[k].lives} mạng</i><i>🔍 ${info[k].hints} gợi ý</i></span></span>${mode === k ? '<span class="mc-check">✓</span>' : ""}</button>`,
                )
                .join("")}</div><button id="close" aria-label="Đóng" title="Đóng">✕</button>`,
        );
        $("modalContent")
            .querySelectorAll("button[data-choice]")
            .forEach(
                (b) =>
                    (b.onclick = () => {
                        mode = b.dataset.choice;
                        document.body.classList.remove("choosing-mode");
                        start(initial ? 1 : Math.min(level, unlockedUpTo(mode)));
                    }),
            );
        $("close").onclick = () => $("modal").close();
    }
    $("mode").onclick = () => chooseMode();
    async function goHome() {
        if (busy || disposed) return;
        try {
            ({ player } = await request(undefined, "/api/player", "GET"));
        } catch {}
        if (disposed) return;
        inHome = true;
        clearUrl();
        if ($("modal").open) $("modal").close();
        document.body.classList.add("choosing-mode");
        player ? home() : login();
    }
    function openLevels() {
        const cleared = new Set(player?.cleared?.[mode] ?? []);
        const open = unlockedUpTo(mode);
        show(
            `<h2>Chọn màn chơi</h2><p>Chế độ ${modeNames[mode]} · đã hoàn thành ${cleared.size}/${MAX_LEVEL} màn · mở tới Level ${open}.</p><p id="jumpMsg" class="jump-msg"></p><form id="jumpForm"><input id="jumpLevel" type="number" min="1" max="400" required placeholder="Nhập số màn" aria-label="Số màn"><button type="submit">Chơi ngay</button></form><div class="level-grid">${Array.from({ length: MAX_LEVEL }, (_, i) => (i + 1 > open ? `<button data-level="${i + 1}" class="locked" disabled aria-label="Level ${i + 1} chưa mở khóa">🔒</button>` : `<button data-level="${i + 1}" class="${level === i + 1 ? "current" : ""}${cleared.has(i + 1) ? " done" : ""}">${i + 1}</button>`)).join("")}</div><button id="close" aria-label="Đóng" title="Đóng">✕</button>`,
        );
        $("jumpForm").onsubmit = (e) => {
            e.preventDefault();
            const n = Number($("jumpLevel").value);
            if (!Number.isInteger(n) || n < 1 || n > MAX_LEVEL) return;
            if (n > open) {
                $("jumpMsg").textContent = `Level ${n} chưa mở. Hãy hoàn thành Level ${open} trước.`;
                return;
            }
            start(n);
        };
        document
            .querySelectorAll("[data-level]:not(.locked)")
            .forEach((b) => (b.onclick = () => start(+b.dataset.level)));
        // scroll the list to the newest open level
        document.querySelector(`[data-level="${open}"]`)?.scrollIntoView?.({ block: "center" });
        $("close").onclick = () => $("modal").close();
    }
    $("levels").onclick = openLevels;
    document.addEventListener(
        "pointerdown",
        (e) => {
            const b = e.target.closest?.("button");
            if (b && !b.disabled && b.id !== "hint") sfx("tap");
        },
        { signal: controller.signal },
    );
    $("settings").onclick = () => {
        const inGame = !!session && !document.body.classList.contains("choosing-mode");
        show(
            '<h2>Cài đặt</h2>' +
                (inGame
                    ? '<div class="set-list"><button class="home-btn" id="setMode">🎚 Độ khó: ' + modeNames[mode] + '</button><button class="home-btn" id="setRank">🏆 Xếp hạng</button><button class="home-btn" id="setRestart">⟳ Chơi lại màn này</button><button class="home-btn" id="setHome">☰ Về menu chính</button></div>'
                    : "") +
                '<div class="set-mini"><button id="sound">' + (isMuted() ? "🔇 Âm thanh: Tắt" : "🔊 Âm thanh: Bật") + '</button><button id="theme">🌗 Giao diện sáng / tối</button><button id="lockHelp">🔒 Hướng dẫn khóa</button></div><p class="set-note">Chạm mũi tên để đưa nó ra khỏi bàn, tránh những mũi tên chắn đường. Ở màn có khóa, thu mũi tên vàng để lấy chìa mở cổng đỏ. Xóa hết mũi tên để qua màn.</p>' +
                '<button id="close" aria-label="Đóng" title="Đóng">✕</button>',
        );
        if (inGame) {
            $("setMode").onclick = () => chooseMode();
            $("setRank").onclick = () => showLeaderboard(mode, level);
            $("setRestart").onclick = () => start(level, { skipTutorial: true });
            $("setHome").onclick = goHome;
        }
        $("lockHelp").disabled = !board?.gates.length;
        $("lockHelp").onclick = showLockTutorial;
        $("sound").onclick = () => {
            setMuted(!isMuted());
            $("sound").textContent = isMuted() ? "🔇 Âm thanh: Tắt" : "🔊 Âm thanh: Bật";
            sfx("tap");
        };
        $("theme").onclick = () => {
            document.body.classList.toggle("dark");
            localStorage.setItem(
                "ae-dark",
                document.body.classList.contains("dark") ? "1" : "0",
            );
        };
        $("close").onclick = () => $("modal").close();
    };
    const cancel = (e) => {
        if (!session || busy || session.status !== "playing")
            e.preventDefault();
    };
    $("modal").addEventListener("cancel", cancel);
    if (localStorage.getItem("ae-dark") === "1")
        document.body.classList.add("dark");
    const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    function splash() {
        if ($("modal").open) $("modal").close();
        $("homeMenu").innerHTML = '<button class="home-btn play" id="homePlay"><span class="play-ico"></span>Chơi</button>';
        $("homePlay").onclick = () => (player ? home() : login());
    }
    function login(msg = "") {
        if ($("modal").open) $("modal").close();
        $("homeMenu").innerHTML = `<p class="home-hello">Nhập tên của bạn</p><p class="home-sub" id="loginMsg">${esc(msg) || "Tên dùng để lưu tiến trình và bảng xếp hạng."}</p><form id="loginForm" class="home-form"><input id="playerName" maxlength="20" minlength="2" required autocomplete="nickname" placeholder="Tên người chơi"><button class="home-btn play" type="submit">Vào chơi</button></form>`;
        $("playerName").focus();
        $("loginForm").onsubmit = async (e) => {
            e.preventDefault();
            try {
                ({ player } = await request({ action: "login", name: $("playerName").value }, "/api/player"));
                pending ? enter(pending) : home();
            } catch (err) {
                $("loginMsg").textContent = err.message;
            }
        };
    }
    function resumeLevel() {
        const last = player.last;
        if (!last) return 1;
        const done = player.progress?.[last.mode] || 0;
        return Math.min(MAX_LEVEL, last.level <= done ? last.level + 1 : last.level);
    }
    async function resumeGame() {
        if (busy || disposed) return;
        resetMoves();
        busy = true;
        const token = ++generation;
        mode = player.saved.mode;
        document.body.dataset.mode = mode;
        document.body.classList.remove("choosing-mode");
        $("mode").textContent = modeNames[mode];
        if ($("modal").open) $("modal").close();
        say("Đang khôi phục tiến trình…");
        try {
            const { state } = await request({ action: "resume" });
            if (disposed || token !== generation) return;
            adopt(state);
            localStorage.setItem("ae-mode", mode);
            draw();
            busy = false;
            update();
            say("Đã khôi phục tiến trình đang chơi.");
        } catch (e) {
            if (disposed) return;
            busy = false;
            if (e.status === 401) {
                player = null;
                document.body.classList.add("choosing-mode");
                return login("Phiên người chơi đã hết, hãy nhập lại tên.");
            }
            start(player.saved.level, { skipTutorial: true });
        }
    }
    function home() {
        if ($("modal").open) $("modal").close();
        const last = player.last,
            saved = player.saved,
            menu = $("homeMenu");
        const where = saved || last;
        const sub = saved
            ? `Đang chơi dở: ${modeNames[saved.mode]} · Level ${saved.level}`
            : last
              ? `Tiếp theo: ${modeNames[last.mode]} · Level ${resumeLevel()}`
              : "Sẵn sàng cho hành trình đầu tiên?";
        menu.innerHTML = `<p class="home-hello">Chào, <b>${esc(player.name)}</b>!</p><p class="home-sub">${esc(sub)}</p>${where ? '<button class="home-btn primary" id="homeResume">▶ Tiếp tục</button>' : ""}<button class="home-btn${where ? "" : " primary"}" id="homeNew">✦ Chơi mới</button><button class="home-btn" id="homeRank">🏆 Xếp hạng</button><button class="home-btn" id="homeSettings">⚙ Cài đặt</button><button class="home-link" id="switchUser">Đổi người chơi</button>`;
        if (where)
            $("homeResume").onclick = saved
                ? resumeGame
                : () => {
                      mode = last.mode;
                      document.body.classList.remove("choosing-mode");
                      start(resumeLevel());
                  };
        $("homeNew").onclick = () => chooseMode(true);
        $("homeRank").onclick = () => showLeaderboard(where?.mode || mode, saved ? saved.level : last ? resumeLevel() : 1);
        $("homeSettings").onclick = () => $("settings").click();
        $("switchUser").onclick = async () => {
            try {
                await request({ action: "logout" }, "/api/player");
            } catch {}
            player = null;
            menu.innerHTML = "";
            login();
        };
    }
    // Leaderboard: no submit button; the list reloads automatically when mode or level changes.
    function showLeaderboard(m, l) {
        show(
            `<h2>Xếp hạng</h2><div id="rankForm"><select id="rankMode">${Object.entries(modeNames).map(([k, v]) => `<option value="${k}" ${k === m ? "selected" : ""}>${v}</option>`).join("")}</select> <input id="rankLevel" type="number" min="1" max="${MAX_LEVEL}" value="${l}" style="width:80px" inputmode="numeric" aria-label="Level"></div><p id="rankTitle"></p><div id="rankRows"></div><button id="close" aria-label="Đóng" title="Đóng">✕</button>`,
        );
        let seq = 0,
            timer = 0;
        async function load() {
            const m2 = $("rankMode").value,
                n = Number($("rankLevel").value);
            if (!Number.isInteger(n) || n < 1 || n > MAX_LEVEL) {
                $("rankTitle").textContent = `Nhập level từ 1 đến ${MAX_LEVEL}`;
                $("rankRows").innerHTML = "";
                return;
            }
            const mine = ++seq;
            $("rankTitle").textContent = `${modeNames[m2]} · Level ${n}`;
            let rows;
            try {
                const { scores } = await request(undefined, `/api/leaderboard?mode=${m2}&level=${n}`, "GET");
                rows = scores.length
                    ? `<ol style="text-align:left;padding-left:28px;line-height:1.8">${scores.map((r) => `<li>${esc(r.name)} — <b>${fmt(r.timeMs)}</b></li>`).join("")}</ol>`
                    : "<p>Chưa có ai hoàn thành màn này.</p>";
            } catch (e) {
                if (disposed) return;
                rows = `<p>${esc(e.message)}</p>`;
            }
            if (mine === seq && $("rankRows")) $("rankRows").innerHTML = rows;
        }
        $("rankMode").onchange = load;
        $("rankLevel").oninput = () => {
            clearTimeout(timer);
            timer = setTimeout(load, 300);
        };
        $("close").onclick = () => $("modal").close();
        load();
    }
    $("rank").onclick = () => showLeaderboard(mode, level);
    async function boot() {
        document.body.classList.add("choosing-mode");
        try {
            ({ player } = await request(undefined, "/api/player", "GET"));
        } catch (e) {
            return show(`<h2>Không kết nối được</h2><p>${esc(e.message)}</p><button class="primary" onclick="location.reload()">Tải lại</button>`);
        }
        const target = urlTarget();
        if (target && player) return enter(target);
        pending = target;
        splash();
    }
    boot();

    return () => {
        if (disposed) return;
        disposed = true;
        clearInterval(timer);
        generation++;
        controller.abort();
        $("modal").removeEventListener("cancel", cancel);
        if ($("modal").open) $("modal").close();
        for (const id of ["hint", "mode", "levels", "settings", "rank", "level"])
            $(id).onclick = null;
        document.body.classList.remove("choosing-mode", "dark");
    };
}
