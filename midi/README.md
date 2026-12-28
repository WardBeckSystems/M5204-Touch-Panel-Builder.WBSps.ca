# MIDI 2.0 profile: Touch-Panel-Builder.WBSps.ca

Draft, under the development manufacturer identifier 7D. Written by `tools/midi2_profiles.py`; do not edit by hand.

## Profile messages (universal System Exclusive sub-ID 2)

| Sub-ID | Message |
|---|---|
| `20` | Profile Inquiry |
| `21` | Reply to Profile Inquiry |
| `22` | Set Profile On |
| `23` | Set Profile Off |
| `24` | Profile Enabled Report |
| `25` | Profile Disabled Report |

## touchpanel (bucket LOGIC, 22)

Profile `7D 00 00 16 01`. Resources: ResourceList, DeviceInfo, State, X-Blocks.

Blocks and connections: [BLOCKS.md](../BLOCKS.md).

| Parameter | Kind |
|---|---|
| `touchpanel/button-4` | bool |
| `touchpanel/button-5` | bool |
| `touchpanel/button-6` | bool |
| `touchpanel/fader-1` | number |
| `touchpanel/knob-7` | number |
| `touchpanel/lamp-8` | bool |
| `touchpanel/meter-2` | number |
| `touchpanel/meter-3` | number |
| `touchpanel/page` | number |
