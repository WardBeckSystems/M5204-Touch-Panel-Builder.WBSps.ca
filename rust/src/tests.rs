// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The tests of the panel. The state is one for the process, so one lock keeps the tests that use it apart.

use super::*;
use std::sync::Mutex as TestLock;

static ONE: TestLock<()> = TestLock::new(());

/// Sends one POST from JSON. Why: the tests use the same door as the face.
fn p(v: Value) -> Result<Value, String> {
    post(v.as_object().unwrap())
}
/// Gives the events after `n` as "id what". Why: short to compare.
fn said(n: u64) -> Vec<String> {
    events(Some(n))["events"].as_array().unwrap().iter().map(|e| format!("{} {}", e["id"].as_str().unwrap(), e["what"].as_str().unwrap())).collect()
}
/// Gives the number of the last event.
fn seq() -> u64 {
    events(None)["seq"].as_u64().unwrap()
}
/// Puts the example panel back.
fn fresh() {
    let (pages, next) = default_pages();
    let mut s = st();
    (s.pages, s.next, s.page) = (pages, next, 0);
    s.values.clear();
    s.held.clear();
}

#[test]
fn a_short_press_is_never_lost() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    fresh();
    let n = seq();
    // SCREEN DOWN is momentary. It goes down and up before anybody reads.
    press("button-6", true).unwrap();
    press("button-6", true).unwrap(); // the same press again: no second event
    assert_eq!(values(false)["by"]["button-6"], json!(true));
    press("button-6", false).unwrap();
    press("button-6", false).unwrap();
    assert_eq!(values(false)["by"]["button-6"], json!(false));
    assert_eq!(said(n), ["button-6 press", "button-6 release"]);
    assert!(said(seq()).is_empty());
}

#[test]
fn a_latch_changes_at_each_press() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    fresh();
    let n = seq();
    for want in [true, false] {
        press("button-4", true).unwrap();
        press("button-4", false).unwrap();
        assert_eq!(values(false)["by"]["button-4"], json!(want));
    }
    assert_eq!(said(n), ["button-4 press", "button-4 change", "button-4 release", "button-4 press", "button-4 change", "button-4 release"]);
    assert!(press("fader-1", true).is_err());
}

#[test]
fn a_value_stays_in_its_range_and_only_a_change_is_an_event() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    fresh();
    let n = seq();
    set("fader-1", &json!(99)).unwrap();
    set("fader-1", &json!(10)).unwrap();
    assert_eq!(values(false)["by"]["fader-1"], json!(10.0));
    assert_eq!(said(n), ["fader-1 change"]);
    set("fader-1", &json!("-12.3")).unwrap();
    assert_eq!(values(false)["by"]["fader-1"], json!(-12.5)); // its step is 0.5
    assert!(set("nothing-1", &json!(1)).is_err());
}

#[test]
fn an_id_is_never_used_again_and_controls_do_not_overlap() {
    // The file goes beside the log: the tests never write beside the log of a live Tap.
    let mut s = { let (pages, next) = default_pages(); State { page: 0, pages, next, values: HashMap::new(), held: HashSet::new(), events: events::Events::new() } };
    let n = s.next;
    for _ in 0..20 {
        let c = clean(&make("button", s.next).unwrap()).unwrap();
        add(&mut s, 0, c).unwrap();
    }
    assert_eq!(s.next, n + 20);
    let a = s.pages[0]["controls"].as_array().unwrap();
    let b = |v: &Value| ["x", "y", "w", "h"].map(|k| v[k].as_i64().unwrap());
    for (i, p) in a.iter().enumerate() {
        let [x, y, w, h] = b(p);
        assert!(x >= 0 && y >= 0 && x + w <= COLS && y + h <= ROWS);
        for q in &a[i + 1..] {
            let [c, d, e, f] = b(q);
            assert!(x + w <= c || c + e <= x || y + h <= d || d + f <= y, "{p} {q}");
        }
    }
}

#[test]
fn a_wrong_file_is_made_correct() {
    let v = json!({"next": 1, "pages": [{"name": "one", "controls": [
        {"id": "button-9", "kind": "button", "label": "go", "x": 99, "y": -4, "w": 0},
        {"id": "button-9", "kind": "button"}, {"id": "x", "kind": "laser"}, {"id": "fader-2", "kind": "fader", "min": 5, "max": 5}]}]});
    let (pages, next) = store::read(&v).unwrap();
    let c = pages[0]["controls"].as_array().unwrap();
    assert_eq!((c.len(), next), (1, 10));
    assert_eq!((c[0]["label"].as_str(), c[0]["x"].as_i64(), c[0]["y"].as_i64(), c[0]["w"].as_i64()), (Some("GO"), Some(23), Some(0), Some(1)));
    assert!(clean(&json!({"id": "a", "kind": "lamp", "path": "touchpanel/button-1"})).is_err());
}

#[test]
fn each_control_is_a_parameter() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    fresh();
    let list = plugin::params();
    assert_eq!(list.len(), 1 + st().controls().count());
    let m = list.iter().find(|p| p.path == "touchpanel/button-4").unwrap();
    assert_eq!(m.label, "TOUCH PANEL · SYSTEM MUTE");
    let (path, body) = m.body(&json!(true)).unwrap();
    assert_eq!((path.as_str(), body), ("/api/touchpanel", json!({"set": {"id": "button-4", "value": true}})));
    // The read of the registry finds the value.
    set("button-4", &json!(true)).unwrap();
    assert_eq!(values(false).pointer(&m.get.as_ref().unwrap().1), Some(&json!(true)));
}
