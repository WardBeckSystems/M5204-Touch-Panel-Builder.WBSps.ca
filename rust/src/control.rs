// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The controls: the kinds, the default of each kind, and the clean-up of what comes from the editor or the file.
//!
//! Why a separate file: these functions change no state. lib.rs holds the state and the actions.

use serde_json::{json, Value};

/// The columns of the glass. Why: a control snaps to these squares, so that a panel stays tidy on each screen size.
pub const COLUMNS: i64 = 24;
/// The rows of the glass. Why: see `COLUMNS`.
pub const ROWS: i64 = 14;
/// The kinds of control. Why: the ADD keys, the API (Application Programming Interface) and the LOGIC blocks use the same names.
pub const KINDS: [&str; 6] = ["button", "fader", "knob", "meter", "lamp", "selector"];

/// Makes a control of kind `kind` with number `number` and its usual size. None: no such kind. Why: the ADD keys.
pub(crate) fn make(kind: &str, number: u64) -> Option<Value> {
    let (width, height) = match kind {
        "button" => (4, 2),
        "fader" => (2, 8),
        "knob" => (3, 4),
        "meter" => (1, 8),
        "lamp" => (3, 2),
        "selector" => (5, 2),
        _ => return None,
    };
    let mut control = json!({"id": format!("{kind}-{number}"), "kind": kind, "label": format!("{} {number}", kind.to_uppercase()), "x": 0, "y": 0, "w": width, "h": height, "path": null});
    match kind {
        "button" => control["mode"] = json!("momentary"),
        "fader" | "knob" | "meter" => (control["min"], control["max"], control["step"], control["unit"]) = (json!(-60.0), json!(if kind == "meter" { 0.0 } else { 10.0 }), json!(0.5), json!("dB")),
        "selector" => control["options"] = json!(["A", "B", "C"]),
        _ => {}
    }
    Some(control)
}

/// Gives `value` as a name: upper case, one line, at most `most` characters; `or` when it is empty. Why: the dot screens.
pub(crate) fn text(value: &Value, or: &str, most: usize) -> String {
    let words = value.as_str().unwrap_or_default().split_whitespace().collect::<Vec<_>>().join(" ").to_uppercase();
    let words: String = words.chars().take(most).collect();
    if words.is_empty() { or.to_string() } else { words }
}

/// The most characters of the parameter's path of a bound control.
const LONGEST_PATH: usize = 200;

/// Gives a correct copy of control `control`: only known fields, inside the glass, a range with the minimum below the
/// maximum. Errors: an unknown kind, a range that is empty, a selector without choices, or a binding to the panel itself.
/// Why: the editor, the API and an edited file can all send a wrong control.
pub(crate) fn clean(control: &Value) -> Result<Value, String> {
    let kind = control["kind"].as_str().unwrap_or_default();
    let mut cleaned = make(kind, 0).ok_or_else(|| format!("no such kind: {kind}"))?;
    let id = control["id"].as_str().filter(|text| !text.is_empty()).ok_or("a control needs an id")?;
    cleaned["id"] = json!(id);
    cleaned["label"] = json!(text(&control["label"], &id.to_uppercase(), 16));
    let whole = |key: &str| control[key].as_f64().map(|number| number.round() as i64).unwrap_or_else(|| cleaned[key].as_i64().unwrap_or(0));
    let (width, height) = (whole("w").clamp(1, COLUMNS), whole("h").clamp(1, ROWS));
    let (left, top) = (whole("x").clamp(0, COLUMNS - width), whole("y").clamp(0, ROWS - height));
    (cleaned["x"], cleaned["y"], cleaned["w"], cleaned["h"]) = (json!(left), json!(top), json!(width), json!(height));
    if let Some(path) = control["path"].as_str().filter(|path| !path.is_empty()) {
        if path.starts_with("touchpanel/") {
            return Err("a control cannot follow the touch panel itself".into());
        }
        if path.len() > LONGEST_PATH {
            return Err(format!("path: at most {LONGEST_PATH} characters"));
        }
        cleaned["path"] = json!(path);
    }
    match kind {
        "button" if control["mode"] == "latch" => cleaned["mode"] = json!("latch"),
        "fader" | "knob" | "meter" => {
            let number = |key: &str| control[key].as_f64().filter(|number| number.is_finite()).unwrap_or_else(|| cleaned[key].as_f64().unwrap_or(0.0));
            let (lowest, highest, step) = (number("min"), number("max"), number("step"));
            if lowest >= highest {
                return Err(format!("{id}: the minimum ({lowest}) must be below the maximum ({highest})"));
            }
            let unit: String = control["unit"].as_str().unwrap_or("dB").chars().take(6).collect();
            (cleaned["min"], cleaned["max"], cleaned["step"], cleaned["unit"]) = (json!(lowest), json!(highest), json!(if step > 0.0 { step.min(highest - lowest) } else { (highest - lowest) / 100.0 }), json!(unit));
        }
        "selector" => {
            let mut options: Vec<String> = Vec::new();
            for option in control["options"].as_array().into_iter().flatten().map(|given| text(given, "", 16)) {
                if !option.is_empty() && !options.contains(&option) && options.len() < 32 {
                    options.push(option);
                }
            }
            if options.is_empty() {
                return Err(format!("{id}: at least one choice"));
            }
            cleaned["options"] = json!(options);
        }
        _ => {}
    }
    Ok(cleaned)
}

