# Starting map

Open **Starting map** next to **Ships** on the results screen. **Final map** still returns to the end of play. The starting map supports dragging, pinching, scrolling, zoom buttons, the arrow keys and **Fit**. **Colony** frames the belt and the distant settlement together. **Back** or Escape returns to the same results page.

- The legend counts original units across deposits. The segmented dots show the mix of goods. Hollow gold squares are salvage wrecks. Select a resource to see just those deposits and use the arrows to step through them, largest first. Tap a deposit to see its original grid and every material count.
- Mint dashes outline protected zones around player starts and stations. Pink dashes mark the quasar's reach. Blue arrows show starting positions and headings.
- The host captures the chosen layout after placing the starter ships, before tick one. Each site has a copied grid and pivot, pose, radius and exact per-good units from the simulation, including partial loads. Future arrivals, account assets and later wrecks are excluded.
- The optional `State.startingMap` survives checkpoints and is frozen again on restore. Only a result includes `MatchReport.startingMap`. The same report goes to each seat and the existing finished-match cache. Extending Colony play removes the report and closes the viewer. Players who have already read a result may remember it.
- Older matches without that snapshot can continue. The viewer says the starting map is unavailable. There is no inference from the seed or end state. No schema, rules, handshake, package or release version changes.

## Place names

The field centres from the winning layout and the middle field anchor the survey. No additional random numbers are drawn. For each asteroid, count its actual ore in the closest field within 150 cells, if any. All asteroids contribute to the belt-wide comparison. Wrecks are excluded.

Name a field only if it contains at least three asteroids and at least two carry the material. It must supply at least 10% of local units and its share must exceed 1.5 times its share across the belt. Use the highest such ratio, with stable indirect variants for repeated specializations. These survey parameters are isolated in `core/starting-map.ts` for comparison against future census findings. Changes affect new matches only.

The saved name sits at a fog-tile centre. In both modes every seat sees the name and that broad position from the start, including over unexplored fog. This leaves each seat’s visibility and discovery history unchanged. The overview yields space to ships and other labels. No survey totals, scores, field members or enemy positions accompany it. The initial report can display all recorded names regardless of fog.

## Checks

`tests/belt-foundry/starting-map.test.ts` covers removal, exact counts, resume, fog, naming and the wire format. Run `scripts/e2e-belt-foundry-finale.ts` with `--width=568 --rivals=3`, `--width=956 --phones` or `--old --webkit`. The Colony pair and a guest viewing the start during extension are covered by `scripts/e2e-belt-foundry-extend.ts`.
