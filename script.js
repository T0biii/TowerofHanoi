'use strict';

const $ = (id) => document.getElementById(id);
const TOWER_NAMES = ['Left', 'Middle', 'Right'];
const GOAL = 2;
const DISK_COLORS = ['#ffd23f', '#ff9a3c', '#f2553d', '#e0397c', '#9b4fd0', '#4c6fe0', '#1fa3c4', '#35b573'];
const DRAG_THRESHOLD = 8; // px a finger may wobble before a tap becomes a drag

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Storage can be blocked (private mode, strict settings); the game must still run.
const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* not saved */ } },
};

const minimumMoves = (diskCount) => 2 ** diskCount - 1;
const formatTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** First move of the shortest solution from any legal position. */
function nextBestMove(pegs, diskCount) {
    let goal = GOAL;
    let move = null;
    for (let size = diskCount; size > 0; size--) {
        const from = pegs.findIndex((peg) => peg.includes(size));
        if (from === goal) continue;
        move = { from, to: goal };
        goal = 3 - from - goal; // the smaller disks have to wait on the third tower
    }
    return move;
}

class TowerOfHanoi {
    constructor() {
        this.board = $('board');
        this.towers = [...document.querySelectorAll('.tower')];
        this.confetti = confetti.create($('confetti'), { resize: true, disableForReducedMotion: true });
        this.sounds = {
            drop: new Audio('sounds/mixkit-arrow-whoosh-1491.mp3'),
            win: new Audio('sounds/mixkit-achievement-bell-600.mp3'),
            restart: new Audio('sounds/mixkit-gore-video-game-blood-splash-263.mp3'),
        };

        const savedCount = Number(store.get('disks'));
        this.diskCount = savedCount >= 3 && savedCount <= 8 ? Math.floor(savedCount) : 3;

        this.setupSettings();
        this.setupControls();
        this.setupBoard();
        this.newGame();
        setInterval(() => this.tick(), 1000);
    }

    // ---------- Settings ----------

    setupSettings() {
        const themeButton = $('themeToggle');
        const applyTheme = (theme) => {
            document.documentElement.dataset.theme = theme;
            themeButton.setAttribute('aria-pressed', theme === 'dark');
            document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0b2f3a' : '#6cc5cf';
        };
        applyTheme(document.documentElement.dataset.theme);
        themeButton.addEventListener('click', () => {
            const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            applyTheme(theme);
            store.set('theme', theme);
        });

        const slider = $('volumeSlider');
        const savedVolume = store.get('volume');
        if (savedVolume !== null) slider.value = savedVolume;
        this.muted = store.get('muted') === 'true';
        const applyVolume = () => {
            $('muteButton').setAttribute('aria-pressed', this.muted);
            for (const sound of Object.values(this.sounds)) sound.volume = Number(slider.value);
        };
        applyVolume();
        $('muteButton').addEventListener('click', () => {
            this.muted = !this.muted;
            store.set('muted', this.muted);
            applyVolume();
        });
        slider.addEventListener('input', () => {
            this.muted = false;
            store.set('muted', false);
            store.set('volume', slider.value);
            applyVolume();
        });
    }

    playSound(name) {
        // iOS ignores .volume, so mute has to skip playback instead of setting it to 0.
        if (this.muted) return;
        const sound = this.sounds[name];
        sound.currentTime = 0;
        sound.play().catch(() => { /* blocked until the first tap */ });
    }

    // ---------- Input ----------

