# Device extras

Optional features that need root, and what each device needs for them. The core panel never needs root.

## Charge limit

A panel stays plugged in all the time, and a battery held at 100 % swells and wears out. On a rooted device the app
can keep it between two levels (default: stop at 60 %, resume at 55 %) by switching the charger off and on.

In the app: Settings → **Charge limit**.

1. Plug in the charger and make sure the battery is below 95 %.
2. Tap **Find the charger switch** and allow root access when Magisk (or your `su` app) asks.
   The app tries each switch it knows that exists on the device: it cuts the charger for a few seconds, twice, and
   keeps the switch that clearly moves the battery current both times. It puts every switch back to "charging" afterwards.
3. Tick **Limit charging** and set the two levels.

If the state line says "Root access was refused" and no prompt ever appeared, your root app refuses apps it has
never seen without asking (Magisk 31 on the Shield K1 does). Allow the app by hand, over `adb shell`:
`su -c 'magisk --sqlite "REPLACE INTO policies (uid,policy,until,logging,notification) VALUES(<uid>,2,0,1,1)"'`, with
`<uid>` from `run-as io.github.llwmht.sidepanel id -u` (debug builds) or `dumpsys package io.github.llwmht.sidepanel |
grep userId`. Wait a minute, then tap the button again. Magisk's Superuser tab lists the app from then on, and can
revoke it.

If the tablet ever stops charging, untick **Limit charging**: the app turns the charger back on. If that does not
help, restart it: every kernel starts with the charger on, until the app starts.

### The switches the app knows

The list is `KNOWN_CHARGE_SWITCHES` in
[`app/src/main/kotlin/io/github/llwmht/sidepanel/ChargeLimit.kt`](../app/src/main/kotlin/io/github/llwmht/sidepanel/ChargeLimit.kt):
a label, the file, the value that turns charging on and the value that turns it off.

### Adding your device

When the app says "No known switch works on this device", find the switch by hand, as root over `adb shell`:

1. List the candidates: `ls /sys/class/power_supply/*/` and look for names like `charging_enabled`,
   `input_suspend`, `charge_disable`, `charging_state`. Some chips put theirs elsewhere, under `/sys/devices/`
   (the Shield K1's is `/sys/devices/platform/7000c400.i2c/i2c-1/1-006b/charging_state`).
2. With the charger plugged in, read the current a few times: `cat /sys/class/power_supply/battery/current_now`.
3. Write the "off" value to a candidate (`echo 0 > <file>`, or `1` for names like `input_suspend` and
   `charge_disable`), wait five seconds and read the current again. If it clearly moved (on a weak charger it may
   stay on the same side of zero), that is your switch.
4. Write the "on" value back.

Then add one line to `KNOWN_CHARGE_SWITCHES` with what you found, and open a pull request (or an issue with the
file and the two values). Only switches with a plain on/off value: not percentage thresholds.

## Device profiles

- [Shield Tablet K1](shield-k1/README.md): measured facts and the scripts used before the app had these features.