/// Gives `value` as a value of control `control`: true / false, a number in its range, or one of its choices. Null or a
/// wrong value gives the value at rest. Why: LOGIC can put any value into "set".
pub(crate) fn coerce(control: &Value, value: &Value) -> Value {
    match control["kind"].as_str().unwrap_or_default() {
        "button" | "lamp" => json!(match value {
            Value::Bool(is_on) => *is_on,
            Value::Number(number) => number.as_f64().unwrap_or(0.0) != 0.0,
            Value::String(text) => !text.is_empty() && text != "false",
            _ => false,
        }),
        "selector" => {
            let none = Vec::new();
            let options = control["options"].as_array().unwrap_or(&none);
            let wanted = text(value, "", 16);
            options.iter().find(|option| option.as_str() == Some(&wanted)).or(options.first()).cloned().unwrap_or(Value::Null)
        }
        _ => {
            let field = |key: &str| control[key].as_f64().unwrap_or(0.0);
            let (lowest, highest, step) = (field("min"), field("max"), field("step"));
            let number = value.as_f64().or_else(|| value.as_str().and_then(|text| text.trim().parse().ok())).unwrap_or(lowest).clamp(lowest, highest);
            // A meter shows each level; a hand moves a fader or a knob by its step.
            let number = if control["kind"] == "meter" || step <= 0.0 { number } else { (lowest + ((number - lowest) / step).round() * step).min(highest) };
            json!((number * 1000.0).round() / 1000.0)
        }
    }
}

/// Moves control `control` to the first free place, from where it is: to the right, then down. When the page is full it
/// stays. Why: a new control must not hide under another one.
pub(crate) fn place(on: &[Value], control: &mut Value) {
    let bounds = |other: &Value| (other["x"].as_i64().unwrap_or(0), other["y"].as_i64().unwrap_or(0), other["w"].as_i64().unwrap_or(1), other["h"].as_i64().unwrap_or(1));
    let (start_left, start_top, width, height) = bounds(control);
    let free = |left: i64, top: i64| {
        on.iter().map(bounds).all(|(other_left, other_top, other_width, other_height)| {
            left + width <= other_left || other_left + other_width <= left || top + height <= other_top || other_top + other_height <= top
        })
    };
    let squares = COLUMNS * ROWS;
    let spot = (0..squares)
        .map(|offset| (start_left + start_top * COLUMNS + offset) % squares)
        .map(|square| (square % COLUMNS, square / COLUMNS))
        .find(|&(left, top)| left + width <= COLUMNS && top + height <= ROWS && free(left, top));
    if let Some((left, top)) = spot {
        (control["x"], control["y"]) = (json!(left), json!(top));
    }
}

/// Gives the first panel, one of each control (the example page of the `APK:OS` builder), and the next control number.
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
        .filter_map(|(index, (kind, label, left, top, more))| {
            let mut control = make(kind, index as u64 + 1)?;
            (control["label"], control["x"], control["y"]) = (json!(label), json!(left), json!(top));
            clean(&super::merge(control, more)).ok()
        })
        .collect();
    (vec![json!({"name": "MAIN", "controls": controls})], list.len() as u64 + 1)
}
