// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The controls: the kinds, the default of each kind, and the clean-up of what comes from the editor or the file.
//!
//! Why a separate file: these functions change no state. lib.rs holds the state and the actions.

use serde_json::{json, Value};

/// The columns of the glass. Why: a control snaps to these squares, so that a panel stays tidy on each screen size.
pub const COLS: i64 = 24;
/// The rows of the glass. Why: see COLS.
pub const ROWS: i64 = 14;
/// The kinds of control. Why: the ADD keys, the API and the LOGIC blocks use the same names.
pub const KINDS: [&str; 6] = ["button", "fader", "knob", "meter", "lamp", "selector"];

/// Makes a control of kind `kind` with number `n` and its usual size. None: no such kind. Why: the ADD keys.
pub(crate) fn make(kind: &str, n: u64) -> Option<Value> {
    let (w, h) = match kind {
        "button" => (4, 2),
        "fader" => (2, 8),
        "knob" => (3, 4),
        "meter" => (1, 8),
        "lamp" => (3, 2),
        "selector" => (5, 2),
        _ => return None,
    };
    let mut c = json!({"id": format!("{kind}-{n}"), "kind": kind, "label": format!("{} {n}", kind.to_uppercase()), "x": 0, "y": 0, "w": w, "h": h, "path": null});
    match kind {
        "button" => c["mode"] = json!("momentary"),
        "fader" | "knob" | "meter" => (c["min"], c["max"], c["step"], c["unit"]) = (json!(-60.0), json!(if kind == "meter" { 0.0 } else { 10.0 }), json!(0.5), json!("dB")),
        "selector" => c["options"] = json!(["A", "B", "C"]),
        _ => {}
    }
    Some(c)
}

/// Gives `v` as a name: upper case, one line, at most `max` characters; `or` when it is empty. Why: the dot screens.
pub(crate) fn text(v: &Value, or: &str, max: usize) -> String {
    let t = v.as_str().unwrap_or_default().split_whitespace().collect::<Vec<_>>().join(" ").to_uppercase();
    let t: String = t.chars().take(max).collect();
    if t.is_empty() { or.to_string() } else { t }
}

/// Gives a correct copy of control `c`: only known fields, inside the glass, a range with min below max.
/// Errors: an unknown kind, a range that is empty, a selector without choices, or a binding to the panel itself.
/// Why: the editor, the API and an edited file can all send a wrong control.
pub(crate) fn clean(c: &Value) -> Result<Value, String> {
    let kind = c["kind"].as_str().unwrap_or_default();
    let mut o = make(kind, 0).ok_or_else(|| format!("no such kind: {kind}"))?;
    let id = c["id"].as_str().filter(|s| !s.is_empty()).ok_or("a control needs an id")?;
    o["id"] = json!(id);
    o["label"] = json!(text(&c["label"], &id.to_uppercase(), 16));
    let int = |k: &str| c[k].as_f64().map(|n| n.round() as i64).unwrap_or_else(|| o[k].as_i64().unwrap_or(0));
    let (w, h) = (int("w").clamp(1, COLS), int("h").clamp(1, ROWS));
    let (x, y) = (int("x").clamp(0, COLS - w), int("y").clamp(0, ROWS - h));
    (o["x"], o["y"], o["w"], o["h"]) = (json!(x), json!(y), json!(w), json!(h));
    if let Some(p) = c["path"].as_str().filter(|p| !p.is_empty()) {
        if p.starts_with("touchpanel/") {
            return Err("a control cannot follow the touch panel itself".into());
        }
        o["path"] = json!(p);
    }
    match kind {
        "button" if c["mode"] == "latch" => o["mode"] = json!("latch"),
        "fader" | "knob" | "meter" => {
            let num = |k: &str| c[k].as_f64().filter(|n| n.is_finite()).unwrap_or_else(|| o[k].as_f64().unwrap_or(0.0));
            let (min, max, step) = (num("min"), num("max"), num("step"));
            if min >= max {
                return Err(format!("{id}: the minimum ({min}) must be below the maximum ({max})"));
            }
            let unit: String = c["unit"].as_str().unwrap_or("dB").chars().take(6).collect();
            (o["min"], o["max"], o["step"], o["unit"]) = (json!(min), json!(max), json!(if step > 0.0 { step.min(max - min) } else { (max - min) / 100.0 }), json!(unit));
        }
        "selector" => {
            let mut opts: Vec<String> = Vec::new();
            for t in c["options"].as_array().into_iter().flatten().map(|x| text(x, "", 16)) {
                if !t.is_empty() && !opts.contains(&t) && opts.len() < 32 {
                    opts.push(t);
                }
            }
            if opts.is_empty() {
                return Err(format!("{id}: at least one choice"));
            }
            o["options"] = json!(opts);
        }
        _ => {}
    }
    Ok(o)
}

