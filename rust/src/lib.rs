// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! TOUCH PANEL BUILDER: pages of controls that the user puts on a sheet of glass. The XTM shows it as the LOGIC →
//! TOUCH PANEL BUILDER rack.
//!
//! Why: the user asked for it (user, 2026-12-16: "I would like to create a module under the logic controller called
//! Touch Panel Builder", "the buttons should become actions in the scratch"). The model is the Touch Panel Builder of
//! APK:OS.
//!
//! Each control has an id that never changes and is never used again ("button-3"). Thus a LOGIC block that names the
//! control stays correct when the user renames or moves it. Each control is:
//! - A block of LOGIC: "when [SYSTEM MUTE] is pressed", its value, and "set [SYSTEM MUTE] to".
//! - A parameter of the Tap (`touchpanel/<id>`). Thus IS-07, IS-12 and the API card have it too.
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
pub use control::{default_pages, COLS, ROWS};
pub use plugin::plug;
pub use store::start;

use control::{clean, coerce, make, place, KINDS};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, MutexGuard, OnceLock};
use store::save;

/// The maximum number of pages. Why: a limit for the file and the `touchpanel/page` parameter.
pub const MAX_PAGES: usize = 32;
/// The maximum number of controls on a page. Why: a limit for the file and for the glass.
pub const MAX_CONTROLS: usize = 128;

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
pub(crate) fn st() -> MutexGuard<'static, State> {
    static S: OnceLock<Mutex<State>> = OnceLock::new();
    S.get_or_init(|| {
        let (pages, next) = default_pages();
        Mutex::new(State { page: 0, pages, next, values: HashMap::new(), held: HashSet::new(), events: events::Events::new() })
    })
    .lock()
    .unwrap_or_else(|e| e.into_inner())
}

impl State {
    /// Gives each control of each page. Why: the values, the parameters and the events go over all of them.
    pub(crate) fn controls(&self) -> impl Iterator<Item = &Value> {
        self.pages.iter().flat_map(|p| p["controls"].as_array().into_iter().flatten())
    }
    /// Gives the control `id`. Why: each action names its control by the id.
    fn find(&self, id: &str) -> Option<Value> {
        self.controls().find(|c| c["id"] == id).cloned()
    }
    /// Gives the list of controls of the page that has control `id`. Why: edit, copy and delete change that list.
    fn home_of(&mut self, id: &str) -> Option<&mut Vec<Value>> {
        self.pages.iter_mut().filter_map(|p| p["controls"].as_array_mut()).find(|a| a.iter().any(|c| c["id"] == id))
    }
}

/// Gives the value that control `c` shows: its parameter when it is bound, else its own value. A MOMENTARY button that a hand
/// holds is true. Why: the face, LOGIC and the registry show the same value.
fn shown(c: &Value) -> Value {
    let id = c["id"].as_str().unwrap_or_default();
    if let Some(p) = c["path"].as_str() {
        return wbs_plugin::params::value(p); // No lock held: the registry has its own.
    }
    let s = st();
    if c["mode"] != "latch" && s.held.contains(id) {
        return json!(true);
    }
    s.values.get(id).cloned().unwrap_or_else(|| coerce(c, &Value::Null))
}

/// Gives the value of each control, by its id. Why: GET /api/touchpanel/values and the events give it.
fn all_values() -> Map<String, Value> {
    let list: Vec<Value> = st().controls().cloned().collect();
    list.iter().map(|c| (c["id"].as_str().unwrap_or_default().to_string(), shown(c))).collect()
}

/// GET /api/touchpanel: the pages, the page shown, the size of the glass and the kinds. `rev` increases at each change:
/// the face ignores an answer that is older than its last POST.
pub fn status() -> Value {
    let s = st();
    json!({"rev": s.events.seq(), "page": s.page, "pages": s.pages, "cols": COLS, "rows": ROWS, "kinds": KINDS})
}

/// GET /api/touchpanel/values: the page shown and the value of each control. `look`: a person looks, so the registry
/// reads at its quick rate. Why: the registry itself reads this route too, and its own read must not be a want.
pub fn values(look: bool) -> Value {
    if look {
        wbs_plugin::params::want();
    }
    let rev = st().events.seq(); // Before the values, so that `rev` never promises a value that is not there.
    json!({"rev": rev, "page": st().page, "by": all_values()})
}

