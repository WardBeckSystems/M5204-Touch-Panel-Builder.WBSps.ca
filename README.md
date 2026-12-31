# TOUCH PANEL BUILDER

<!-- made:blocks -->
## Block diagrams

Solid lines: audio or data. Dotted lines: side chain or control. What each block does: [BLOCKS.md](BLOCKS.md).

### M5204 Touch Panel, Pages, Add, Control

```mermaid
flowchart LR
    M5204__hands(["GLASS"])
    M5204__editor(["EDITOR"])
    M5204__pages[("PAGES")]
    M5204__action["PRESS AND SET"]
    M5204__values[("OWN VALUES")]
    M5204__registry[("PARAMETER REGISTRY")]
    M5204__events>"EVENT LIST"]
    M5204__logic(["LOGIC READS"])
    M5204__poll(["FACE VALUES"])
    M5204__hands --> M5204__action
    M5204__action --> M5204__values
    M5204__action --> M5204__registry
    M5204__registry --> M5204__action
    M5204__action --> M5204__events
    M5204__values --> M5204__registry
    M5204__values --> M5204__poll
    M5204__events --> M5204__logic
    M5204__registry --> M5204__poll
    M5204__registry --> M5204__logic
    M5204__editor -.-> M5204__pages
    M5204__pages -.-> M5204__action
    M5204__registry -.-> M5204__events
```

<!-- /made:blocks -->