    setupControls() {
        $('levels').addEventListener('change', (e) => this.setLevel(Number(e.target.value)));
        $('undoBtn').addEventListener('click', () => this.undo());
        $('hintBtn').addEventListener('click', () => this.hint());
        $('resetBtn').addEventListener('click', () => this.restart());

        const dialog = $('winDialog');
        $('nextBtn').addEventListener('click', () => { this.setLevel(this.diskCount + 1); dialog.close(); });
        $('againBtn').addEventListener('click', () => dialog.close());
        $('confettiBtn').addEventListener('click', () => {
            const x = 0.2 + Math.random() * 0.6;
            this.confetti({ particleCount: 100, spread: 70, origin: { x, y: 0.7 }, angle: 120 - x * 60 });
        });
        dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
        // Also covers the Escape key and the Android back gesture.
        dialog.addEventListener('close', () => { if (this.won) this.restart(); });

        const credits = $('creditsDialog');
        $('creditsBtn').addEventListener('click', () => credits.showModal());
        credits.addEventListener('click', (e) => { if (e.target === credits) credits.close(); });

        document.addEventListener('keydown', (e) => {
            if (this.won || credits.open || e.altKey) return;
            const key = e.key.toLowerCase();
            if (e.ctrlKey || e.metaKey) {
                if (key === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
            } else if (key >= '1' && key <= '3' && key.length === 1) {
                this.tap(Number(key) - 1);
            } else if (key === 'u') {
                this.undo();
            } else if (key === 'h') {
                this.hint();
            } else if (key === 'escape') {
                this.putBack();
            }
        });
    }

    setupBoard() {
        const pegAt = (x) => {
            const box = this.board.getBoundingClientRect();
            return Math.max(0, Math.min(2, Math.floor(((x - box.left) / box.width) * 3)));
        };
        let pointer = null;
        let releasedAt = -Infinity;

        this.board.addEventListener('pointerdown', (e) => {
            if (pointer || e.button !== 0) return;
            pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, from: pegAt(e.clientX), dragging: false };
        });

        this.board.addEventListener('pointermove', (e) => {
            if (!pointer || e.pointerId !== pointer.id || this.won) return;
            const dx = e.clientX - pointer.x;
            const dy = e.clientY - pointer.y;
            if (!pointer.dragging) {
                if (Math.hypot(dx, dy) < DRAG_THRESHOLD || !this.pegs[pointer.from].length) return;
                if (this.held !== pointer.from) this.putBack();
                // Measured before lifting, so the disk stays under the finger.
                const disk = this.disks[this.pegs[pointer.from].at(-1)];
                const before = disk.getBoundingClientRect();
                this.held = pointer.from;
                this.render();
                disk.getAnimations().forEach((a) => a.cancel());
                const after = disk.getBoundingClientRect();
                Object.assign(pointer, { dragging: true, disk, offsetX: before.left - after.left, offsetY: before.top - after.top });
                this.board.setPointerCapture(e.pointerId);
            }
            pointer.disk.style.transform = `translate(${pointer.offsetX + dx}px, ${pointer.offsetY + dy}px)`;
            const over = pegAt(e.clientX);
            this.highlight(over !== pointer.from && this.canPlace(over) ? over : null);
        });

        const release = (e) => {
            if (!pointer || e.pointerId !== pointer.id) return;
            const { dragging, from } = pointer;
            pointer = null;
            releasedAt = e.timeStamp;
            if (!dragging) {
                if (e.type === 'pointerup' && pegAt(e.clientX) === from) this.tap(from);
                return;
            }
            if (this.held !== from) return; // the game was reset while dragging
            const to = pegAt(e.clientX);
            if (e.type === 'pointerup' && to !== from) this.place(to);
            if (this.held !== null) this.putBack();
        };
        window.addEventListener('pointerup', release);
        window.addEventListener('pointercancel', release);

        // Pointer taps are handled above, because browsers sometimes drop the click
        // after a drag. Clicks still come from the keyboard and screen readers.
        this.towers.forEach((tower, i) => tower.addEventListener('click', (e) => {
            if (e.detail > 0 && e.timeStamp - releasedAt < 500) return;
            this.tap(i);
        }));
        this.cancelDrag = () => { pointer = null; };
    }

    // ---------- Game ----------

    setLevel(diskCount) {
        this.diskCount = diskCount;
        store.set('disks', diskCount);
        this.newGame();
    }

    restart() {
        this.playSound('restart');
        this.newGame();
    }

    newGame() {
        clearTimeout(this.winTimer);
        this.cancelDrag();
        const n = this.diskCount;
        this.pegs = [Array.from({ length: n }, (_, i) => n - i), [], []];
        this.history = [];
        this.held = null;
        this.seconds = 0;
        this.usedHint = false;
        this.won = false;

        this.board.style.setProperty('--n', n);
        document.querySelector(`#levels input[value="${n}"]`).checked = true;
        this.disks = {};
        $('disks').replaceChildren(...this.pegs[0].map((size) => {
            const disk = document.createElement('div');
            disk.className = 'disk';
            // Widths run from 11% to 31.5% of the board; one tower is 33.3% wide.
            disk.style.setProperty('--w', 11 + (20.5 * (size - 1)) / (n - 1));
            disk.style.setProperty('--c', DISK_COLORS[size - 1]);
            this.disks[size] = disk;
            return disk;
        }));
        this.highlight(null);
        this.say('Tap a tower to lift its top disk, then tap where it should go. Or just drag it.');
        this.render(false);
    }

    canPlace(to) {
        if (this.held === null) return false;
        const target = this.pegs[to].at(-1);
        return target === undefined || this.pegs[this.held].at(-1) < target;
    }

    tap(i) {
        if (this.won) return;
        if (this.held === null) {
            if (!this.pegs[i].length) return;
            this.held = i;
            this.say('');
            this.render();
        } else if (this.held === i) {
            this.putBack();
        } else {
            this.place(i);
        }
    }

    place(to) {
        if (!this.canPlace(to)) {
            this.say('A larger disk can’t go on a smaller one.');
            navigator.vibrate?.(60);
            const size = this.pegs[this.held].at(-1);
            if (!reducedMotion.matches && !this.disks[size].style.transform) {
                this.disks[size].animate({ translate: ['0', '-8px', '8px', '-5px', '0'] }, 260);
            }
            return;
        }
        this.move(this.held, to);
        this.history.push([this.held, to]);
        this.held = null;
        this.say('');
        this.highlight(null);
        this.playSound('drop');
        navigator.vibrate?.(12);
        this.render();
        if (this.pegs[GOAL].length === this.diskCount) this.win();
    }

