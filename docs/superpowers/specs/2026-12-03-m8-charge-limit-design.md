# M8 — Charge limit on any rooted device: design

Status: draft for the owner, 2026-12-03.

## Intent

An old tablet used as a wall panel stays plugged in all the time, and a battery held at 100 % swells and wears out.
On the owner's Shield K1 a Magisk script (`device/shield-k1/charge-limit.sh`) keeps it between 55 % and 60 % by
switching the charger off and on. That took a day of measuring and a hand-written script.

The owner wants M8 to make the project **usable by other people with other devices**: someone with another rooted
tablet turns the limit on in the app, presses one button to find their charger switch, and is done. The K1 becomes
one entry in a list, not a special case.

Done when: on the owner's K1, with the Magisk script removed, the app alone holds the battery between its two
thresholds, its switch is found by the button, and turning the limit off makes the tablet charge again.

## Goals

- A **Charge limit** section in the native Settings page: on/off, "Stop at" and "Resume at" (defaults 60 % and
  55 %), a **Find the charger switch** button, and a state line.
- A **list of known charger switches** in the app (path, value for on, value for off, a short label), with the K1's
  switch as one line. Adding a device is adding a line.
- **Detection**: the button tries every listed switch that exists on the device, keeps the one that really stops
  charging, and shows which one it found, so the user can report it.
- **The limiter** runs in the app process, with root, and needs no script.

## Non-goals

- Screen-off with root. The device-admin permission (M4) already turns the screen off on any Android 7+ device,
  rooted or not, so root adds nothing. The PLAN's "screen-off as a root feature" is dropped.
- A limit without root: Android has no API for it.
- Editing the limit from the browser editor. Finding the switch needs someone at the device with the charger plugged
  in, and the root grant is a prompt on the device's screen.
- Changes to the Battery widget. It already reads "Plugged in · Held" from the levels (M16).
- Charging schedules (charge to 100 % before a trip, and so on).

## Anti-goals

- A device that no longer charges because the app turned the limit off, crashed or was updated.
- Writing to any file that is not in the list.
- Touching a switch without the user pressing the button or turning the limit on.
- A Magisk "granted" toast every minute.

## Constraints

