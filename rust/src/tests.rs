// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The tests of the panel. The state is one for the process, so one lock keeps the tests that use it apart.

use super::*;
use std::sync::Mutex as TestLock;

static ONE: TestLock<()> = TestLock::new(());

/// Gives the events after `number` as "id what". Why: short to compare.
fn said(number: u64) -> Vec<String> {
    events(Some(number))["events"].as_array().unwrap().iter().map(|event| format!("{} {}", event["id"].as_str().unwrap(), event["what"].as_str().unwrap())).collect()
}
/// Gives the number of the last event.
fn last_event() -> u64 {
    events(None)["seq"].as_u64().unwrap()
}
/// Puts the example panel back.
fn fresh() {
    let (pages, next) = default_pages();
    let mut state = panel_state();
    (state.pages, state.next, state.page) = (pages, next, 0);
    state.values.clear();
    state.held.clear();
}

#[test]
fn a_short_press_is_never_lost() {
    let _guard = ONE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    fresh();
    let start = last_event();
    // SCREEN DOWN is momentary. It goes down and up before anybody reads.
    press("button-6", true).unwrap();
    press("button-6", true).unwrap(); // the same press again: no second event
    assert_eq!(values(false)["by"]["button-6"], json!(true));
    press("button-6", false).unwrap();
    press("button-6", false).unwrap();
    assert_eq!(values(false)["by"]["button-6"], json!(false));
    assert_eq!(said(start), ["button-6 press", "button-6 release"]);
    assert!(said(last_event()).is_empty());
}

#[test]
fn a_latch_changes_at_each_press() {
    let _guard = ONE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    fresh();
    let start = last_event();
    for want in [true, false] {
        press("button-4", true).unwrap();
        press("button-4", false).unwrap();
        assert_eq!(values(false)["by"]["button-4"], json!(want));
    }
    assert_eq!(said(start), ["button-4 press", "button-4 change", "button-4 release", "button-4 press", "button-4 change", "button-4 release"]);
    assert!(press("fader-1", true).is_err());
}

#[test]
fn a_value_stays_in_its_range_and_only_a_change_is_an_event() {
    let _guard = ONE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    fresh();
    let start = last_event();
    set("fader-1", &json!(99)).unwrap();
    set("fader-1", &json!(10)).unwrap();
    assert_eq!(values(false)["by"]["fader-1"], json!(10.0));
    assert_eq!(said(start), ["fader-1 change"]);
    set("fader-1", &json!("-12.3")).unwrap();
    assert_eq!(values(false)["by"]["fader-1"], json!(-12.5)); // its step is 0.5
    assert!(set("nothing-1", &json!(1)).is_err());
}

#[test]
fn an_id_is_never_used_again_and_controls_do_not_overlap() {
    // The file goes beside the log: the tests never write beside the log of a live Tap.
    let mut state = { let (pages, next) = default_pages(); State { page: 0, pages, next, values: HashMap::new(), held: HashSet::new(), events: events::Events::new() } };
    let first_next = state.next;
    for _ in 0..20 {
        let control = clean(&make("button", state.next).unwrap()).unwrap();
        add(&mut state, 0, control).unwrap();
    }
    assert_eq!(state.next, first_next + 20);
    let controls = state.pages[0]["controls"].as_array().unwrap();
    let bounds = |control: &Value| ["x", "y", "w", "h"].map(|key| control[key].as_i64().unwrap());
    for (index, control) in controls.iter().enumerate() {
        let [left, top, width, height] = bounds(control);
        assert!(left >= 0 && top >= 0 && left + width <= COLUMNS && top + height <= ROWS);
        for other in &controls[index + 1..] {
            let [other_left, other_top, other_width, other_height] = bounds(other);
            assert!(left + width <= other_left || other_left + other_width <= left || top + height <= other_top || other_top + other_height <= top, "{control} {other}");
        }
    }
}

#[test]
fn a_wrong_file_is_made_correct() {
    let saved = json!({"next": 1, "pages": [{"name": "one", "controls": [
        {"id": "button-9", "kind": "button", "label": "go", "x": 99, "y": -4, "w": 0},
        {"id": "button-9", "kind": "button"}, {"id": "x", "kind": "laser"}, {"id": "fader-2", "kind": "fader", "min": 5, "max": 5}]}]});
    let (pages, next) = store::read(&saved).unwrap();
    let controls = pages[0]["controls"].as_array().unwrap();
    assert_eq!((controls.len(), next), (1, 10));
    assert_eq!((controls[0]["label"].as_str(), controls[0]["x"].as_i64(), controls[0]["y"].as_i64(), controls[0]["w"].as_i64()), (Some("GO"), Some(23), Some(0), Some(1)));
    assert!(clean(&json!({"id": "a", "kind": "lamp", "path": "touchpanel/button-1"})).is_err());
}

#[test]
fn each_control_is_a_parameter() {
    let _guard = ONE.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    fresh();
    let list = plugin::params();
    assert_eq!(list.len(), 1 + panel_state().controls().count());
    let mute = list.iter().find(|parameter| parameter.path == "touchpanel/button-4").unwrap();
    assert_eq!(mute.label, "TOUCH PANEL · SYSTEM MUTE");
    let (path, body) = mute.body(&json!(true)).unwrap();
    assert_eq!((path.as_str(), body), ("/api/touchpanel", json!({"set": {"id": "button-4", "value": true}})));
    // The read of the registry finds the value.
    set("button-4", &json!(true)).unwrap();
    assert_eq!(values(false).pointer(&mute.get.as_ref().unwrap().1), Some(&json!(true)));
}

#[test]
fn a_deleted_control_leaves_nothing_behind() {
    let mut state = { let (pages, next) = default_pages(); State { page: 0, pages, next, values: HashMap::new(), held: HashSet::new(), events: events::Events::new() } };
    let kept = state.controls().next().unwrap()["id"].as_str().unwrap().to_string();
    for id in [kept.as_str(), "button-900"] {
        state.values.insert(id.into(), json!(true));
        state.held.insert(id.into());
        state.events.sense(id, &json!(1));
    }
    state.forget_deleted();
    assert_eq!((state.values.len(), state.held.len(), state.events.seen.len()), (1, 1, 1));
    assert!(state.values.contains_key(&kept));
}

#[test]
fn the_path_of_a_bound_control_is_short() {
    assert!(clean(&json!({"id": "a", "kind": "lamp", "path": "p".repeat(200)})).is_ok());
    assert!(clean(&json!({"id": "a", "kind": "lamp", "path": "p".repeat(201)})).is_err());
}
