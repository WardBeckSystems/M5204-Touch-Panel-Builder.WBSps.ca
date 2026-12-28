# Block diagrams: Touch-Panel-Builder.WBSps.ca

Written from `blocks.json` by `tools/block_diagrams.py`; do not edit by hand. Solid lines: audio or data. Dotted lines: side chain or control.

## M5204 Touch Panel, Pages, Add, Control

Read from: [rust/src/lib.rs](rust/src/lib.rs), [rust/src/plugin.rs](rust/src/plugin.rs), [rust/src/control.rs](rust/src/control.rs), [rust/src/events.rs](rust/src/events.rs), [rust/src/store.rs](rust/src/store.rs), [web/panel.ts](web/panel.ts)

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

| Block | Role | What it does | Parameters |
|---|---|---|---|
| GLASS | input | POST /api/touchpanel press or set | – |
| EDITOR | input | POST page, new_page, name_page, delete_page, add, edit, copy, delete | – |
| PAGES | store | At most 32 pages of 128 controls on 24 × 14 squares, saved in touchpanel.json | `touchpanel/page` |
| PRESS AND SET | processor | Latch or momentary buttons; values coerced to the control's range, step or choices | – |
| OWN VALUES | store | The value of each control that is not bound | – |
| PARAMETER REGISTRY | store | One touchpanel/<id> per unbound control; a bound control drives its own parameter | `touchpanel/button-4` `touchpanel/button-5` `touchpanel/button-6` `touchpanel/fader-1` `touchpanel/knob-7` `touchpanel/lamp-8` `touchpanel/meter-2` `touchpanel/meter-3` |
| EVENT LIST | detector | The last 1024 press, release and change events, numbered from the clock | – |
| LOGIC READS | output | GET /api/touchpanel/events?since= gives events and all values | – |
| FACE VALUES | output | GET /api/touchpanel/values?look=1, face timer 200 ms | – |