    move(from, to) { this.pegs[to].push(this.pegs[from].pop()); }

    putBack() {
        this.highlight(null);
        if (this.held === null) return;
        this.held = null;
        this.render();
    }

    undo() {
        if (this.won || !this.history.length) return;
        this.cancelDrag();
        this.held = null;
        const [from, to] = this.history.pop();
        this.move(to, from);
        this.highlight(null);
        this.say('');
        this.render();
    }

    hint() {
        if (this.won) return;
        this.cancelDrag();
        this.putBack();
        const { from, to } = nextBestMove(this.pegs, this.diskCount);
        this.usedHint = true;
        this.held = from;
        this.render();
        this.highlight(to);
        this.say(`Move this disk to the ${TOWER_NAMES[to].toLowerCase()} tower.`);
    }

    win() {
        this.won = true;
        const n = this.diskCount;
        const moves = this.history.length;
        const minimum = minimumMoves(n);
        const best = this.best();
        const isRecord = !this.usedHint && (best === null || moves < best);
        if (isRecord) store.set(`best-${n}`, moves);
        this.renderStats();

        let text = `${n} disks in ${moves} moves and ${formatTime(this.seconds)}. `;
        if (moves > minimum) text += `It can be done in ${minimum}.`;
        else text += 'That is the fewest moves possible.';
        if (this.usedHint) text += ' Games with hints don’t count as your best.';
        else if (isRecord && best !== null) text += ' New personal best!';
        $('winTitle').textContent = moves === minimum && !this.usedHint ? 'Perfect!' : 'Solved!';
        $('winMessage').textContent = text;
        $('nextBtn').hidden = n === 8;
        $('nextBtn').textContent = `Next: ${n + 1} disks`;

        this.winTimer = setTimeout(() => { // let the last disk land first
            this.playSound('win');
            $('winDialog').showModal();
            this.confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
            this.confetti({ particleCount: 50, angle: 60, spread: 55, origin: { x: 0 } });
            this.confetti({ particleCount: 50, angle: 120, spread: 55, origin: { x: 1 } });
        }, 500);
    }

    best() {
        const saved = Number(store.get(`best-${this.diskCount}`));
        return saved >= minimumMoves(this.diskCount) ? saved : null;
    }

    tick() {
        if (this.won || document.hidden || $('creditsDialog').open || !this.history.length) return;
        this.seconds++;
        $('time').textContent = formatTime(this.seconds);
    }

    // ---------- Drawing ----------

    say(text) { $('message').textContent = text; }

    highlight(peg) { this.towers.forEach((tower, i) => tower.classList.toggle('target', i === peg)); }

    renderStats() {
        $('moves').textContent = this.history.length;
        $('minimum').textContent = minimumMoves(this.diskCount);
        $('best').textContent = this.best() ?? '–';
        $('time').textContent = formatTime(this.seconds);
        $('undoBtn').disabled = !this.history.length;
    }

    render(animate = true) {
        this.renderStats();
        this.pegs.forEach((peg, p) => {
            peg.forEach((size, level) => {
                const held = this.held === p && level === peg.length - 1;
                this.moveDisk(this.disks[size], p, held ? this.diskCount + 0.9 : level, held, animate);
            });
            const top = peg.at(-1);
            this.towers[p].setAttribute('aria-label', `${TOWER_NAMES[p]} tower, ` +
                (top ? `${peg.length} ${peg.length === 1 ? 'disk' : 'disks'}, top disk is size ${top}` : 'empty') +
                (this.held === p ? ', lifted' : ''));
        });
    }

    /** Puts a disk in its new spot and animates it there: up, across, down. */
    moveDisk(disk, peg, level, held, animate) {
        const position = `${peg}/${level}`;
        if (disk.dataset.position === position && !disk.style.transform) return;
        const before = disk.getBoundingClientRect();
        disk.getAnimations().forEach((a) => a.cancel());
        disk.dataset.position = position;
        disk.style.transform = '';
        disk.style.setProperty('--peg', peg);
        disk.style.setProperty('--level', level);
        disk.classList.toggle('held', held);
        if (!animate || reducedMotion.matches) return;

        const after = disk.getBoundingClientRect();
        const dx = before.left - after.left;
        const dy = before.top - after.top;
        const frames = [{ transform: `translate(${dx}px, ${dy}px)` }];
        if (Math.abs(dx) > before.width / 4) {
            const above = this.board.getBoundingClientRect().bottom - after.height * (this.diskCount + 2.2) - after.top;
            const top = Math.min(dy, above);
            frames.push({ transform: `translate(${dx}px, ${top}px)`, offset: dy > top + 4 ? 0.3 : 0.01 });
            frames.push({ transform: `translate(0, ${top}px)`, offset: 0.65 });
        }
        frames.push({ transform: 'none' });
        disk.animate(frames, { duration: frames.length > 2 ? 340 : 170, easing: 'ease-out' });
    }
}

new TowerOfHanoi();
