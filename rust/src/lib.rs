// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! TOUCH PANEL BUILDER: pages of controls that the user puts on a sheet of glass. The XTM (Ward-Beck XTM console) shows it as the LOGIC →
//! TOUCH PANEL BUILDER rack.
//!
//! Why: the user asked for it (user, 2026-12-16: "I would like to create a module under the logic controller called
//! Touch Panel Builder", "the buttons should become actions in the scratch"). The model is the Touch Panel Builder of
//! `APK:OS`.
//!
//! Each control has an id that never changes and is never used again ("button-3"). Thus a LOGIC block that names the
//! control stays correct when the user renames or moves it. Each control is:
//! - A block of LOGIC: "when [SYSTEM MUTE] is pressed", its value, and "set [SYSTEM MUTE] to".
//! - A parameter of the Tap (`touchpanel/<id>`). Thus IS-07, IS-12 and the API (Application Programming Interface) card
//!   have it too.
//! - Optionally bound to another parameter (`path`). It then shows and drives that parameter, as a STREAM DECK key does.
//!
//! Events: each press, release and change gets a number (events.rs). LOGIC reads the events after the last number that
//! it saw. Thus a short press is never lost between two reads.
//!
//! This file holds the state and the actions. Other files:
//! - control.rs: the kinds of control, their defaults and the clean-up of a control or a page.
//! - events.rs: the numbered list of what the user did.
//! - store.rs: the settings in touchpanel.json beside the log.
//! - plugin.rs: the plugin that connects the crate to the Tap host, and the parameters.
//!
//! API (POST /api/touchpanel, the reply is the whole panel):
//! - {"press": {"id": "button-1", "down": true}}: a button pressed or released.
//! - {"set": {"id": "fader-1", "value": -10}}: a value from a hand, from LOGIC or from a parameter.
//! - {"page": 1} · {"new_page": "LIGHTS"} · {"name_page": {"page": 1, "name": "LIGHTS"}} · {"delete_page": 1}
//! - {"add": {"kind": "button", "x": 2, "y": 3}} · {"edit": {"id": "button-1", "label": "GO", "x": 4}}
//! - {"copy": "button-1"} · {"delete": "button-1"}

mod control;
mod events;
mod plugin;
mod store;
pub use control::{default_pages, COLUMNS, ROWS};
pub use plugin::plug;
pub use store::start;

use control::{clean, coerce, make, place, KINDS};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, MutexGuard, OnceLock};
use store::save;

/// The most pages. Why: a limit for the file and the `touchpanel/page` parameter.
pub const MOST_PAGES: usize = 32;
/// The most controls on a page. Why: a limit for the file and for the glass.
pub const MOST_CONTROLS: usize = 128;

/// The pages, the page shown and the live values. Why: the API, LOGIC and the file share this state through one mutex.
pub(crate) struct State {
    pub page: usize,
    pub pages: Vec<Value>,
    /// The number for the next control. It only increases, so that no id is used two times.
    pub next: u64,
    /// The value of each control that is not bound (a bound control shows its parameter).
    pub values: HashMap<String, Value>,
    /// The buttons that a hand holds down now.
    pub held: HashSet<String>,
    pub events: events::Events,
}

