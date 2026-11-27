"use client";
import { useEffect } from "react";
import { mountGame } from "../lib/client/game.mjs";
import { installDeterrent } from "../lib/client/anti-cheat.mjs";
import { buildMaze, MAZE_W, MAZE_H, CELL_SIZE } from "./mazeBg";
const MAZE = buildMaze();
export default function Game() {
    useEffect(() => {
        let disposeGame: (() => void) | undefined;
        const guard = installDeterrent(() => disposeGame?.());
        if (!guard.blocked) disposeGame = mountGame();
        return () => {
            disposeGame?.();
            guard.dispose();
        };
    }, []);
    return (
        <>
            <div id="home" aria-label="Màn hình chính">
                <svg className="home-bg" viewBox={`0 0 ${MAZE_W * CELL_SIZE} ${MAZE_H * CELL_SIZE}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                    {MAZE.map((m, i) => (
                        <g key={i} stroke={m.color} fill={m.color}>
                            <path d={m.d} fill="none" />
                            <polygon points={m.head} stroke="none" />
                        </g>
                    ))}
                </svg>
                <div className="home-card">
                    <h2>Arrow<br />Escape</h2>
                    <p className="home-tag">Game giải đố mũi tên</p>
                    <div id="homeMenu" />
                </div>
            </div>
            <main className="game">
                <header>
                    <button id="levels" className="icon" aria-label="Chọn màn" title="Chọn màn">
                        ☰
                    </button>
                    <div className="heading">
                        <h1 id="level">Level 1</h1>
                    </div>
                    <div className="header-actions">
                        <button
                            id="rank"
                            className="mode-button rank-button"
                            aria-label="Bảng xếp hạng"
                        >
                            🏆 BXH
                        </button>
                        <button
                            id="mode"
                            className="mode-button"
                            aria-label="Chọn độ khó"
                        >
                            Dễ
                        </button>
                        
                        <button
                            id="settings"
                            className="icon"
                            aria-label="Cài đặt"
                        >
                            ⚙
                        </button>
                    </div>
                </header>
                <section className="status">
                    <div id="hearts" aria-label="Mạng" />
                    <div id="timer" aria-label="Thời gian" />
                    <div id="stars" aria-label="Sao" />
                </section>
                <div className="board-wrap">
                    <svg id="board" role="group" aria-label="Bàn chơi" />
                </div>
                <p id="message" aria-live="polite">
                    Chạm vào mũi tên để giải phóng chúng.
                </p>
                <footer>
                    <button id="zoomOut" className="zoom-btn" aria-label="Thu nhỏ" title="Thu nhỏ">－</button>
                    <button id="hint" className="tool hint" aria-label="Gợi ý" title="Gợi ý">
                        <svg viewBox="0 0 24 26" width="30" height="32" aria-hidden="true">
                            <g stroke="#7cc34a" strokeWidth="1.7" strokeLinecap="round">
                                <path d="M12 1v1.6M4.2 4.2l1.1 1.1M19.8 4.2l-1.1 1.1M1.6 11.2h1.6M20.8 11.2h1.6" />
                            </g>
                            <path d="M12 5.2a6.2 6.2 0 0 0-3.7 11.2c.6.5.9 1.2.9 2V19.4h5.6v-1c0-.8.3-1.5.9-2A6.2 6.2 0 0 0 12 5.2z" fill="#7cc34a" />
                            <path d="M10.4 9.2a3 3 0 0 0-2 2.4" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" fill="none" opacity=".75" />
                            <rect x="9.2" y="20.3" width="5.6" height="1.7" rx=".85" fill="#5b9a35" />
                            <rect x="10.1" y="22.6" width="3.8" height="1.6" rx=".8" fill="#5b9a35" />
                        </svg>
                        <b id="hintCount">1</b>
                    </button>
                    <button id="zoomIn" className="zoom-btn" aria-label="Phóng to" title="Phóng to">＋</button>
                    <button id="zoomReset" className="zoom-btn" aria-label="Đặt lại zoom" title="Đặt lại zoom" hidden>⤢</button>
                </footer>
                <small id="remaining" />
            </main>
            <dialog id="modal">
                <div id="modalContent" />
            </dialog>
            <div id="anti-cheat-screen" hidden>
                <section>
                    <h2>Vui lòng đóng công cụ nhà phát triển</h2>
                    <p>Đóng DevTools rồi tải lại trang để tiếp tục.</p>
                    <button id="anti-cheat-reload">Tải lại trang</button>
                </section>
            </div>
        </>
    );
}