- Root through `su` (Magisk on the owner's K1; any `su` that accepts `su -c` or commands on stdin).
- The kernel resets every switch to "charging" at boot, so a reboot always gives charging back.
- Some drivers turn charging back on when the cable is replugged (the K1 does), so the limiter must re-write the
  switch, not only write it on a threshold.
- `current_now` has no standard sign or unit: the K1 reports µA, negative while charging; other kernels report mA,
  or positive while charging. ACC failed on the K1 because it guessed the sign wrong.
- Android keeps reporting "Charging" when a switch stops the charger (measured on the K1), so the status cannot tell
  whether the switch worked.

## Approaches

- **A. Hand-written profiles.** One file per device model (path, on and off values), picked by the device's model
  name. Safe, but nothing works on a device without a profile until a user measures it and sends it.
- **B. Detection in the app over a list of known switches.** The button tries each switch that exists, cuts the
  charger a few seconds and watches the current. Works out of the box on many devices; it touches system files, which
  a reboot puts back.
- **Chosen by the owner: B, with the list as the only source.** The list is the "profiles": the K1 is one line, and a
  user whose device is missing adds one line (documented). The app shows what it found so the user can share it.

## Design

### The switch list (`ChargeSwitches.kt`)

`ChargeSwitch(path, on, off, label)`. The first entries:

| Label | Path | On | Off |
|---|---|---|---|
| TI bq2419x (Shield K1) | `/sys/devices/platform/7000c400.i2c/i2c-1/1-006b/charging_state` | `enabled` | `disabled` |
| Generic | `/sys/class/power_supply/battery/charging_enabled` | `1` | `0` |
| Generic | `/sys/class/power_supply/battery/battery_charging_enabled` | `1` | `0` |
| Qualcomm | `/sys/class/power_supply/battery/input_suspend` | `0` | `1` |
| Samsung | `/sys/class/power_supply/battery/store_mode` | `0` | `1` |
| Samsung | `/sys/class/power_supply/battery/batt_slate_mode` | `0` | `1` |
| MediaTek | `/sys/class/power_supply/battery/charge_disable` | `0` | `1` |
| Generic | `/sys/class/power_supply/ac/charging_enabled` | `1` | `0` |

The builder may add entries that are documented elsewhere (ACC's list is a good source), but only switches with a
clear on/off value, not percentage thresholds.

### Detection

Only on a button press, with root granted, the charger plugged in and the battery at 95 % or less (otherwise the
current is near zero and the test cannot tell). The section says so when one of these is missing.

The limiter pauses during the test, and a switch saved earlier is set to its on value first, so the test starts from
a charging battery (builder's call). For each listed switch whose file exists:

1. Write its on value, wait a few seconds, then read the current a few times: the baseline.
2. Write the off value, wait a few seconds, read the current again.
3. Write the on value back, whatever happened.
4. Steps 1–3 run twice. The switch **works** when, both times, every reading with it off sits on the same side of
   every reading with it on (a clean shift, the same way both times). This works for either sign convention and
   unit, and on a weak charger where the battery barely charges: measured on the owner's K1 over USB, the current
   is −40 000 to +80 000 with the switch on and +120 000 with it off, with no sign change. (The first draft asked
   for a sign change; the K1 showed it fails there.)

The current is read from `/sys/class/power_supply/battery/current_now` through the root shell, with
`BatteryManager.BATTERY_PROPERTY_CURRENT_NOW` as the fallback when that file is missing (builder's call). Only the
sign and relative size matter, so the unit does not.

The first switch that works is saved. The state line shows its label and path. When none works: "No known switch
works on this device", with a link to the doc on adding one. When the device gives no current reading at all, the
test cannot run, and the section says so.

The verdict over the readings is a pure function, unit-tested.

### The limiter

- It runs on each `ACTION_BATTERY_CHANGED` the app already receives for the whole process. That broadcast also fires
  on plug and unplug, which covers drivers that turn charging back on at replug.
- Pure decision: level ≥ Stop → off; level ≤ Resume → on; in between → keep the last decision. Unit-tested.
- While the limit is on, the decided value is written on each broadcast, through **one long-lived root shell** opened
  once (one grant, one Magisk toast), not one `su` per write.
- It also re-writes every 60 s while the limit is on and the charger is plugged, like the old script, in case the
  driver turns charging back on with no broadcast (builder's call).
- The last decision is saved, so after a crash, an update or a force-stop the app restarts (it is the home app) and
  carries on from it. A reboot needs nothing: the kernel starts with charging on, and the next broadcast decides
  again (builder's call).
- Turning the limit off writes the on value once. So does app start when the limit is off but a switch was saved,
  in case an earlier run left the charger off.
- If the saved switch's file is gone (a kernel update), the limiter stops writing and the state line says
  "Switch not found, find it again" (builder's call).
- "Now: …" comes from the decision, not from a measurement.
- Settings: Resume must be at least 5 points below Stop. Both fit in 20–100 %.

### Settings page section

```
Charge limit
Keeps the battery between two levels while plugged in. Needs root.
[ Find the charger switch ]
Switch: TI bq2419x (Shield K1) — /sys/devices/…/charging_state
[x] Limit charging     Stop at [60] %   Resume at [55] %
Now: held at 60 % (charger off)
If the tablet stops charging, untick Limit charging. If that does not help, restart it.
```

State line words: "Root not available", "Plug in the charger to test", "Charge the battery below 95 % to test",
"Testing <label>…", "No known switch works on this device", "Now: charging", "Now: held (charger off)",
"Root access was refused".

### The owner's tablet and the old script

The script and the app would fight, since the script rewrites the switch every minute. The app's limiter replaces
it: `device/shield-k1/README.md` marks `charge-limit.sh` as superseded, like `night.sh`, and says to remove it from
`/data/adb/service.d/` before turning on the app's limit. On the owner's tablet this removal is done only with the
owner's OK.

### Docs

- `device/README.md`: what the charge limit does, how detection works, how to find a switch by hand on a device that
  is not in the list (look under `/sys/class/power_supply/`, toggle it as root, watch `current_now`) and how to add
  its line.
- `docs/PLAN.md` M8: the root screen-off is dropped, and "device profiles" are the switch list.
- `docs/device-checks.md`: an M8 checklist.

## Testing

- Unit tests: the limiter's decision, the detection verdict (both sign conventions, a switch that does nothing, a
  baseline near zero), the threshold checks.
- On the owner's K1, over adb, with their OK to remove the Magisk script: grant root, find the switch (expected: the
  bq2419x line), set Stop and Resume around the current level to see it cut and resume within minutes, replug the
  cable while held (it stays held), turn the limit off (it charges), restart the tablet (it charges).

## Left to the builder

- Sample counts and wait times in detection, and the "near zero" threshold, measured on the K1.
- How the root shell is opened and kept (a `su` process with commands on stdin), and what happens if it dies (open
  it again on the next write).
- Exact layout of the Settings section, in the style of the page's other sections.
