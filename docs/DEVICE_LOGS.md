# Collecting crash logs from an Android phone (owner steps)

You need a computer, a USB cable, and Android platform-tools (`adb`).
1. On the phone: Settings > About phone > tap Build number 7 times > Settings > Developer options > turn on USB debugging.
2. Connect the cable; accept the "Allow USB debugging" prompt.
3. On the computer run: `adb logcat -c` (clears old logs).
4. Reproduce the problem in ASSAY (for example tap a tab).
5. Immediately run: `adb logcat -d -v time > assay-log.txt`
6. Send `assay-log.txt`. Look for `FATAL EXCEPTION` and `ReactNativeJS` lines; those contain the cause. The file holds no wallet keys, but check for your address before sharing publicly.
No computer? In ASSAY open More > Diagnostics: the "Last contained JS error" row (0.1.1+) shows the last script error.

## What was found with this method (2026-12-12)
Reproduced on an Android 34 x86_64 emulator running the judge build: tapping Explore logged `ReactNativeJS: [TypeError: Cannot read property 'emit' of undefined]` followed by `FATAL EXCEPTION: mqt_v_native` and the process died. See `evidence/device/tab-crash-emulator.md`.
