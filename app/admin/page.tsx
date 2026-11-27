"use client";
import { useCallback, useEffect, useState } from "react";

type Row = { from: number; to: number; seconds: number };
type Limits = Record<"easy" | "medium" | "hard", Row[]>;
type Mode = keyof Limits;
type Saved = { mode: Mode; level: number } | null;
type PlayerRow = {
    name: string;
    nameKey: string;
    progress: Partial<Record<Mode, number>>;
    last: { mode: Mode; level: number } | null;
    saved: Saved;
    createdAt: string | number | null;
    lastActive: string | number | null;
    wins: number;
    best: number | null;
};
type Score = { mode: Mode; level: number; timeMs: number; mistakes: number; at: string | number };
type Stats = { players: number; scores: number; saved: number };

const MODES: readonly [Mode, string][] = [
    ["easy", "Dễ"],
    ["medium", "Vừa"],
    ["hard", "Khó"],
];
const modeName = (m: Mode) => MODES.find((x) => x[0] === m)?.[1] ?? m;
const fmt = (ms: number) => {
    const t = Math.floor(ms / 1000);
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};
const when = (v: string | number | null) =>
    v ? new Date(v).toLocaleString("vi-VN") : "—";

async function api(body: unknown) {
    const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok)
        throw Object.assign(new Error(data.error), { status: res.status });
    return data;
}

