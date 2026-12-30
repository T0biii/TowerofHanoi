# Tower of Hanoi Game

A modern, interactive implementation of the classic Tower of Hanoi puzzle game built with HTML, CSS, and JavaScript. Created with assistance from Trae AI.

Give it a try: https://towerofhanoi.t0biii.dev/ or https://t0biii.github.io/TowerofHanoi/

![The game with six disks in front of Ha Long Bay](og-image.jpg)

## Features

- Made for phones: tap a tower to lift a disk and tap again to place it, or drag it
- Fits any screen without scrolling, upright or sideways
- 3 to 8 disks
- Undo, and a hint that shows the best next move from any position
- Move counter, timer and your best result for each number of disks
- Night and day theme, sound effects with mute
- Can be added to the home screen and opens there without the browser bar
- Playable with a keyboard and a screen reader

## How to Play

1. **Objective**: Move all disks from the left tower to the right tower
2. **Rules**:
   - Only one disk can be moved at a time
   - A larger disk cannot be placed on top of a smaller disk
   - Only the top disk of any tower can be moved

| Key | Action |
| --- | --- |
| `1` `2` `3` | Lift from or place on the left, middle or right tower |
| `U` or `Ctrl`+`Z` | Undo |
| `H` | Hint |
| `Esc` | Put the lifted disk back |

## Development

Plain HTML, CSS and JavaScript with no build step. Serve the folder and open it:

```sh
python3 -m http.server
```

Settings and best results are kept in the browser's local storage. The only library is
[canvas-confetti](https://github.com/catdad/canvas-confetti), included in `dist/`.

## Minimum Moves Formula

The minimum number of moves required to solve the puzzle is: 2ⁿ - 1
where n is the number of disks.

- 3 disks: 7 moves
- 4 disks: 15 moves
- 5 disks: 31 moves
- 6 disks: 63 moves
- 7 disks: 127 moves
- 8 disks: 255 moves

## Credits

The game shows these under "Credits" at the bottom of the screen.

- Built by [T0biii](https://t0biii.dev) with assistance from Trae AI and Claude
- Fonts: [Lilita One](https://fonts.google.com/specimen/Lilita+One) and [Poppins](https://fonts.google.com/specimen/Poppins), both under the SIL Open Font License 1.1 (texts in `fonts/`)
- Sounds: [Mixkit](https://mixkit.co/free-sound-effects/), under the [Mixkit license](https://mixkit.co/license/)
- Confetti: [canvas-confetti](https://github.com/catdad/canvas-confetti) by Kiril Vatev, ISC License (text in `dist/`)