/// Gives the panel's one state. Why: all parts share it. A panic in another thread must not stop the panel.
pub(crate) fn panel_state() -> MutexGuard<'static, State> {
    static PANEL_STATE: OnceLock<Mutex<State>> = OnceLock::new();
    PANEL_STATE
        .get_or_init(|| {
            let (pages, next) = default_pages();
            Mutex::new(State { page: 0, pages, next, values: HashMap::new(), held: HashSet::new(), events: events::Events::new() })
        })
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl State {
    /// Gives each control of each page. Why: the values, the parameters and the events go over all of them.
    pub(crate) fn controls(&self) -> impl Iterator<Item = &Value> {
        self.pages.iter().flat_map(|page| page["controls"].as_array().into_iter().flatten())
    }
    /// Gives the control `id`. Why: each action names its control by the id.
    fn find(&self, id: &str) -> Option<Value> {
        self.controls().find(|control| control["id"] == id).cloned()
    }
    /// Forgets the value, the hand and the last seen value of each control that is on no page. Why: a deleted control
    /// never comes back, so its state would only fill the memory.
    fn forget_deleted(&mut self) {
        let left: HashSet<String> = self.controls().filter_map(|control| control["id"].as_str().map(String::from)).collect();
        self.values.retain(|id, _| left.contains(id));
        self.held.retain(|id| left.contains(id));
        self.events.keep(&left);
    }
    /// Gives the list of controls of the page that has control `id`. Why: edit, copy and delete change that list.
    fn home_of(&mut self, id: &str) -> Option<&mut Vec<Value>> {
        self.pages
            .iter_mut()
            .filter_map(|page| page["controls"].as_array_mut())
            .find(|controls| controls.iter().any(|control| control["id"] == id))
    }
}

/// Gives the value that control `control` shows: its parameter when it is bound, else its own value. A MOMENTARY button
/// that a hand holds is true. Why: the face, LOGIC and the registry show the same value.
fn shown(control: &Value) -> Value {
    let id = control["id"].as_str().unwrap_or_default();
    if let Some(path) = control["path"].as_str() {
        return wbs_plugin::params::value(path); // No lock held: the registry has its own.
    }
    let state = panel_state();
    if control["mode"] != "latch" && state.held.contains(id) {
        return json!(true);
    }
    state.values.get(id).cloned().unwrap_or_else(|| coerce(control, &Value::Null))
}

/// Gives the value of each control, by its id. Why: GET /api/touchpanel/values and the events give it.
fn all_values() -> Map<String, Value> {
    let list: Vec<Value> = panel_state().controls().cloned().collect();
    list.iter().map(|control| (control["id"].as_str().unwrap_or_default().to_string(), shown(control))).collect()
}

/// GET /api/touchpanel: the pages, the page shown, the size of the glass and the kinds. `rev` increases at each change:
/// the face ignores an answer that is older than its last POST.
pub fn status() -> Value {
    let state = panel_state();
    json!({"rev": state.events.sequence(), "page": state.page, "pages": state.pages, "cols": COLUMNS, "rows": ROWS, "kinds": KINDS})
}

/// GET /api/touchpanel/values: the page shown and the value of each control. `look`: a person looks, so the registry
/// reads at its quick rate. Why: the registry itself reads this route too, and its own read must not be a want.
pub fn values(look: bool) -> Value {
    if look {
        wbs_plugin::params::want();
    }
    let revision = panel_state().events.sequence(); // Before the values, so that `rev` never promises a value that is not there.
    json!({"rev": revision, "page": panel_state().page, "by": all_values()})
}

/// GET /api/touchpanel/events?since=`number`: what happened after that event, the last number, and all the values.
/// Without `since`: no events, only the last number (the start of a reader). Why: LOGIC reads it at each tick.
pub fn events(since: Option<u64>) -> Value {
    // A bound control can change from another place: compare its value with the last one.
    let values = all_values();
    let mut state = panel_state();
    if state.controls().any(|control| control["path"].is_string()) {
        wbs_plugin::params::want();
        let bound: Vec<String> = state.controls().filter(|control| control["path"].is_string()).filter_map(|control| control["id"].as_str().map(String::from)).collect();
        for id in bound {
            // a control that another request added after the values were read has none yet
            if let Some(value) = values.get(&id) {
                state.events.sense(&id, value);
            }
        }
    }
    json!({"seq": state.events.sequence(), "events": since.map(|number| state.events.after(number)).unwrap_or_default(), "values": values})
}

