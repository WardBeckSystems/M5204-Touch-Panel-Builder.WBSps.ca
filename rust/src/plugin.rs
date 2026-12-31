// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The plugin for the Tap host: the routes /api/touchpanel, /api/touchpanel/values and /api/touchpanel/events, the
//! devices list, and one parameter for each control.
//!
//! Why a separate file: the host contract (wbs-plugin) stays apart from the panel's state. Used by: lib.rs (`plug`),
//! the host (it calls `wbs_touchpanel::plug`).

use wbs_plugin::params::Parameter;
use wbs_plugin::reply::loads_object;
use wbs_plugin::{json_reply, Plugin, RouteResult};

/// The TOUCH PANEL BUILDER plugin. Why: the host routes /api/touchpanel to it.
struct TouchPanelPlugin;

impl Plugin for TouchPanelPlugin {
    wbs_plugin::endpoints!();
    /// The plugin's name. Why: the host lists and logs plugins by name.
    fn name(&self) -> &'static str {
        "touchpanel"
    }
    /// One device: the panel. Why: the devices list (Discovery, NMOS (Networked Media Open Specifications)) shows it.
    fn devices(&self) -> Vec<wbs_plugin::Device> {
        let state = crate::panel_state();
        vec![wbs_plugin::Device {
            id: "touchpanel".into(),
            label: "TOUCH PANEL".into(),
            kind: "control-surface".into(),
            on: true,
            writes: vec![],
            reads: vec![],
            endpoints: vec!["/api/touchpanel".into()],
            extra: serde_json::json!({"page": state.page, "pages": state.pages.len(), "controls": state.controls().count()}),
        }]
    }
    /// Answers the GET routes. `?look=1` on /values: a person looks. Why: the face, the registry and LOGIC read them.
    fn get(&self, path: &str, query: &str) -> Option<RouteResult> {
        let query_value = |key: &str| query.split('&').find_map(|pair| pair.strip_prefix(key)?.strip_prefix('='));
        match path {
            "/api/touchpanel" => Some(Ok(json_reply(&crate::status()))),
            "/api/touchpanel/values" => Some(Ok(json_reply(&crate::values(query_value("look").is_some())))),
            "/api/touchpanel/events" => Some(Ok(json_reply(&crate::events(query_value("since").and_then(|since| since.parse().ok()))))),
            _ => None,
        }
    }
    /// Answers POST /api/touchpanel. Why: the face, LOGIC and the API (Application Programming Interface) card change the panel here.
    fn post(&self, path: &str, body: &str) -> Option<RouteResult> {
        (path == "/api/touchpanel").then(|| loads_object(body).and_then(|posted| crate::post(&posted)).map(|reply| json_reply(&reply)))
    }
}

/// Plugs TOUCH PANEL BUILDER into the host, reads the saved panel and declares its parameters. Why: the host calls it at the start.
pub fn plug() {
    wbs_plugin::register(&TouchPanelPlugin);
    crate::start();
    declare();
}

/// Declares the parameters. The registry keeps each path that it has, so only the new controls are added. A deleted
/// control stays in the registry without a value until the Tap starts again.
/// Why: a control that the user adds is a tally, an IS-12 object and a LOGIC value at once.
pub(crate) fn declare() {
    wbs_plugin::params::declare(params());
}

/// Gives the page and one parameter for each control. A bound control is left out: its parameter is in the registry
/// already. Why: IS-07, IS-12, the API card and LOGIC read this list.
pub fn params() -> Vec<Parameter> {
    const MODULE: &str = "touchpanel";
    let mut out = vec![Parameter::number(MODULE, "touchpanel/page", "TOUCH PANEL · PAGE", 0.0, (crate::MOST_PAGES - 1) as f64, "", 1.0)
        .read("/api/touchpanel/values", "/page")
        .write("/api/touchpanel", r#"{"page": $v}"#)];
    let state = crate::panel_state();
    for control in state.controls().filter(|control| control["path"].is_null()) {
        let id = control["id"].as_str().unwrap_or_default();
        let (path, label) = (format!("touchpanel/{id}"), format!("TOUCH PANEL · {}", control["label"].as_str().unwrap_or(id)));
        let field = |key: &str| control[key].as_f64().unwrap_or(0.0);
        let parameter = match control["kind"].as_str().unwrap_or_default() {
            "button" | "lamp" => Parameter::boolean(MODULE, path, label),
            "selector" => {
                let options: Vec<&str> = control["options"].as_array().into_iter().flatten().filter_map(|option| option.as_str()).collect();
                Parameter::options(MODULE, path, label, &options)
            }
            _ => Parameter::number(MODULE, path, label, field("min"), field("max"), unit(control["unit"].as_str().unwrap_or_default()), field("step")),
        };
        out.push(parameter.read("/api/touchpanel/values", format!("/by/{id}")).write("/api/touchpanel", format!(r#"{{"set": {{"id": "{id}", "value": $v}}}}"#)));
    }
    out
}

/// Gives the unit as the registry keeps it (a fixed text), or none for a unit that it does not know. Why: `Param::number` takes a `&'static str`.
fn unit(given: &str) -> &'static str {
    ["dB", "%", "Hz", "kHz", "ms", "s", "BPM"].into_iter().find(|known| known.eq_ignore_ascii_case(given)).unwrap_or("")
}
