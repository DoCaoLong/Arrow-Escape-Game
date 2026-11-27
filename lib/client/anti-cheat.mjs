// Optional heuristic deterrent, NOT an authorization or security boundary.
export function installDeterrent(onBlock) {
    let blocked = false,
        hits = 0,
        timer;
    const panel = document.getElementById("anti-cheat-screen");
    const game = document.querySelector(".game");
    const enabled =
        process.env.NEXT_PUBLIC_DEVTOOLS_GUARD !== "0" &&
        process.env.NODE_ENV === "production";
    function block() {
        if (blocked) return;
        blocked = true;
        onBlock();
        document.querySelector("dialog[open]")?.close();
        game.inert = true;
        panel.hidden = false;
        panel.querySelector("button").onclick = () => location.reload();
        if (history.length > 1) history.back();
    }
    function check(immediate = false) {
        if (
            blocked ||
            !enabled ||
            !matchMedia("(pointer:fine) and (hover:hover)").matches
        )
            return;
        const suspect =
            outerWidth > 0 &&
            outerHeight > 0 &&
            (outerWidth - innerWidth > 240 || outerHeight - innerHeight > 240);
        hits = suspect ? hits + 1 : 0;
        if (suspect && (immediate === true || hits >= 2)) block();
    }
    const key = (e) => {
        const k = e.key.toLowerCase();
        if (
            k === "f12" ||
            ((e.ctrlKey || e.metaKey) &&
                e.shiftKey &&
                ["i", "j", "c", "k"].includes(k)) ||
            (e.metaKey && e.altKey && ["i", "j", "c"].includes(k)) ||
            ((e.ctrlKey || e.metaKey) && k === "u")
        ) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    };
    const context = (e) => e.preventDefault();
    const page = () => check(true);
    if (enabled) {
        window.addEventListener("keydown", key, true);
        window.addEventListener("contextmenu", context, true);
        window.addEventListener("resize", check);
        window.addEventListener("pageshow", page);
        check(true);
        timer = setInterval(check, 350);
    }
    return {
        get blocked() {
            return blocked;
        },
        dispose() {
            clearInterval(timer);
            window.removeEventListener("keydown", key, true);
            window.removeEventListener("contextmenu", context, true);
            window.removeEventListener("resize", check);
            window.removeEventListener("pageshow", page);
            game.inert = false;
            panel.hidden = true;
        },
    };
}