/// Sets control `id` to `value`. A bound control sets its parameter. A value with no change makes no event.
/// Why: a hand on a fader, LOGIC's "set" block and the parameter registry all come here.
pub fn set(id: &str, value: &Value) -> Result<(), String> {
    let control = panel_state().find(id).ok_or_else(|| format!("no control {id}"))?;
    if let Some(path) = control["path"].as_str() {
        if control["kind"] == "meter" || control["kind"] == "lamp" {
            return Err(format!("{id} shows {path}: it cannot be set"));
        }
        wbs_plugin::params::set(path, value)?;
        let now = wbs_plugin::params::value(path);
        panel_state().events.sense(id, &now);
        return Ok(());
    }
    let coerced = coerce(&control, value);
    let mut state = panel_state();
    let old = state.values.insert(id.to_string(), coerced.clone()).unwrap_or_else(|| coerce(&control, &Value::Null));
    if old != coerced {
        state.events.push(id, "change", &coerced);
    }
    Ok(())
}

/// A button pressed (`down`) or released. The press is an event at once. Then a LATCH button changes its value, and a
/// MOMENTARY button is on while it is held. A bound button does the same to its parameter (an action fires).
/// Why: "the buttons should become actions in the scratch": the event starts the LOGIC program.
pub fn press(id: &str, down: bool) -> Result<(), String> {
    use wbs_plugin::params::{self, Kind};
    let control = panel_state().find(id).filter(|control| control["kind"] == "button").ok_or_else(|| format!("no button {id}"))?;
    let latch = control["mode"] == "latch";
    {
        let mut state = panel_state();
        // A second "down" of a held button (two hands, a repeat) is not a new press; a release without a press is nothing.
        let new = if down { state.held.insert(id.to_string()) } else { state.held.remove(id) };
        if !new {
            return Ok(());
        }
        state.events.push(id, if down { "press" } else { "release" }, &json!(down));
    }
    if let Some(path) = control["path"].as_str() {
        let kind = params::find(path).ok_or_else(|| format!("no parameter {path}"))?.param.kind;
        return match kind {
            Kind::Action if down => params::set(path, &Value::Null).map(|_| ()),
            Kind::Bool if latch && down => set(id, &json!(params::value(path) != json!(true))),
            Kind::Bool if !latch => set(id, &json!(down)),
            _ => Ok(()),
        };
    }
    if latch && down {
        let now = shown(&control) == json!(true);
        return set(id, &json!(!now));
    }
    Ok(())
}

/// Gives the page number in `value`, when there is such a page. Why: name_page, delete_page and add name a page.
fn page_number(value: &Value, page_count: usize) -> Result<usize, String> {
    value.as_u64().map(|page| page as usize).filter(|page| *page < page_count).ok_or_else(|| format!("page: 0 … {}", page_count - 1))
}

