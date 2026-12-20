// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The settings file: the pages, the page shown and the next control number, in touchpanel.json beside the Tap's log.
//!
//! Why a separate file: the file input and output is one job. lib.rs holds the state and the actions.

use crate::control::{clean, text};
use crate::{panel_state, MOST_CONTROLS, MOST_PAGES};
use serde_json::{json, Value};
use std::path::PathBuf;

/// Gives the path of touchpanel.json (beside the log). Why: `save` and `start` use the same file.
fn file() -> PathBuf {
    wbs_log::log_path().with_file_name("touchpanel.json")
}

/// Writes the panel. Why: it must stay after a restart of the Tap. An error goes to the log; the state does not change.
pub(crate) fn save() {
    let saved = { let state = panel_state(); json!({"page": state.page, "next": state.next, "pages": state.pages}) };
    // Write the whole file, then rename it over the old file. Thus a crash never leaves half a file.
    let temporary = file().with_extension("json.new");
    let written = std::fs::write(&temporary, serde_json::to_string_pretty(&saved).unwrap_or_default()).and_then(|_| std::fs::rename(&temporary, file()));
    if let Err(error) = written {
        wbs_log::warn("touchpanel", &format!("could not save {}: {error}", file().display()));
    }
}

/// Gives the saved pages made correct, and the next number: above each number in use. A wrong control is left out, with
/// a line in the log. Why: a file that was edited by hand must not stop the panel or give one id to two controls.
pub(crate) fn read(saved: &Value) -> Option<(Vec<Value>, u64)> {
    let mut next = saved["next"].as_u64().unwrap_or(1);
    let mut ids = std::collections::HashSet::new();
    let pages: Vec<Value> = saved["pages"]
        .as_array()?
        .iter()
        .take(MOST_PAGES)
        .enumerate()
        .map(|(page_index, page)| {
            let mut list = Vec::new();
            for given in page["controls"].as_array().into_iter().flatten().take(MOST_CONTROLS) {
                match clean(given) {
                    Ok(control) if ids.insert(control["id"].as_str().unwrap_or_default().to_string()) => {
                        let number = control["id"].as_str().and_then(|id| id.rsplit('-').next()).and_then(|tail| tail.parse::<u64>().ok());
                        next = next.max(number.map_or(0, |used| used.saturating_add(1)));
                        list.push(control);
                    }
                    Ok(control) => wbs_log::warn("touchpanel", &format!("left out a second {}", control["id"])),
                    Err(error) => wbs_log::warn("touchpanel", &format!("left out a control: {error}")),
                }
            }
            json!({"name": text(&page["name"], &format!("PAGE {}", page_index + 1), 16), "controls": list})
        })
        .collect();
    (!pages.is_empty()).then_some((pages, next))
}

/// Reads the saved panel into the state. Without a file, the state keeps the example page.
/// Why: plugin.rs calls it when the Tap plugs the module in, before it declares the parameters.
pub fn start() {
    let Some(saved) = std::fs::read_to_string(file()).ok().and_then(|text| serde_json::from_str::<Value>(&text).ok()) else { return };
    let Some((pages, next)) = read(&saved) else { return };
    let mut state = panel_state();
    state.page = (saved["page"].as_u64().unwrap_or(0) as usize).min(pages.len() - 1);
    (state.pages, state.next) = (pages, next);
}
