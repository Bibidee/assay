# Tab-press crash: root cause evidence (emulator, not the Tecno phone)
Environment: Android 34 x86_64 emulator (software CPU, slow), judge build 0.1.0 rebuilt for x86_64 from the same source as the shipped arm64 APK. The arm64 APK itself cannot load on this emulator (`couldn't find DSO to load: libreactnative.so`), so an x86_64 build of the same JS was used. This reproduces the JavaScript fault; it is not Tecno-phone evidence.

Steps: launch app (signed-out landing, tab bar visible), tap Explore.
logcat:
```
E ReactNativeJS: [TypeError: Cannot read property 'emit' of undefined]
E AndroidRuntime: FATAL EXCEPTION: mqt_v_native
W ActivityTaskManager: Force finishing activity app.assay.seeker.judge/.MainActivity
I ActivityManager: Process app.assay.seeker.judge (pid 8898) has died
```
Root cause: `apps/mobile/src/app/(tabs)/_layout.tsx` PillBar destructured a `navigation` prop. expo-router 58's bundled bottom-tabs calls a custom `tabBar({state, descriptors, emitter, navigateToTab, insets})` (see `node_modules/expo-router/build/react-navigation/bottom-tabs/views/BottomTabView.js`), so `navigation` was undefined and every press threw inside an event handler. Event-handler exceptions bypass React error boundaries and terminate release builds. This applies to all five tabs, signed in or not.

## After the fix (0.1.1 source, same emulator, x86_64 diagnostic build)
Tapped Explore, Wallet, More, Scan and Home in turn (signed-out state): process stayed alive after every tap, no `FATAL EXCEPTION` and no `ReactNativeJS` error in logcat, and the selected-tab state changed with each tap (Explore screen rendered; its network error is expected because this emulator has no internet and the screen shows it gracefully). Authenticated state, nested routes and the Tecno phone itself remain to be verified by the owner.