/// Applies one POST /api/touchpanel (the actions are in the head of this file). The reply is the panel (`status`).
pub fn post(body: &Map<String, Value>) -> Result<Value, String> {
    // The live actions: they change no page, so they write no file.
    if let Some(pressed) = body.get("press") {
        press(pressed["id"].as_str().ok_or("press.id: the control")?, pressed["down"].as_bool().unwrap_or(true))?;
    }
    if let Some(setting) = body.get("set") {
        set(setting["id"].as_str().ok_or("set.id: the control")?, &setting["value"])?;
    }
    let mut changed = false;
    if let Some(page) = body.get("page") {
        let mut state = panel_state();
        state.page = page_number(page, state.pages.len())?;
        changed = true;
    }
    if let Some(new_page) = body.get("new_page") {
        let mut state = panel_state();
        if state.pages.len() >= MOST_PAGES {
            return Err(format!("at most {MOST_PAGES} pages"));
        }
        let name = control::text(new_page, &format!("PAGE {}", state.pages.len() + 1), 16);
        state.pages.push(json!({"name": name, "controls": []}));
        state.page = state.pages.len() - 1;
        changed = true;
    }
    if let Some(naming) = body.get("name_page") {
        let mut state = panel_state();
        let page_index = page_number(&naming["page"], state.pages.len())?;
        let old = state.pages[page_index]["name"].as_str().unwrap_or_default().to_string();
        state.pages[page_index]["name"] = json!(control::text(&naming["name"], &old, 16));
        changed = true;
    }
    if let Some(deleted_page) = body.get("delete_page") {
        let mut state = panel_state();
        if state.pages.len() < 2 {
            return Err("the panel keeps at least one page".into());
        }
        let page_index = page_number(deleted_page, state.pages.len())?;
        state.pages.remove(page_index);
        state.page = state.page.min(state.pages.len() - 1);
        state.forget_deleted();
        changed = true;
    }
    if let Some(adding) = body.get("add") {
        let mut state = panel_state();
        let page_index = if adding["page"].is_null() { state.page } else { page_number(&adding["page"], state.pages.len())? };
        let control = make(adding["kind"].as_str().unwrap_or_default(), state.next).ok_or_else(|| format!("add.kind: one of {}", KINDS.join(", ")))?;
        let control = clean(&merge(control, adding))?;
        add(&mut state, page_index, control)?;
        changed = true;
    }
    if let Some(id) = body.get("copy").and_then(Value::as_str) {
        let mut state = panel_state();
        let mut control = state.find(id).ok_or_else(|| format!("no control {id}"))?;
        let page_index = state
            .pages
            .iter()
            .position(|page| page["controls"].as_array().is_some_and(|controls| controls.iter().any(|other| other["id"] == id)))
            .unwrap_or(0);
        control["id"] = json!(format!("{}-{}", control["kind"].as_str().unwrap_or_default(), state.next));
        control["x"] = json!(control["x"].as_i64().unwrap_or(0) + 1);
        control["y"] = json!(control["y"].as_i64().unwrap_or(0) + 1);
        add(&mut state, page_index, clean(&control)?)?;
        changed = true;
    }
    if let Some(editing) = body.get("edit") {
        let id = editing["id"].as_str().ok_or("edit.id: the control")?.to_string();
        let mut state = panel_state();
        let old = state.find(&id).ok_or_else(|| format!("no control {id}"))?;
        let control = clean(&merge(old, editing))?;
        if let Some(kept) = state.home_of(&id).and_then(|controls| controls.iter_mut().find(|other| other["id"] == *id)) {
            *kept = control.clone();
        }
        // The value stays, inside the new range.
        if let Some(now) = state.values.get(&id).cloned() {
            state.values.insert(id, coerce(&control, &now));
        }
        changed = true;
    }
    if let Some(id) = body.get("delete").and_then(Value::as_str) {
        let mut state = panel_state();
        state.home_of(id).ok_or_else(|| format!("no control {id}"))?.retain(|control| control["id"] != id);
        state.forget_deleted();
        changed = true;
    }
    if changed {
        panel_state().events.bump();
        save();
        plugin::declare();
    }
    Ok(status())
}

/// Puts the fields of `fields` over control `control`. The id and the kind do not change. Why: `add` and `edit` send
/// only what differs.
fn merge(mut control: Value, fields: &Value) -> Value {
    for (key, field) in fields.as_object().into_iter().flatten() {
        if key != "id" && key != "kind" && key != "page" {
            control[key] = field.clone();
        }
    }
    control
}

/// Adds control `control` to page `page_index`, on a free place, and takes its number. Why: `add` and `copy` end the same way.
fn add(state: &mut State, page_index: usize, mut control: Value) -> Result<(), String> {
    let controls = state.pages[page_index]["controls"].as_array_mut().ok_or("the page has no controls")?;
    if controls.len() >= MOST_CONTROLS {
        return Err(format!("at most {MOST_CONTROLS} controls on a page"));
    }
    place(controls, &mut control);
    controls.push(control);
    state.next += 1;
    Ok(())
}

#[cfg(test)]
mod tests;
