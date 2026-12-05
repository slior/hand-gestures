# Implementation plan: Shaper demo (`apps/demo/shaper.html`)

Status: implemented (see [apps/demo/README.md](../apps/demo/README.md#shaper)).

Shaper is a third page of the demo app, next to the playground and the drawing app
([plan-demo.md](plan-demo.md)). The user picks a shape from a tool palette, places it on the
canvas, then moves, resizes, rotates, fills, erases and connects shapes, all with hand gestures. Like
the other pages it uses only the library's public API, imported by package name
([ADR-0002](adrs/0002-monorepo-npm-workspaces.md)), with Vite, vanilla TypeScript and
Canvas 2D ([ADR-0012](adrs/0012-demo-app-stack.md)). No ADR changes are needed.

## Interaction

The screen is the canvas. There is no zoom or pan of the view: two-hand pinch resizes and rotates
the selected shape instead. Positions come from the library in normalized camera coordinates and
map to screen pixels with the same 10% margin as the drawing app, so screen edges are
reachable.

### Tools

A vertical tool palette on the left. Each tool is a button; a pinch tap on a button selects
it (a mouse click too). The active tool is highlighted. Unlike the drawing app there is no
hover-to-press (dwell): all selection is by pinch tap, as asked.

| Tool                     | Pinch tap on the canvas                                              | Cursor    |
| ------------------------ | -------------------------------------------------------------------- | --------- |
| Select (default)         | On a shape: select it. On empty canvas: deselect.                    | Arrow     |
| Rectangle                | Place a rectangle centred on the cursor and select it                | Plus sign |
| Rounded rectangle        | Same, with rounded corners                                           | Plus sign |
| Circle                   | Same, a circle                                                       | Plus sign |
| Ellipse                  | Same, an ellipse                                                     | Plus sign |
| Fill                     | On a shape: fill it with the current fill color                      | Brush     |
| Eraser                   | On a shape: delete it and its connectors. On a connector: delete it. | Eraser    |
| Line                     | (pinch and drag, see Connectors)                                     | Plus sign |
| Arrow (one end)          | (pinch and drag)                                                     | Plus sign |
| Double arrow (both ends) | (pinch and drag)                                                     | Plus sign |

- With the Select tool, any pinch that starts on a shape selects it at once (a tap is not
  needed). Pinch taps use looser limits than the library defaults (600 ms, 0.05 movement),
  because a natural pinch with smoothing often takes longer than 300 ms.
- A shape tool stays active after placing, so several shapes can be placed in a row. Escape
  (or a pinch tap on Select) goes back to the Select tool.
- New shapes have a 2 px black border and no fill, a default size (rectangles 160×100 px,
  circle 120 px across, ellipse 180×110 px, corner radius 16 px), and go on top.
- Fill colors, shown as swatches under the Fill tool: light blue, light green, light red,
  light grey, light purple, light orange. A pinch tap on a swatch picks that color and
  activates the Fill tool. Filling a filled shape replaces its color.
- Save PNG is a button at the bottom of the palette. The PNG has a white background, the
  shapes and connectors, and no selection outline or cursors.

### Selected shape

The selected shape has a dashed blue outline. With the **Select tool** active and a shape
selected (in other tools these gestures do nothing):

- **Two-finger gesture (index and middle fingers held together) moves it.** The shape follows
  the movement of the two fingertips' centre from where the gesture started; the hand need
  not be over the shape. Fingers held together are detected with the same spread hysteresis
  as the drawing app's eraser (on below 0.3, off above 0.4, one `LowHysteresis` per hand);
  spread apart, nothing moves. Only the first hand that starts the gesture moves the shape,
  until that hand's `twofingerend`.
- **Two-hand pinch resizes and rotates it**, both at once, measured from `zoomstart` in screen
  pixels. The library gives no pinch points on zoom events, so they are read from each hand's
  finger features (thumb and index tip midpoint), as the drawing app's `pinchPoint` does;
  measuring from `zoomstart` also avoids a jump from the library's dead zone. Let `v0` be the
  vector between the two pinch points at `zoomstart` and `v` the current one.
  - **Rotation:** the shape turns by the change in the angle of `v` relative to `v0`. A turn
    under 5° counts as none, so a pure resize does not tilt the shape, and the result snaps to
    the nearest multiple of 90° when within 5° of it, so shapes can be put back straight.
  - **Resize, width and height separately:** `v0` and `v` (with the rotation taken out) are
    expressed in the shape's own axes, as it was at `zoomstart`. Width scales by the change
    along the shape's width axis, height by the change along its height axis. An axis whose
    starting distance is under 80 px keeps its size, so hands held level with an unrotated
    shape change only the width. A circle scales uniformly by the change in `|v|`, and its
    rotation is ignored (it looks the same).
  - Sizes are clamped to at least 20 px. The centre stays put.

Connectors attached to a shape follow it as it moves, resizes and rotates.

### Connectors

1. Select Line, Arrow or Double arrow.
2. Pinch on a shape and drag: once the pinch has moved more than 15 px, a rubber-band line
   runs from that shape to the cursor.
3. Release the pinch on another shape: the connector is created between the two shapes.
   - Arrow: one arrowhead, pointing at the second shape.
   - Double arrow: arrowheads at both ends.
   - A second connector between the same two shapes is allowed (it may point the other way).
4. Release on empty canvas or on the starting shape after a rubber band was shown: the line
   disappears and an error shows at the bottom of the screen ("A connector must end on
   another shape.").

A connector is drawn between the two shapes' borders along the line between their centres,
recomputed on every render, so it stays attached. Erasing a shape erases the connectors
attached to it, so a connector never exists on its own. If a pinch is cancelled (for example
it became a two-hand pinch), the rubber band disappears silently.

Pinches that never showed a rubber band are ignored, with no error: the library sends
`pinchstart` and `pinchend` before every `pinchtap`, so a quick tap, or a pinch tap on a
palette button, must not count as a failed connector. Pinches that start off the canvas
(palette, help, preview) are ignored, as in the drawing app. A pinch started on empty canvas
shows "Start the connector on a shape." once it has moved 15 px.

### Cursor

Every tracked hand has a cursor at all times, drawn on a separate canvas above everything.
All cursors are computed in the `frame` handler from each hand's finger features, plus the
app's own record of which hands are pinching (single or two-hand) or doing two fingers:

- at the fingertips' centre during the two-finger gesture,
- otherwise at the pinch point (thumb and index tip midpoint), pinching or not, so the cursor
  does not jump when the fingers close and shows where a pinch will land.

Its icon depends on the active tool: arrow (Select), plus sign (shape and connector tools),
brush (Fill, tinted with the current fill color), eraser (Eraser). While pinching, the icon
gets a small filled dot at its hotspot so the user sees the pinch registered. Icons are drawn
as `Path2D` paths, no image files.

### Keyboard and mouse

- Escape: back to the Select tool (and drops a connector being dragged).
- Cmd+Z (Ctrl+Z on other systems; either is accepted everywhere, as in the drawing app):
  undo. Undoable actions: place, move, resize/rotate, fill, erase (a shape with its
  connectors, or one connector), and creating a connector. A whole move or resize/rotate
  gesture is one step. Undo during a gesture first ends that gesture. Selecting a shape and
  changing tools are not undoable. If the undone action removes the selected shape, nothing
  is selected. The undo history holds the last 100 steps and is kept in memory only. A toast
  says "Undone" or "Nothing to undo".
- Cmd+Y (Ctrl+Y on other systems; either is accepted everywhere): redo the last undone step.
  Any new undoable action clears the redo history. A toast says "Redone" or "Nothing to
  redo". Undo and redo are keyboard only; there are no palette buttons for them.
- `H` toggles the help panel.
- The mouse works too: a click on a palette button presses it, a click on the canvas acts as
  a pinch tap, and with a connector tool a drag between shapes draws a connector. Moving and
  resizing need hands.
- Hand aiming is imprecise, so a tap or a connector end within 24 px of a shape counts as on
  it (`Diagram.shapeNear`). The eraser prefers a line under the point over a nearby shape.

### Messages

Every action shows a short message in a light blue box at the bottom centre, which stays for
1.5 s and then fades out over 1.2 s: picking a tool or fill color, placing a shape, selecting
or deselecting, filling, erasing (with the number of lines removed), a connector starting from
a shape and connecting to its target, a move or resize/rotate starting and ending, undo, redo,
and saving. Errors use the same place in red and stay 2.5 s. A new message replaces the
current one.

### Page layout

Same look as the drawing app: full-window canvas, tool palette on the left, help panel in the
lower left listing the gestures, mirrored camera preview with the debug overlay in the lower
right, toast at the bottom centre for errors and confirmations, Start camera button at the
top of the palette. The playground and drawing pages get a link to Shaper, and Shaper links
back.

## Code structure

Follows the drawing app: pure logic in small modules with unit tests, DOM and gesture wiring
in `main.ts`.

```
apps/demo/
  shaper.html
  src/shaper/
    model.ts      Shapes, connectors, selection, add/move/resize/rotate/fill/erase, hit
                  testing, undo and redo history (snapshots of shapes and connectors)
    geometry.ts   Border intersection for each shape type (rotated), resize and rotate math,
                  arrowheads
    tools.ts      Tool ids, cursor icon per tool, fill colors
    render.ts     Draws shapes, connectors, selection, rubber band, cursors on a 2D context
    main.ts       Elements, handler, gesture events, keyboard and mouse, render loop
    style.css
  test/
    shaper-model.test.ts
    shaper-geometry.test.ts
```

- `vite.config.ts`: add `shaper.html` as a third build input (and update its comment).
- The drawing app is not changed apart from a nav link. Shaper reuses `$`, `download` and
  `stamp` from `src/shared/dom.ts`, `LowHysteresis` from the library, and keeps its own small
  copies of `toScreenPx`, canvas fitting and toast (a few lines each).
- Model: `Shape { id, kind, x, y, w, h, angle, fill? }` with `x, y` the centre and `angle` in
  radians, and
  `Connector { id, from, to, kind: 'line' | 'arrow' | 'double' }`. Hit testing is topmost first; a point inside a
  shape (tested in the shape's own rotated frame) hits it, filled or not. A connector hits within 8 px of its segment.

## Gesture wiring

| Library event                           | Use                                                     |
| --------------------------------------- | ------------------------------------------------------- |
| `frame`                                 | Cursors for every hand                                  |
| `pinchtap`                              | Press a palette button, or apply the active tool        |
| `pinchstart` / `pinchmove` / `pinchend` | Connector drag (after 15 px); `cancelled` drops it      |
| `twofingerstart` / `move` / `end`       | Move the selected shape (Select tool, first hand)       |
| `zoomstart` / `zoom` / `zoomend`        | Resize and rotate the selected shape (Select tool)      |
| `handleave`                             | Remove that hand's cursor, drop its connector drag      |
| `statuschange`                          | Start/stop button, clear cursors and drags when stopped |

The handler options match the drawing app (`zoom: { deadzone: 0.03 }`).

## Steps

1. Model and geometry with unit tests: add, select, move, resize (per-axis in the shape's
   frame, circle, clamp), rotate (dead zone, snap), fill, erase with connector cascade, hit
   testing of rotated shapes, connector endpoints on each (rotated) shape's border,
   arrowheads, undo and redo of each action, redo cleared by a new action.
2. Page shell: `shaper.html`, styles, tool palette with swatches, help panel, toast, camera
   preview, Vite input, nav links between the three pages.
3. Rendering: shapes, fills, connectors with arrowheads, selection outline, rubber band, cursor
   icons; Save PNG.
4. Gesture wiring as in the table above, plus Escape, Cmd/Ctrl+Z, Cmd/Ctrl+Y, `H`, and mouse clicks.
5. README section for Shaper (gesture table) and status line in `plan-demo.md`.
6. Checks: typecheck, lint, unit tests, build, `build:dist`, and a manual camera test.

## Manual test

`npm run dev`, open `/shaper.html`, start the camera, then: place each shape kind; select one
and move it with two fingers, resize it with two hands (wide, tall, and a circle), rotate it with two hands and
straighten it again; fill shapes
with each color; connect two shapes with each connector tool and move a shape to see the
connector follow; release a connector on empty canvas to see the error; erase a connected
shape and see its connectors go; press Escape with a tool active; undo each kind of action and redo it; save a PNG.

## Additions beyond the request

Small things the request did not ask for, kept because they make the app usable: the eraser
also deletes a single connector; the selected shape has an outline; the cursor shows a dot
while pinching; `H` hides the help; rotation snaps to straight angles.

## Out of scope

Undo and redo buttons, text labels, multi-select, editing a connector's ends after it is made, and
saving or loading a diagram.
