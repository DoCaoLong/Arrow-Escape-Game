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
                    <button id="hint" className="tool hint">
                        <span>🔍</span>
                        <b id="hintCount">1</b>Gợi ý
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
