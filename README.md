# Habit widget

A colourful daily habit widget for the free Scriptable app on iPhone.

- `loader.js`: paste this once into Scriptable and choose it as the widget's script. It downloads the latest `habit-widget.js`, checks it before using it, and keeps the last good copy for offline use.
- `habit-widget.js`: the widget itself. Habits, the water goal and colours are set in the CONFIG block at the top.

Habit data is stored only on the phone, in a local file separate from the code. Nothing is uploaded here.

Requires Scriptable 1.8 or later (iOS 17 or later) for taps on the widget.
