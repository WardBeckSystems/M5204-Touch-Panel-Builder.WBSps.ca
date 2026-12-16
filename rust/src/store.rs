// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The settings file: the pages, the page shown and the next control number, in touchpanel.json beside the Tap's log.
//!
//! Why a separate file: the file I/O is one job. lib.rs holds the state and the actions.

use crate::control::{clean, text};
use crate::{st, MAX_CONTROLS, MAX_PAGES};
use serde_json::{json, Value};
use std::path::PathBuf;

/// Gives the path of touchpanel.json (beside the log). Why: `save` and `start` use the same file.
fn file() -> PathBuf {
    wbs_log::log_path().with_file_name("touchpanel.json")
}

/// Writes the panel. Why: it must stay after a restart of the Tap. An error goes to the log; the state does not change.
pub(crate) fn save() {
    let v = { let s = st(); json!({"page": s.page, "next": s.next, "pages": s.pages}) };
    // Write the whole file, then rename it over the old file. Thus a crash never leaves half a file.
    let tmp = file().with_extension("json.new");
    let ok = std::fs::write(&tmp, serde_json::to_string_pretty(&v).unwrap_or_default()).and_then(|_| std::fs::rename(&tmp, file()));
    if let Err(e) = ok {
        wbs_log::warn("touchpanel", &format!("could not save {}: {e}", file().display()));
    }
}

/// Gives the saved pages made correct, and the next number: above each number in use. A wrong control is left out, with
/// a line in the log. Why: a file that was edited by hand must not stop the panel or give one id to two controls.
pub(crate) fn read(v: &Value) -> Option<(Vec<Value>, u64)> {
    let mut next = v["next"].as_u64().unwrap_or(1);
    let mut ids = std::collections::HashSet::new();
    let pages: Vec<Value> = v["pages"]
        .as_array()?
        .iter()
        .take(MAX_PAGES)
        .enumerate()
        .map(|(n, p)| {
            let mut list = Vec::new();
            for c in p["controls"].as_array().into_iter().flatten().take(MAX_CONTROLS) {
                match clean(c) {
                    Ok(c) if ids.insert(c["id"].as_str().unwrap_or_default().to_string()) => {
                        let no = c["id"].as_str().and_then(|s| s.rsplit('-').next()).and_then(|s| s.parse::<u64>().ok());
                        next = next.max(no.map_or(0, |x| x.saturating_add(1)));
                        list.push(c);
                    }
                    Ok(c) => wbs_log::warn("touchpanel", &format!("left out a second {}", c["id"])),
                    Err(e) => wbs_log::warn("touchpanel", &format!("left out a control: {e}")),
                }
            }
            json!({"name": text(&p["name"], &format!("PAGE {}", n + 1), 16), "controls": list})
        })
        .collect();
    (!pages.is_empty()).then_some((pages, next))
}

/// Reads the saved panel into the state. Without a file, the state keeps the example page.
/// Why: plugin.rs calls it when the Tap plugs the module in, before it declares the parameters.
pub fn start() {
    let Some(v) = std::fs::read_to_string(file()).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) else { return };
    let Some((pages, next)) = read(&v) else { return };
    let mut s = st();
    s.page = (v["page"].as_u64().unwrap_or(0) as usize).min(pages.len() - 1);
    (s.pages, s.next) = (pages, next);
}
