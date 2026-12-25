# Overhead world projection

The frontend uses one orthographic deck plane for ships, stations, terrain,
loose goods, bots, construction and effects. One hull cell is one terrain cell.
Rotate around the published pivot using the interpolated body pose. A dot in
`RockView.cells` is open space. The other cells remain solid until the host removes
them. Only a live view supplies visible mineral patches. A drill may show cut
progress on its assigned cell, but progress alone never opens a passage.

## Interface for the collision update

The backend owns collision detection, results and saved rules. The frontend
uses the existing `View.shots` projection. For a rock or wreck impact, send
the actual point of contact in `ShotView.to`, the impact tick in `lands`, and
a distinguishable result. A blocking rock must not report a struck ship or
module. The renderer draws only as far as that endpoint. A flying shot is a
short moving tracer, never a line to its intended target. A beam ends at the
resolved point even if that beam did no hull damage.

Keep the private contents of unseen cells and hidden ships out of the effect.
An optional shared geometry helper can clip visual trails when the body pose
between network frames differs from the firing pose. The renderer must never
resolve damage or report its own hit result.

## Impact, language and text decisions

- The selected module is an aim point. Resolve each beam or projectile against the actual first obstruction, including a nearer room of that hull, a different ship, a rock or a wreck. Apply damage only where the host resolves the impact. Respect the existing protections and shield and interception rules.
- Use the existing `ShotView.ship` and `.module` for the **actual** victim, `.to` for the resolved position and `.lands` for the impact tick. Keep order targets independent. When contact is hidden, expose only the allowed part of the effect. If available, expose the firing source for recoil or reuse the actual muzzle location. No private target data is needed.
- Label the editor **Edit Ship**, open it with **Build** and use plain language in help, notices, confirmations and accessibility text. Keep saved commands and wire identifiers compatible.
- Share the same type scale for headings, body, controls and small data labels across the flight deck, builder, practice, market and all inspection panels. Use tabular numbers and the locally bundled faces. Check both phone sizes and safe areas.

