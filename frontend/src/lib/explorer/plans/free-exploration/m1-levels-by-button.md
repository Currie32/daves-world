# Step m1: levels change only by a button

Part of `../PLAN-free-exploration.md` (section B2, owner decision of 8 December 2026). One subagent turn, about an hour.

## Goal
Owner, 8 December 2026: "I sometimes can't zoom in or out as far as I would like before the level is automatically swapped. I'd rather always have to hit a button to go up or down a level."

- **No automatic level changes.** Remove the approach triggers that zoom into a child (apparent size 0.9) and out to the parent (`zoomOutK` 1.6 x the default view height) in `nav.js` / `engine/camera.js`. Remove the "Change level automatically" setting (the gear in `components/explorer/Breadcrumb.jsx`, `setAutoLevel`, `navState().auto`, the `bx.autoLevel` storage key) instead of defaulting it off: one behaviour for everyone.
- **Going down: keep the ring and chip** ("Mitochondrion ›") as the button, and Enter. You can zoom right up to the child without being pulled in. Double-click keeps framing a part.
- **Going up: at the zoom-out edge the camera stops softly** (the flight limits, `nav.bounds`, with the existing spring), and a clear button appears near the middle of the view, for example "‹ Up to the synapse", only while the camera is held at that edge. It does what "Up a level" does from here (`startOut(1, { here: true })`). The top-bar "Up a level", the breadcrumb, the links and Esc stay.
- **Zoom limits:** with nothing pulling you away, you can zoom in until the near limit of the place and out until its flight limits. Check that every place's limits allow at least as far as the old triggers did (the zoom-out edge at or past 1.6 x the default view height, which `bounds.test.js` already requires at 1.7 x).
- Tours and guide flights are unchanged (they never triggered).

## Numbers checked
- The zoom-out trigger was at 1.6 x the default view height (`nav.js` `zoomOutK`); `bounds.test.js` requires every place's bounds to contain the 1.7 x pose, so all 16 places can already be zoomed out past the old trigger point.
- The zoom-in trigger was at apparent size 0.9, armed again below 0.6 (`nav.js`); SPEC "Approach".

## Files it may touch
- `nav.js`, `nav.test.js` (the "approach: zooming in / out" tests become "never changes level; the chip is offered" tests).
- `engine/camera.js`, `engine.js` (the `setAutoLevel` API), `components/explorer/Breadcrumb.jsx` (remove the setting; the edge button may live here or in the overlay).
- `SPEC.md`: the "Approach" paragraph and the gear's description.
- `scripts/check-explorer-bounds.mjs` only if it relies on the automatic zoom out.

## Acceptance
- **Unit tests:** scripted wheel-in and wheel-out sequences on 3 places (one with a child, one leaf, the root) never change the place; the chip is offered near a child; the edge button shows only while held at the zoom-out edge and its click goes up; Enter still enters.
- **Browser:** on 2 places, wheel in hard and out hard: the level never changes; screenshots of the chip and of the edge button. The label checker on those 2 places at both sizes gives 0 problems (the button must not cover labels; add it to the checker's list of page controls).
- eslint, the explorer vitest and the build pass.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and `../../docs/ADDING-A-LEVEL.md`.
- One headless Chrome at a time, with software rendering.