/// Gives `v` as a value of control `c`: true / false, a number in its range, or one of its choices. Null or a wrong
/// value gives the value at rest. Why: LOGIC can put any value into "set".
pub(crate) fn coerce(c: &Value, v: &Value) -> Value {
    match c["kind"].as_str().unwrap_or_default() {
        "button" | "lamp" => json!(match v {
            Value::Bool(b) => *b,
            Value::Number(n) => n.as_f64().unwrap_or(0.0) != 0.0,
            Value::String(s) => !s.is_empty() && s != "false",
            _ => false,
        }),
        "selector" => {
            let none = Vec::new();
            let opts = c["options"].as_array().unwrap_or(&none);
            let t = text(v, "", 16);
            opts.iter().find(|o| o.as_str() == Some(&t)).or(opts.first()).cloned().unwrap_or(Value::Null)
        }
        _ => {
            let f = |k: &str| c[k].as_f64().unwrap_or(0.0);
            let (min, max, step) = (f("min"), f("max"), f("step"));
            let n = v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok())).unwrap_or(min).clamp(min, max);
            // A meter shows each level; a hand moves a fader or a knob by its step.
            let n = if c["kind"] == "meter" || step <= 0.0 { n } else { (min + ((n - min) / step).round() * step).min(max) };
            json!((n * 1000.0).round() / 1000.0)
        }
    }
}

/// Moves control `c` to the first free place, from where it is: to the right, then down. When the page is full it stays.
/// Why: a new control must not hide under another one.
pub(crate) fn place(on: &[Value], c: &mut Value) {
    let b = |v: &Value| (v["x"].as_i64().unwrap_or(0), v["y"].as_i64().unwrap_or(0), v["w"].as_i64().unwrap_or(1), v["h"].as_i64().unwrap_or(1));
    let (x0, y0, w, h) = b(c);
    let free = |x: i64, y: i64| on.iter().map(b).all(|(a, t, aw, ah)| x + w <= a || a + aw <= x || y + h <= t || t + ah <= y);
    let n = COLS * ROWS;
    let spot = (0..n).map(|i| (x0 + y0 * COLS + i) % n).map(|i| (i % COLS, i / COLS)).find(|&(x, y)| x + w <= COLS && y + h <= ROWS && free(x, y));
    if let Some((x, y)) = spot {
        (c["x"], c["y"]) = (json!(x), json!(y));
    }
}

/// Gives the first panel, one of each control (the example page of the APK:OS builder), and the next control number.
/// Why: the glass and the LOGIC palette show at once how the parts work together.
pub fn default_pages() -> (Vec<Value>, u64) {
    let list: [(&str, &str, i64, i64, Value); 8] = [
        ("fader", "MASTER VOL", 1, 2, json!({})),
        ("meter", "L PEAK", 4, 2, json!({})),
        ("meter", "R PEAK", 5, 2, json!({})),
        ("button", "SYSTEM MUTE", 8, 2, json!({"mode": "latch"})),
        ("button", "PROJECTOR ON", 13, 2, json!({"mode": "latch"})),
        ("button", "SCREEN DOWN", 18, 2, json!({})),
        ("knob", "ROOM GAIN", 8, 6, json!({})),
        ("lamp", "ON AIR", 13, 6, json!({})),
    ];
    let controls: Vec<Value> = list
        .iter()
        .enumerate()
        .filter_map(|(i, (kind, label, x, y, more))| {
            let mut c = make(kind, i as u64 + 1)?;
            (c["label"], c["x"], c["y"]) = (json!(label), json!(x), json!(y));
            clean(&super::merge(c, more)).ok()
        })
        .collect();
    (vec![json!({"name": "MAIN", "controls": controls})], list.len() as u64 + 1)
}