/// GET /api/touchpanel/events?since=n: what happened after event `n`, the last number, and all the values.
/// Without `since`: no events, only the last number (the start of a reader). Why: LOGIC reads it at each tick.
pub fn events(since: Option<u64>) -> Value {
    // A bound control can change from another place: compare its value with the last one.
    let values = all_values();
    let mut s = st();
    if s.controls().any(|c| c["path"].is_string()) {
        wbs_plugin::params::want();
        let bound: Vec<String> = s.controls().filter(|c| c["path"].is_string()).filter_map(|c| c["id"].as_str().map(String::from)).collect();
        for id in bound {
            let v = values[&id].clone();
            s.events.sense(&id, &v);
        }
    }
    json!({"seq": s.events.seq(), "events": since.map(|n| s.events.after(n)).unwrap_or_default(), "values": values})
}

/// Sets control `id` to `value`. A bound control sets its parameter. A value with no change makes no event.
/// Why: a hand on a fader, LOGIC's "set" block and the parameter registry all come here.
pub fn set(id: &str, value: &Value) -> Result<(), String> {
    let c = st().find(id).ok_or_else(|| format!("no control {id}"))?;
    if let Some(p) = c["path"].as_str() {
        if c["kind"] == "meter" || c["kind"] == "lamp" {
            return Err(format!("{id} shows {p}: it cannot be set"));
        }
        wbs_plugin::params::set(p, value)?;
        let v = wbs_plugin::params::value(p);
        st().events.sense(id, &v);
        return Ok(());
    }
    let v = coerce(&c, value);
    let mut s = st();
    let old = s.values.insert(id.to_string(), v.clone()).unwrap_or_else(|| coerce(&c, &Value::Null));
    if old != v {
        s.events.push(id, "change", &v);
    }
    Ok(())
}

/// A button pressed (`down`) or released. The press is an event at once. Then a LATCH button changes its value, and a
/// MOMENTARY button is on while it is held. A bound button does the same to its parameter (an action fires).
/// Why: "the buttons should become actions in the scratch": the event starts the LOGIC program.
pub fn press(id: &str, down: bool) -> Result<(), String> {
    use wbs_plugin::params::{self, Kind};
    let c = st().find(id).filter(|c| c["kind"] == "button").ok_or_else(|| format!("no button {id}"))?;
    let latch = c["mode"] == "latch";
    {
        let mut s = st();
        // A second "down" of a held button (two hands, a repeat) is not a new press; a release without a press is nothing.
        let new = if down { s.held.insert(id.to_string()) } else { s.held.remove(id) };
        if !new {
            return Ok(());
        }
        s.events.push(id, if down { "press" } else { "release" }, &json!(down));
    }
    if let Some(p) = c["path"].as_str() {
        let kind = params::find(p).ok_or_else(|| format!("no parameter {p}"))?.param.kind;
        return match kind {
            Kind::Action if down => params::set(p, &Value::Null).map(|_| ()),
            Kind::Bool if latch && down => set(id, &json!(params::value(p) != json!(true))),
            Kind::Bool if !latch => set(id, &json!(down)),
            _ => Ok(()),
        };
    }
    if latch && down {
        let now = shown(&c) == json!(true);
        return set(id, &json!(!now));
    }
    Ok(())
}

/// Gives the page number in `v`, when there is such a page. Why: name_page, delete_page and add name a page.
fn page_no(v: &Value, n: usize) -> Result<usize, String> {
    v.as_u64().map(|p| p as usize).filter(|p| *p < n).ok_or_else(|| format!("page: 0 … {}", n - 1))
}

