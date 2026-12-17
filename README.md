# TOUCH PANEL BUILDER

The TOUCH PANEL BUILDER (model number **M5204**, on each of its faces) lets you draw your own touch panel: pages of buttons, faders, knobs, meters, lamps and
selectors on a sheet of glass.

- The XTM shows it under **LOGIC → TOUCH PANEL BUILDER**.
- Each control is a block on the LOGIC canvas, as in Scratch: *when touch panel [SYSTEM MUTE] is pressed*.
- The Ward-Beck Audio Tap keeps the panel and runs the programs (`/api/touchpanel`, crate `wbs-touchpanel`). Thus a
  button works on each screen that shows the panel, and a program runs with the builder closed.
- The user asked for it (user, 2026-12-16: "I would like to create a module under the logic controller called Touch
  Panel Builder", "the buttons should become actions in the scratch"). The model is the Touch Panel Builder of APK:OS.

| Module | What it does |
|---|---|
| PAGES | The pages, five on each screen, and their wheel. EDIT. NEW and DEL (DEL asks first). FULL: the glass on the whole screen. |
| ADD | One key for each kind of control. COPY and DEL of the picked control. |
| The glass | The panel: 24 × 14 squares. EDIT off: the controls work. EDIT on: a drag moves a control, its corner changes its size, a click picks it. |
| CONTROL | The picked control: its name, how it acts, its range or its choices, what it drives, and TO LOGIC. |

## Make a button start an action

1. Push EDIT, then BUTTON. The new button is on the glass and it is the picked control.
2. Click the yellow screen NAME and type its name.
3. Push TO LOGIC. LOGIC opens, and the block *when touch panel [your button] is pressed* is on the open program.
4. Put blocks below it. All the blocks of the panel are in the palette, under TOUCH PANEL.
5. Set the program to SIMULATE to see what it would do, then to ARMED.

| Block | What it does |
|---|---|
| when touch panel … is pressed / is released / changes | Starts the blocks below it. Each press counts, also a very short one. |
| touch panel … | What the control shows now. |
| set touch panel … to … | Lights a button or a lamp, moves a fader, a knob or a meter, picks a choice. |

## Controls

- **MOMENTARY** is on while a hand holds it. **LATCH** changes at each press.
- **DRIVES**: a control can also drive a parameter of the Tap directly (a fader ON, a level), with no program. It then
  shows the live value of that parameter. LOGIC means that only programs use it.
- The keyboard: Tab goes from control to control. Space or Enter presses. The arrows move a fader or a knob. With EDIT
  on, the arrows move a control, Shift + arrows change its size, and Delete deletes it.
- A control keeps its id for ever (`button-3`). A new name or place does not break a program.

## API

```
GET  /api/touchpanel                {rev, page, pages: [{name, controls: [...]}], cols, rows, kinds}
GET  /api/touchpanel/values         {rev, page, by: {"button-1": false, "fader-2": -10}}
GET  /api/touchpanel/events?since=n {seq, events: [{seq, id, what: press | release | change, value}], values}
POST /api/touchpanel                {"press": {"id": "button-1", "down": true}} | {"set": {"id": "fader-2", "value": -10}}
                                    | {"page": 1} | {"new_page": "LIGHTS"} | {"name_page": {"page": 1, "name": "A"}} | {"delete_page": 1}
                                    | {"add": {"kind": "button", "x": 2, "y": 3}} | {"edit": {"id": "button-1", "label": "GO"}}
                                    | {"copy": "button-1"} | {"delete": "button-1"}
```

- The Tap keeps the panel in `touchpanel.json` beside its log.
- Each control that drives no other parameter is itself a parameter of the Tap, `touchpanel/<id>`. Thus IS-07, IS-12 and
  the API card have it too. The name, the range and the choices that they show are those from the start of the Tap (or
  from the time when the control was made).
