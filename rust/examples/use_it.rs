// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! Uses the panel without a Tap: presses a button, moves a fader, and reads what a program would see.
//! Run it with `cargo run -p wbs-touchpanel --example use_it`.

use wbs_touchpanel::{events, press, set, values};

fn main() -> Result<(), String> {
    let start = events(None)["seq"].as_u64();
    press("button-4", true)?; // SYSTEM MUTE of the first page: a LATCH button.
    press("button-4", false)?;
    set("fader-1", &(-10).into())?; // `MASTER VOL`, in decibels.

    assert_eq!(values(false)["by"]["button-4"], true);
    for event in events(start)["events"].as_array().into_iter().flatten() {
        println!("{} {} {}", event["id"], event["what"], event["value"]);
    }
    Ok(())
}