export default function AdminPage() {
    const [authed, setAuthed] = useState<boolean | null>(null);
    const [tab, setTab] = useState<"overview" | "players" | "limits">("overview");
    const [password, setPassword] = useState("");
    const [msg, setMsg] = useState("");
    const [storage, setStorage] = useState("");
    const [stats, setStats] = useState<Stats | null>(null);
    const [limits, setLimits] = useState<Limits | null>(null);
    const [players, setPlayers] = useState<PlayerRow[]>([]);
    const [search, setSearch] = useState("");
    const [selected, setSelected] = useState<{ player: PlayerRow; scores: Score[] } | null>(null);

    const boot = useCallback(async () => {
        try {
            const [o, l] = await Promise.all([api({ action: "overview" }), api({ action: "get" })]);
            setStats(o.stats);
            setStorage(o.storage);
            setLimits(l.limits);
            setAuthed(true);
        } catch (e) {
            setAuthed(false);
            if ((e as { status?: number }).status !== 401) setMsg((e as Error).message);
        }
    }, []);
    useEffect(() => {
        boot();
    }, [boot]);

    const loadPlayers = useCallback(async (q: string) => {
        try {
            setPlayers((await api({ action: "players", search: q })).players);
        } catch (e) {
            setMsg((e as Error).message);
        }
    }, []);
    useEffect(() => {
        if (authed && tab === "players") {
            const t = setTimeout(() => loadPlayers(search), 250);
            return () => clearTimeout(t);
        }
    }, [authed, tab, search, loadPlayers]);

    async function login(e: React.FormEvent) {
        e.preventDefault();
        setMsg("");
        try {
            await api({ action: "login", password });
            setPassword("");
            await boot();
        } catch (err) {
            setMsg((err as Error).message);
        }
    }
    async function openPlayer(nameKey: string) {
        try {
            setSelected(await api({ action: "player", nameKey }));
        } catch (e) {
            setMsg((e as Error).message);
        }
    }
    async function save() {
        setMsg("");
        try {
            const d = await api({ action: "set", limits });
            setLimits(d.limits);
            setMsg("Đã lưu. Áp dụng cho các màn bắt đầu từ bây giờ.");
        } catch (err) {
            setMsg((err as Error).message);
        }
    }
    function edit(mode: Mode, i: number, key: keyof Row, v: string) {
        setLimits((cur) =>
            cur && {
                ...cur,
                [mode]: cur[mode].map((r, j) => (j === i ? { ...r, [key]: Math.trunc(Number(v)) || 0 } : r)),
            },
        );
    }
    const add = (mode: Mode) =>
        setLimits((cur) => cur && { ...cur, [mode]: [...cur[mode], { from: 1, to: 400, seconds: 0 }] });
    const del = (mode: Mode, i: number) =>
        setLimits((cur) => cur && { ...cur, [mode]: cur[mode].filter((_, j) => j !== i) });

    if (authed === null) return <div className="adm"><main className="adm-main">Đang tải…</main></div>;
    if (!authed)
        return (
            <div className="adm">
                <form className="adm-login" onSubmit={login}>
                    <h1>Admin</h1>
                    <span className="adm-sub">Arrow Escape</span>
                    <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mật khẩu admin"
                        autoComplete="current-password"
                    />
                    <button className="primary" type="submit">Đăng nhập</button>
                    <p role="alert" className="adm-msg">{msg}</p>
                </form>
            </div>
        );

    const nav: [typeof tab, string, string][] = [
        ["overview", "📊", "Tổng quan"],
        ["players", "👥", "Người chơi"],
        ["limits", "⏱", "Giới hạn thời gian"],
    ];
    return (
        <div className="adm">
            <aside className="adm-side">
                <div className="adm-brand">
                    ARROW ESCAPE<small>ADMIN</small>
                </div>
                {nav.map(([id, icon, label]) => (
                    <button key={id} className={`adm-nav ${tab === id ? "active" : ""}`} onClick={() => { setTab(id); setMsg(""); if (id === "overview") boot(); }}>
                        <span>{icon}</span>
                        {label}
                    </button>
                ))}
                <div className="adm-grow" />
                <button
                    className="adm-nav"
                    onClick={async () => {
                        await api({ action: "logout" }).catch(() => {});
                        setAuthed(false);
                    }}
                >
                    <span>⎋</span>Đăng xuất
                </button>
            </aside>
            <main className="adm-main">
                {tab === "overview" && (
                    <>
                        <h1>Tổng quan</h1>
                        <p className="adm-sub">
                            Lưu trữ: <b>{storage}</b>
                            {storage === "memory" && " — chưa đặt MONGODB_URI, dữ liệu mất khi restart"}
                        </p>
                        <div className="adm-stats">
                            <div className="adm-stat"><span>Người chơi</span><b>{stats?.players ?? 0}</b></div>
                            <div className="adm-stat"><span>Lượt hoàn thành</span><b>{stats?.scores ?? 0}</b></div>
                            <div className="adm-stat"><span>Đang chơi dở</span><b>{stats?.saved ?? 0}</b></div>
                        </div>
                    </>
                )}
                {tab === "players" && (
                    <>
                        <h1>Người chơi</h1>
                        <p className="adm-sub">Chọn một người chơi để xem chi tiết (tối đa 200, mới hoạt động nhất ở trên).</p>
                        <div className="adm-card">
                            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm theo tên…" style={{ width: "100%", maxWidth: 320 }} />
                        </div>
                        <div className="adm-split">
                            <div className="adm-card adm-wrap">
                                <table className="adm-table">
                                    <thead>
                                        <tr><th>Tên</th><th>Đã thắng</th><th>Đang chơi</th><th>Hoạt động</th></tr>
                                    </thead>
                                    <tbody>
                                        {players.map((p) => (
                                            <tr key={p.nameKey} className={`row ${selected?.player.nameKey === p.nameKey ? "sel" : ""}`} onClick={() => openPlayer(p.nameKey)}>
                                                <td><b>{p.name}</b></td>
                                                <td>{p.wins}</td>
                                                <td>{p.saved ? <span className="adm-chip ok">{modeName(p.saved.mode)} · L{p.saved.level}</span> : "—"}</td>
                                                <td>{when(p.lastActive)}</td>
                                            </tr>
                                        ))}
                                        {players.length === 0 && (
                                            <tr><td colSpan={4}>Chưa có người chơi.</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <div className="adm-card">
                                {!selected ? (
                                    <p className="adm-sub">Chưa chọn người chơi.</p>
                                ) : (
                                    <>
                                        <h2>{selected.player.name}</h2>
                                        <dl className="adm-kv">
                                            <dt>Tạo lúc</dt><dd>{when(selected.player.createdAt)}</dd>
                                            <dt>Hoạt động</dt><dd>{when(selected.player.lastActive)}</dd>
                                            <dt>Level cao nhất</dt>
                                            <dd>{MODES.map(([m, l]) => `${l}: ${selected.player.progress[m] ?? 0}`).join(" · ")}</dd>
                                            <dt>Gần nhất</dt>
                                            <dd>{selected.player.last ? `${modeName(selected.player.last.mode)} · Level ${selected.player.last.level}` : "—"}</dd>
                                            <dt>Đang chơi dở</dt>
                                            <dd>{selected.player.saved ? `${modeName(selected.player.saved.mode)} · Level ${selected.player.saved.level}` : "—"}</dd>
                                            <dt>Tổng màn thắng</dt><dd>{selected.player.wins}</dd>
                                        </dl>
                                        <h2>Thành tích</h2>
                                        <div className="adm-wrap">
                                            <table className="adm-table">
                                                <thead><tr><th>Mode</th><th>Level</th><th>Thời gian</th><th>Lỗi</th></tr></thead>
                                                <tbody>
                                                    {selected.scores.map((s, i) => (
                                                        <tr key={i}><td>{modeName(s.mode)}</td><td>{s.level}</td><td>{fmt(s.timeMs)}</td><td>{s.mistakes}</td></tr>
                                                    ))}
                                                    {selected.scores.length === 0 && <tr><td colSpan={4}>Chưa hoàn thành màn nào.</td></tr>}
                                                </tbody>
                                            </table>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    </>
                )}
                {tab === "limits" && limits && (
                    <>
                        <h1>Giới hạn thời gian</h1>
                        <p className="adm-sub">Mỗi dòng áp dụng cho khoảng level [từ, đến]; dòng sau ghi đè dòng trước. 0 giây = không giới hạn. Chỉ áp dụng cho màn bắt đầu sau khi lưu.</p>
                        {MODES.map(([mode, label]) => (
                            <section key={mode} className="adm-card">
                                <h2>{label}</h2>
                                {limits[mode].length === 0 && <p className="adm-sub">Không giới hạn (mặc định).</p>}
                                {limits[mode].map((r, i) => (
                                    <div key={i} className="adm-rule">
                                        Level
                                        <input type="number" min={1} max={400} value={r.from} onChange={(e) => edit(mode, i, "from", e.target.value)} />
                                        –
                                        <input type="number" min={1} max={400} value={r.to} onChange={(e) => edit(mode, i, "to", e.target.value)} />
                                        :
                                        <input type="number" min={0} max={86400} value={r.seconds} onChange={(e) => edit(mode, i, "seconds", e.target.value)} />
                                        giây
                                        <button className="danger" onClick={() => del(mode, i)}>Xóa</button>
                                    </div>
                                ))}
                                <button onClick={() => add(mode)}>+ Thêm dòng</button>
                            </section>
                        ))}
                        <button className="primary" onClick={save}>Lưu thay đổi</button>
                    </>
                )}
                <p role="status" className="adm-msg">{msg}</p>
            </main>
        </div>
    );
}
