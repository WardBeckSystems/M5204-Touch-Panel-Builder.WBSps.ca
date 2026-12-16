// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The events: a numbered list of each press, release and change.
//!
//! Why: LOGIC reads the panel ten times each second. A button that a hand presses and releases between two reads has
//! the same value at both. The list keeps the press, so that the program always runs.

use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::time::{SystemTime, UNIX_EPOCH};

/// The number of events kept. Why: LOGIC reads each 100 ms; this is many seconds of a fader in a fast hand.
const KEEP: usize = 1024;

/// The list and the last value of each bound control. Why: lib.rs holds it in the panel's state.
pub(crate) struct Events {
    list: VecDeque<(u64, Value)>,
    seq: u64,
    /// The last value seen of each bound control.
    seen: HashMap<String, Value>,
}

impl Events {
    /// Makes an empty list. The numbers start at the clock (ms), so that they also increase over a restart of the Tap.
    /// Why: a reader that stayed up then does not wait for the old number.
    pub(crate) fn new() -> Events {
        let seq = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(1);
        Events { list: VecDeque::new(), seq, seen: HashMap::new() }
    }
    /// Gives the number of the last event.
    pub(crate) fn seq(&self) -> u64 {
        self.seq
    }
    /// Counts a change of the pages. It is not an event for LOGIC. Why: `rev` in the answers.
    pub(crate) fn bump(&mut self) {
        self.seq += 1;
    }
    /// Adds an event of control `id`: "press", "release" or "change".
    pub(crate) fn push(&mut self, id: &str, what: &str, value: &Value) {
        self.seq += 1;
        self.list.push_back((self.seq, json!({"seq": self.seq, "id": id, "what": what, "value": value})));
        if self.list.len() > KEEP {
            self.list.pop_front();
        }
    }
    /// Adds a "change" when the value of a bound control differs from the last one. The first value is not a change.
    /// Why: the parameter can change from another place (its own module, MIDI, another page).
    pub(crate) fn sense(&mut self, id: &str, v: &Value) {
        if v.is_null() {
            return;
        }
        if self.seen.insert(id.to_string(), v.clone()).is_some_and(|old| old != *v) {
            self.push(id, "change", v);
        }
    }
    /// Gives the events after number `n`, oldest first.
    pub(crate) fn after(&self, n: u64) -> Vec<Value> {
        self.list.iter().filter(|(s, _)| *s > n).map(|(_, v)| v.clone()).collect()
    }
}