<!-- made:top -->
| Module | What it does | Live module | Archive document | Core code |
|---|---|---|---|---|
| **M5204 Touch Panel** | THE PANEL THAT YOU DRAW | [#touchpanel](https://xtm.wbsps.ca/#touchpanel) | new module | [wbs-touchpanel](https://github.com/WardBeckSystems/M5204-Touch-Panel-Builder.WBSps.ca/tree/main/rust/src) |
| **M5204 Touch Panel Pages** | THE PAGES OF THE TOUCH PANEL | [#touchpanel](https://xtm.wbsps.ca/#touchpanel) | new module | [wbs-touchpanel](https://github.com/WardBeckSystems/M5204-Touch-Panel-Builder.WBSps.ca/tree/main/rust/src) |
| **M5204 Touch Panel Add** | ADDS A CONTROL TO THE PAGE | [#touchpanel](https://xtm.wbsps.ca/#touchpanel) | new module | [wbs-touchpanel](https://github.com/WardBeckSystems/M5204-Touch-Panel-Builder.WBSps.ca/tree/main/rust/src) |
| **M5204 Touch Panel Control** | WHAT THE PICKED CONTROL DOES | [#touchpanel](https://xtm.wbsps.ca/#touchpanel) | new module | [wbs-touchpanel](https://github.com/WardBeckSystems/M5204-Touch-Panel-Builder.WBSps.ca/tree/main/rust/src) |
<!-- /made:top -->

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

## Manual

<!-- made:manual -->
The same manual is in the console: put the pointer on the module and press **?**.

- M5204 Touch Panel
- M5204 Touch Panel Pages
- M5204 Touch Panel Add
- M5204 Touch Panel Control

### M5204 Touch Panel

#### What it is for

The glass is a panel that you draw yourself, with buttons, faders, knobs, meters, lamps and selectors. Use it to give an operator only the controls that the job needs.

#### How it works

The panel has 24 squares across and 14 down. With EDIT off the controls work. With EDIT on you move them and change their size. A control can start a LOGIC program, work a control of the Audio Tap, or do both. The Tap keeps the panel, so each screen that shows it has the same state.

#### On the face

| No. | Control | What it does |
|---|---|---|
| 1 | **The glass** | Shows the controls of the page. With EDIT on, drag a control to move it, drag its corner to change its size, and click it to pick it. |
| 2 | **Buttons** | On the glass, where you put them. Are green while they are on. MOMENTARY is on while you hold it. LATCH changes at each push. |
| 3 | **Faders and knobs** | On the glass, where you put them. Set a value in their own range. The screen on the control shows the value. |
| 4 | **Meters and lamps** | On the glass, where you put them. Show a value or a state. You cannot move them. |
| 5 | **Selectors** | On the glass, where you put them. Open a list of choices when you click them. |

#### How to arrange the controls

1. Push EDIT at PAGES.
2. Drag each control to its place.
3. Drag the corner of a control to make it larger.
4. Push EDIT again.

**Result:** The controls stay where you put them, and they work.

#### How to use the panel on a full screen

1. Go to the page that you need.
2. Push FULL at PAGES.
3. Touch the controls on the glass.
4. Push Escape to go back.

**Result:** The glass uses the whole screen, with nothing else to touch.

#### If something is wrong

| What you see or hear | Why | What to do |
|---|---|---|
| A control moves when you touch it, and it does not work. | EDIT is on. | Push EDIT at PAGES to turn it off. |
| A button lights, but nothing occurs. | It drives nothing, and no LOGIC program uses it. | Pick it with EDIT on, and set DRIVES or push TO LOGIC. |
| The glass shows NO TAP. | The Audio Tap does not run, and the panel is in the Tap. | Start the Ward-Beck Audio Tap on this computer. |

#### Good to know

- The first panel is an example, with controls such as MASTER VOL, SYSTEM MUTE and ON AIR.
- On a keyboard, Tab goes to the next control, Space pushes a button, and the arrows move a fader or a knob.

### M5204 Touch Panel Pages

#### What it is for

This module selects the page of the touch panel and turns the edit mode on. Start here when you want to use or change the panel.

#### How it works

A panel can have 32 pages. The page is the same on all the screens that show this panel, because the Audio Tap keeps it. EDIT belongs to this screen only: another person can use the panel while you change it.

#### On the face

| No. | Control | What it does |
|---|---|---|
| 1 | **Page list** | Shows five pages, the open one in green. Click a page to open it. With EDIT on, a click on the green name lets you write a new one, 16 characters at most. |
| 2 | **Wheel** | Goes to the next or the previous page, one page for each detent. |
| 3 | **EDIT** | Changes between use and edit. |
| 4 | **NEW** | Adds an empty page. It works with EDIT on. |
| 5 | **DEL** | Deletes the page. It asks you first, and works with EDIT on when there are two pages or more. |
| 6 | **FULL** | Shows the glass on the whole screen. Escape ends it. |

#### How to make a new page

1. Push EDIT.
2. Push NEW.
3. Open the new page in the list.
4. Click its green name and write a name.
5. Add the controls with the ADD module.
6. Push EDIT to finish.

**Result:** The page is in the list and ready for use.

#### How to delete a page

1. Open the page.
2. Push EDIT.
3. Push DEL.
4. Pick DELETE with the name of the page.

**Result:** The page and all its controls are gone.

#### If something is wrong

| What you see or hear | Why | What to do |
|---|---|---|
| NEW and DEL are grey. | EDIT is off. | Push EDIT. |
| DEL stays grey with EDIT on. | The panel has only one page. | Make another page first. |
| The page changes while you work. | Somebody opened another page on a different screen. | Agree on the page: all the screens show the same one. |

### M5204 Touch Panel Add

#### What it is for

This module puts a new control on the open page of the touch panel. It also copies or deletes the control that you picked.

#### How it works

Each key of ADD makes one kind of control near the top left corner of the glass and picks it for you. You then drag it to its place and set it at the CONTROL module. The keys work only while EDIT is on. A page can have 128 controls.

#### On the face

| No. | Control | What it does |
|---|---|---|
| 1 | **BUTTON** | Adds a button. It starts as MOMENTARY. |
| 2 | **FADER** | Adds a fader with a range from −60 to +10 dB. |
| 3 | **KNOB** | Adds a knob with a range from −60 to +10 dB. |
| 4 | **METER** | Adds a meter with a range from −60 to 0 dB. |
| 5 | **LAMP** | Adds a lamp. |
| 6 | **SELECTOR** | Adds a selector with the choices A, B and C. |
| 7 | **COPY** | Makes a second control like the picked one. |
| 8 | **DEL** | Deletes the picked control at once. |

#### How to add a mute button

1. Push EDIT at PAGES.
2. Push BUTTON.
3. Drag the new button to its place.
4. Write its name at NAME.
5. Push LATCH at ACTS.

**Result:** The button has its name and stays on until you push it again.

#### How to make a row of equal faders

1. Click a fader on the glass.
2. Push COPY.
3. Drag the copy beside the first one.
4. Do this again for each fader that you need.

**Result:** The faders have the same size and range.

#### If something is wrong

| What you see or hear | Why | What to do |
|---|---|---|
| All keys are grey. | EDIT is off, or the Audio Tap does not run. | Push EDIT at PAGES, or start the Tap. |
| COPY and DEL are grey, and the ADD keys are not. | No control is picked. | Click a control on the glass. |
| The new control is on top of another one. | Each new control starts at the same place. | Drag it to a free place. |

### M5204 Touch Panel Control

#### What it is for

This module sets what the picked control of the touch panel does. Use it after you add a control: give it a name, a range and a function.

#### How it works

The module is empty until EDIT is on and you click a control on the glass. It then shows only the settings that this kind of control has. DRIVES connects it to a control of the Audio Tap. LOGIC at DRIVES means that only a LOGIC program uses it.

#### On the face

| No. | Control | What it does |
|---|---|---|
| 1 | **Screen** | Tells you what to do next: EDIT, or PICK ONE when EDIT is on. |
| 2 | **NAME** | With EDIT on and a control picked on the glass. Holds the name of the control, 16 characters at most. Click it to write. LOGIC programs still work after a new name. |
| 3 | **ACTS** | With EDIT on and a control picked on the glass. Sets a button to MOMENTARY (on while you hold it) or LATCH (changes at each push). |
| 4 | **MAX, MIN, UNIT** | With EDIT on and a control picked on the glass. Set the range and the unit of a fader, a knob or a meter that drives no control of the Tap. |
| 5 | **CHOICES** | With EDIT on and a control picked on the glass. Holds the choices of a selector, with commas between them. |
| 6 | **DRIVES** | With EDIT on and a control picked on the glass. Selects the control of the Tap that this one works: the module first, then the control. The range comes with it. |
| 7 | **TO LOGIC** | With EDIT on and a control picked on the glass. Puts the control as a block on the LOGIC canvas. |

#### How to make a fader control a console channel

1. Push EDIT at PAGES.
2. Click the fader on the glass.
3. Click the DRIVES screen.
4. Pick the module of the console, then the level of the channel.
5. Push EDIT to finish.

**Result:** The fader on the glass and the fader of the console move together.

#### How to start a LOGIC program with a button

1. Push EDIT and click the button.
2. Push TO LOGIC.
3. Add the blocks that the button must start.

**Result:** The program starts each time that somebody pushes the button.

#### If something is wrong

| What you see or hear | Why | What to do |
|---|---|---|
| The module shows only EDIT. | The edit mode is off. | Push EDIT at PAGES. |
| MAX and MIN do not show for a fader. | The fader drives a control of the Tap and uses the range of that control. | Set DRIVES to LOGIC ONLY when you want your own range. |
| The control that you need is not in the DRIVES list. | The list shows only controls of the same kind, such as switches for a button. | Use a fader or a knob for a number, and a selector for a list. |
<!-- /made:manual -->

## Front

<!-- made:front -->
<img src="docs/front.png" alt="The front of the M5204 Touch Panel" width="560">
<img src="docs/front-m5204-pages.png" alt="The front of the M5204 Touch Panel Pages" height="420">
<img src="docs/front-m5204-add.png" alt="The front of the M5204 Touch Panel Add" height="420">
<img src="docs/front-m5204-control.png" alt="The front of the M5204 Touch Panel Control" height="420">
<!-- /made:front -->

## In its bucket

<!-- made:bucket -->
<img src="docs/bucket.png" alt="The whole bucket: TOUCHPANEL in the XTM" width="100%">
<!-- /made:bucket -->

## Its board

<!-- made:board -->
Hold the model number M5204 for 0.6 s: the board opens.

<img src="docs/pcb.png" alt="The board: IN, GUIDE, CIRCUIT, SETTINGS, OUT" width="100%">
<!-- /made:board -->

## How to use

<!-- made:use -->
Open the XTM at [#touchpanel](https://xtm.wbsps.ca/#touchpanel). The [Ward-Beck Audio Tap](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap) must run on the same computer.

**M5204 Touch Panel**

1. PUSH EDIT at PAGES.
2. HOLD a control and drag it.
3. HOLD its corner to change its size.
4. PUSH EDIT again to use the panel.
5. PUSH a button on the glass.
6. WATCH it light green.

**M5204 Touch Panel Pages**

1. TURN the wheel to pick a page.
2. PUSH EDIT to change the panel.
3. PUSH NEW for an empty page.
4. PUSH EDIT again to use the panel.
5. PUSH FULL.
6. WATCH the glass fill the screen.

**M5204 Touch Panel Add**

1. PUSH EDIT at PAGES.
2. PUSH BUTTON, or another kind.
3. WATCH the new control on the glass.
4. PUSH COPY for one more like it.
5. WATCH the copy beside it.

**M5204 Touch Panel Control**

1. PUSH EDIT at PAGES.
2. PICK a control on the glass.
3. PUSH the NAME screen to rename it.
4. PICK what it moves at DRIVES.
5. PUSH TO LOGIC to write its program.
6. WATCH LOGIC open with its block.
<!-- /made:use -->

## Controls

- **MOMENTARY** is on while a hand holds it. **LATCH** changes at each press.
- **DRIVES**: a control can also drive a parameter of the Tap directly (a fader ON, a level), with no program. It then
  shows the live value of that parameter. LOGIC means that only programs use it.
- The keyboard: Tab goes from control to control. Space or Enter presses. The arrows move a fader or a knob. With EDIT
  on, the arrows move a control, Shift + arrows change its size, and Delete deletes it.
- A control keeps its id for ever (`button-3`). A new name or place does not break a program.

## Ins and outs

<!-- made:io -->
M5204: in: data only, no audio; out: data only, no audio.

M5204: in: nothing; out: data only, no audio.

Control by a protocol: each line of [Parameters](#parameters) has the same path in NMOS IS-12, NMOS IS-07 (a tally), Ember+ and SMPTE ST 2138. By RPC, `touchpanel/page` is `GetTouchpanelPage` and `SetTouchpanelPage`; by OSC, the address `/touchpanel/page`.
<!-- /made:io -->

## API

<!-- made:api -->
The Tap answers on `http://localhost:8467`. The answers below are from a Tap with no settings, cut where "…" stands. Send a body with `curl -s localhost:8467/<route> -d '<body>'`.

**`GET /api/touchpanel`**

```json
{
  "rev": 1797520800301,
  "page": 0,
  "pages": [{ "name": "MAIN", "controls": ["… 8 items"] }],
  "cols": 24,
  "rows": 14,
  "kinds": ["button", "fader", "… 4 more"]
}
```

**`POST /api/touchpanel`**. The answer is the new state, as `GET` gives it.

```jsonc
{"add":{"kind":"button","x":2,"y":3}}
{"set":{"id":"fader-1","value":-10}}
```

**`GET /api/touchpanel/values`**

```json
{
  "rev": 1797520800301,
  "page": 0,
  "by": {
    "fader-1": -60,
    "meter-2": -60,
    "meter-3": -60,
    "button-4": false,
    "button-5": false,
    "button-6": false,
    "knob-7": -60,
    "lamp-8": false
  }
}
```

**`GET /api/touchpanel/events`**

```json
{
  "seq": 1797520800301,
  "events": [],
  "values": {
    "fader-1": -60,
    "meter-2": -60,
    "meter-3": -60,
    "button-4": false,
    "button-5": false,
    "button-6": false,
    "knob-7": -60,
    "lamp-8": false
  }
}
```
<!-- /made:api -->

```
GET  /api/touchpanel                {rev, page, pages: [{name, controls: [...]}], cols, rows, kinds}
GET  /api/touchpanel/values[?look=1] {rev, page, by: {"button-1": false, "fader-2": -10}}
GET  /api/touchpanel/events?since=n {seq, events: [{seq, id, what: press | release | change, value}], values}
POST /api/touchpanel                {"press": {"id": "button-1", "down": true}} | {"set": {"id": "fader-2", "value": -10}}
                                    | {"page": 1} | {"new_page": "LIGHTS"} | {"name_page": {"page": 1, "name": "A"}} | {"delete_page": 1}
                                    | {"add": {"kind": "button", "x": 2, "y": 3}} | {"edit": {"id": "button-1", "label": "GO"}}
                                    | {"copy": "button-1"} | {"delete": "button-1"}
```

- `?look=1` tells the Tap that a person looks. The Tap then reads bound parameters at its quick rate.
- Without `since`, `events` gives no events, only the last number.
- A panel has 1 to 32 pages. A page has a maximum of 128 controls.
- The Tap keeps the panel in `touchpanel.json` beside its log.
- Each control that drives no other parameter is itself a parameter of the Tap, `touchpanel/<id>`. Thus IS-07, IS-12 and
  the API card have it too. The name, the range and the choices that they show are those from the start of the Tap (or
  from the time when the control was made).

## Parameters

<!-- made:params -->
| Path | Label | Kind | Range | Unit | Step |  |
|---|---|---|---|---|---|---|
| `touchpanel/page` | TOUCH PANEL · PAGE | number | 0 … 31 | – | 1 | get, set |
| `touchpanel/fader-<n>`, n = 1 | TOUCH PANEL · MASTER VOL | number | −60 … 10 | dB | 0.5 | get, set |
| `touchpanel/meter-<n>`, n = 2, 3 | TOUCH PANEL · L PEAK | number | −60 … 0 | dB | 0.5 | get, set |
| `touchpanel/button-<n>`, n = 4 … 6 | TOUCH PANEL · SYSTEM MUTE | bool | true, false | – | – | get, set |
| `touchpanel/knob-<n>`, n = 7 | TOUCH PANEL · ROOM GAIN | number | −60 … 10 | dB | 0.5 | get, set |
| `touchpanel/lamp-<n>`, n = 8 | TOUCH PANEL · ON AIR | bool | true, false | – | – | get, set |

All of them, with their values now: `GET /api/params`.
<!-- /made:params -->

## Hooks and handles

<!-- made:hooks -->
### DSP and engine

Crate [`wbs-touchpanel`](https://github.com/WardBeckSystems/M5204-Touch-Panel-Builder.WBSps.ca/tree/main/rust/src)

| Public item | What it does |
|---|---|
| `const COLUMNS: i64 = 24` | The columns of the glass. |
| `const ROWS: i64 = 14` | The rows of the glass. |
| `fn default_pages() -> (Vec<Value>, u64)` | Gives the first panel, one of each control (the example page of the `APK:OS` builder), and the next control number. |
| `fn plug()` | Plugs TOUCH PANEL BUILDER into the host, reads the saved panel and declares its parameters. |
| `fn start()` | Reads the saved panel into the state. |
| `const MOST_PAGES: usize = 32` | The most pages. |
| `const MOST_CONTROLS: usize = 128` | The most controls on a page. |
| `fn status() -> Value` | GET /api/touchpanel: the pages, the page shown, the size of the glass and the kinds. |
| `fn values(look: bool) -> Value` | GET /api/touchpanel/values: the page shown and the value of each control. |
| `fn events(since: Option<u64>) -> Value` | GET /api/touchpanel/events?since=`number`: what happened after that event, the last number, and all the values. |
| `fn set(id: &str, value: &Value) -> Result<(), String>` | Sets control `id` to `value`. |
| `fn press(id: &str, down: bool) -> Result<(), String>` | A button pressed (`down`) or released. |
| `fn post(body: &Map<String, Value>) -> Result<Value, String>` | Applies one POST /api/touchpanel (the actions are in the head of this file). |

### Face

| Export | File | What it is |
|---|---|---|
| `class TouchPanelView` | [web/index.ts](web/index.ts) | The view of the bucket. |
| `const KINDS` | [web/panel.ts](web/panel.ts) | The kinds of control, in the order of the ADD keys. |
| `const panel` | [web/panel.ts](web/panel.ts) | The one panel state. |

`data-*` handles (the code looks for them): `data-tp`, `data-tp-do`, `data-tp-page`.

`data-*` marks (the face writes them; the XTM's shell or CSS reads them): `data-card`, `data-is07-skip`, `data-rack-units`, `data-title`, `data-v`.
<!-- /made:hooks -->

## Build with it

<!-- made:build -->
The crate `wbs-touchpanel` is a member of the workspace of the [Ward-Beck Audio Tap](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap), where this repo is `modules/Touch-Panel-Builder.WBSps.ca`. It builds there, not alone. Another crate of the workspace uses it with:

```toml
[dependencies]
wbs-touchpanel = { path = "../../Touch-Panel-Builder.WBSps.ca/rust" }
```

The example [rust/examples/use_it.rs](rust/examples/use_it.rs):

```rust
//! Uses the panel without a Tap: presses a button, moves a fader, and reads what a program would see.
//! Run it with `cargo run -p wbs-touchpanel --example use_it`.

use wbs_touchpanel::{events, press, set, values};

fn main() -> Result<(), String> {
    let start = events(None)["seq"].as_u64();
    press("button-4", true)?; // SYSTEM MUTE of the first page: a LATCH button.
    press("button-4", false)?;
    set("fader-1", &(-10).into())?; // `MASTER VOL`, in decibels.

    assert_eq!(values(false)["by"]["button-4"], true);
    for event in events(start)["events"].as_array().into_iter().flatten() {
        println!("{} {} {}", event["id"], event["what"], event["value"]);
    }
    Ok(())
}
```

Build and test:

```sh
git clone --recurse-submodules https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap && cd Ward-Beck-Audio-Tap
cargo test -p wbs-touchpanel
cargo run -p wbs-touchpanel --example use_it

# the face, in the XTM
git clone --recurse-submodules https://github.com/WardBeckSystems/XTM.WBSps.ca && cd XTM.WBSps.ca
npm install && npx vite
```
<!-- /made:build -->

## Reuse it

<!-- made:reuse -->
- **As a Tap plugin**: `wbs-touchpanel` plugs into the Audio Tap. Put it in the dependencies of `host/`; the host finds its `plug()`. Leave it out, and the Tap runs without it.
- **As a face**: the XTM mounts this repo as `Touch-Panel-Builder.WBSps.ca/`. The face imports the parts that it shares (the module shell, the dot screens) from the `src/` of the XTM, so it runs inside the XTM or a page with that folder. The XTM uses it so (`src/app.ts`):

  ```ts
  mountLazy(touchpanelStageElement, () => import('../Touch-Panel-Builder.WBSps.ca/web'), (loaded, element) => new loaded.TouchPanelView(element).build());
  ```
- **Licence**: Apache 2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)). Keep the notices. Ward-Beck Systems is a trademark; the licence does not cover the name.
<!-- /made:reuse -->

## Test

<!-- made:test -->
The tests and the procedure by hand: [TEST.md](TEST.md). From the XTM's folder:

```sh
node tools/module-test.mjs Touch-Panel-Builder.WBSps.ca
```
<!-- /made:test -->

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

## Install and deploy

The TOUCH PANEL BUILDER engine is part of the Ward-Beck Audio Tap. You do not install it separately.

1. Install the Audio Tap. Do the steps in the [Quick Start of the Tap](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap#readme).
2. Open the XTM at [#touchpanel](https://xtm.wbsps.ca/#touchpanel).

To deploy a change (maintainer):

1. Commit the change in its repository. Then move the submodule pointer in the XTM and in the Tap.
2. Engine: in the Tap, run `cargo build --release`. Then run `bash linux/install.sh`.
3. Face: in the XTM, run `python3 deploy.py --dry-run --no-bump`. This builds and tests, but does not upload.
4. Run `python3 deploy.py` to upload the XTM.

## MIDI 2.0

MIDI (Musical Instrument Digital Interface) 2.0 profile: [midi/README.md](midi/README.md) and
[midi/profile.json](midi/profile.json). A tool writes these files. Do not edit them.

- The profile is a draft. It uses the development manufacturer identifier 7D.
- The profile is not registered with the MIDI Association.
- Bucket LOGIC (22), profile `7D 00 00 16 01`.
- The profile lists the controls of the first panel. A new control is not in it until the tool runs again.
- The [MIDI module](https://github.com/WardBeckSystems/MIDI.WBSps.ca) of the Tap serves the MIDI devices.

## Test this repository alone

A clone of this repository is enough: the shared crates come from git.

```sh
cargo test --locked --manifest-path rust/Cargo.toml
```

## Licence

Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