/// Applies one POST /api/touchpanel (the actions are in the head of this file). The reply is the panel (`status`).
pub fn post(d: &Map<String, Value>) -> Result<Value, String> {
    // The live actions: they change no page, so they write no file.
    if let Some(p) = d.get("press") {
        press(p["id"].as_str().ok_or("press.id: the control")?, p["down"].as_bool().unwrap_or(true))?;
    }
    if let Some(p) = d.get("set") {
        set(p["id"].as_str().ok_or("set.id: the control")?, &p["value"])?;
    }
    let mut changed = false;
    if let Some(v) = d.get("page") {
        let mut s = st();
        s.page = page_no(v, s.pages.len())?;
        changed = true;
    }
    if let Some(v) = d.get("new_page") {
        let mut s = st();
        if s.pages.len() >= MAX_PAGES {
            return Err(format!("at most {MAX_PAGES} pages"));
        }
        let name = control::text(v, &format!("PAGE {}", s.pages.len() + 1), 16);
        s.pages.push(json!({"name": name, "controls": []}));
        s.page = s.pages.len() - 1;
        changed = true;
    }
    if let Some(v) = d.get("name_page") {
        let mut s = st();
        let n = page_no(&v["page"], s.pages.len())?;
        let old = s.pages[n]["name"].as_str().unwrap_or_default().to_string();
        s.pages[n]["name"] = json!(control::text(&v["name"], &old, 16));
        changed = true;
    }
    if let Some(v) = d.get("delete_page") {
        let mut s = st();
        if s.pages.len() < 2 {
            return Err("the panel keeps at least one page".into());
        }
        let n = page_no(v, s.pages.len())?;
        s.pages.remove(n);
        s.page = s.page.min(s.pages.len() - 1);
        changed = true;
    }
    if let Some(v) = d.get("add") {
        let mut s = st();
        let n = if v["page"].is_null() { s.page } else { page_no(&v["page"], s.pages.len())? };
        let c = make(v["kind"].as_str().unwrap_or_default(), s.next).ok_or_else(|| format!("add.kind: one of {}", KINDS.join(", ")))?;
        let c = clean(&merge(c, v))?;
        add(&mut s, n, c)?;
        changed = true;
    }
    if let Some(id) = d.get("copy").and_then(Value::as_str) {
        let mut s = st();
        let mut c = s.find(id).ok_or_else(|| format!("no control {id}"))?;
        let n = s.pages.iter().position(|p| p["controls"].as_array().is_some_and(|a| a.iter().any(|x| x["id"] == id))).unwrap_or(0);
        c["id"] = json!(format!("{}-{}", c["kind"].as_str().unwrap_or_default(), s.next));
        c["x"] = json!(c["x"].as_i64().unwrap_or(0) + 1);
        c["y"] = json!(c["y"].as_i64().unwrap_or(0) + 1);
        add(&mut s, n, clean(&c)?)?;
        changed = true;
    }
    if let Some(v) = d.get("edit") {
        let id = v["id"].as_str().ok_or("edit.id: the control")?.to_string();
        let mut s = st();
        let old = s.find(&id).ok_or_else(|| format!("no control {id}"))?;
        let c = clean(&merge(old, v))?;
        if let Some(x) = s.home_of(&id).and_then(|a| a.iter_mut().find(|x| x["id"] == *id)) {
            *x = c.clone();
        }
        // The value stays, inside the new range.
        if let Some(now) = s.values.get(&id).cloned() {
            s.values.insert(id, coerce(&c, &now));
        }
        changed = true;
    }
    if let Some(id) = d.get("delete").and_then(Value::as_str) {
        let mut s = st();
        s.home_of(id).ok_or_else(|| format!("no control {id}"))?.retain(|c| c["id"] != id);
        s.values.remove(id);
        s.held.remove(id);
        changed = true;
    }
    if changed {
        st().events.bump();
        save();
        plugin::declare();
    }
    Ok(status())
}

/// Puts the fields of `v` over control `c`. The id and the kind do not change. Why: `add` and `edit` send only what differs.
fn merge(mut c: Value, v: &Value) -> Value {
    for (k, x) in v.as_object().into_iter().flatten() {
        if k != "id" && k != "kind" && k != "page" {
            c[k] = x.clone();
        }
    }
    c
}

/// Adds control `c` to page `n`, on a free place, and takes its number. Why: `add` and `copy` end the same way.
fn add(s: &mut State, n: usize, mut c: Value) -> Result<(), String> {
    let a = s.pages[n]["controls"].as_array_mut().ok_or("the page has no controls")?;
    if a.len() >= MAX_CONTROLS {
        return Err(format!("at most {MAX_CONTROLS} controls on a page"));
    }
    place(a, &mut c);
    a.push(c);
    s.next += 1;
    Ok(())
}

#[cfg(test)]
mod tests;
