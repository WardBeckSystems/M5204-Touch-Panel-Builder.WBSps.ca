# Test: TOUCH PANEL BUILDER

## Automated test

From a clone of this repository alone: `node test/run.mjs` (it fetches the shell that
[module-interface.json](module-interface.json) names and writes `test/results/`; the guide is "Test a module" in the XTM's
[docs/SDK.md](https://github.com/WardBeckSystems/XTM.WBSps.ca/blob/main/docs/SDK.md#test-a-module)).

Run this command in the XTM ([XTM.WBSps.ca](https://github.com/WardBeckSystems/XTM.WBSps.ca)):

```sh
node tools/module-test.mjs Touch-Panel-Builder.WBSps.ca
```

The command uses [test/module-test.json](test/module-test.json). It checks these items:

| Check | What it checks |
|---|---|
| `cargo test -p wbs-touchpanel` | A short press is never lost. A latch changes at each press. A value stays in its range. An id is never used again. Controls do not lie on each other. A wrong file is made correct. Each control is a parameter. |
| The XTM, headless, on LOGIC → TOUCH PANEL BUILDER | Four modules, one glass, the six ADD keys |
| `GET /api/touchpanel` (only when the Tap answers) | The keys `page`, `pages`, `cols`, `rows` |

`cargo test -p wbs-logic` (in the Audio Tap) checks that a block starts only at the event of its own control.

## Test by hand

1. Open LOGIC → TOUCH PANEL BUILDER. Make sure that each module shows M5204 at the top right. Press SYSTEM MUTE. Make sure that it lights green, and that a second press ends it.
2. Drag MASTER VOL. Make sure that the cap stays under your finger and that its screen shows the value.
3. Push EDIT. Drag a button, then its yellow corner. Make sure that it stays where you leave it.
4. Push BUTTON in ADD, then TO LOGIC. Make sure that LOGIC opens with the block of the new button.
5. Put *set touch panel [ON AIR] to true* below the block. Push ARMED. Go back, push EDIT (off), and tap the button as
   short as you can. Make sure that ON AIR lights at each tap.
6. Push FULL. Make sure that the glass fills the screen and that the controls work. Push Esc.

Last test by hand: no record.

## Test this repository alone

A clone of this repository is enough: the shared crates come from git.

```sh
cargo test --locked --manifest-path rust/Cargo.toml
```
