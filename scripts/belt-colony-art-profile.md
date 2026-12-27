# Colony canvas timings on the shared Linux VPS

The bounded deck cache helped the 104-passenger ship at 24 CSS pixels per cell in both browsers.
It made little difference on the smaller ship at its fitted zoom. Keep the existing cache and
check frame pacing on physical phones before changing sprite detail or resolution.

## Reproduce the comparison

Run `node --import tsx scripts/belt-colony-art-profile.mjs > profile.jsonl` from the repository
root with the project dependencies, Playwright browsers and these three Git objects available locally.
Use `--quick` for a smoke test, `--webkit` or `--chromium` for a single engine, and `--headed` with a display.

| Component | Revision |
| --- | --- |
| Integration host | `d715d829d1fbdd551c893da1189d535346a3ec12` |
| UI before cache change | `9cf653fd65355dbf8ece3f57174742c01b4960d4` |
| UI with bounded passenger deck cache | `5d27c6c1e6dca3fde98b91c4901aafbf1c6b3dcf` |

The benchmark replays the same seat views from the host in both renderers at 780 × 360, DPR 2.
It times the entire map canvas on a stationary ship with no selection. The HUD, network, simulation
and initial cache creation are outside this timed loop. Each pair of runs uses the order before,
after, after, before with seven warmup frames and 18 measured frames per block.

* The 64-module liner has 20 bots, five people eating and five queued. The layout and stock are
  seeded. The host supplies the passengers, advances boarding and assigns activities.
* The 205-module stress ship has 50 bots. Test helpers supply the layout, stock, room bins and two
  groups of 52 waiting people. The host processes both boarding orders. The overview and close
  views use different ticks. Neither fixture measures how long a player would take to build the ship.

## Results on 27 December 2026

Frame intervals in milliseconds, median / p95, lower is better. Two sequential comparisons
on the same four-vCPU VPS contributed 72 intervals per cell, pooled by nearest rank.
The first comparison used the development harness and the second used the script above.
Playwright reported Chromium 161.0.8219.4 and WebKit 27.2.

| People | CSS px per cell | Chromium before | Chromium after | WebKit before | WebKit after |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 26 | 19.4 / 33.6 | 18.7 / 30.2 | 203 / 299 | 204 / 261 |
| 104 | 24 | 31.2 / 46.9 | 27.7 / 41.3 | 350 / 506 | 210 / 305 |
| 10 | 18 | 17 / 28.5 | 16.6 / 22.8 | 221 / 318 | 161 / 227 |
| 104 | 12 | 23.1 / 36.1 | 25.2 / 34.3 | 267 / 383 | 252 / 340 |
| 104 | 27 | 30.5 / 68.8 | 31.1 / 53.1 | 302 / 412 | 374 / 525 |

At 24 px, a 48-pixel raster would need 2,039,040 pixels. The revised renderer fits a 2,773 × 705
layer at 47 pixels per cell under the two-million-pixel cap. The two WebKit median comparisons
were 320 → 182 and 378 → 247 ms. The 18 px liner also gained a cache. At 26 px both liner
renderers already used the same layer. Both stress renderers drew directly at 12 and 27 px.
At these three unchanged settings the paused canvas pixels matched exactly in each engine.
The slower 27 px WebKit sample warrants caution. Shared CPU load varied, and timing differences
on unchanged rendering paths show how much results can move between short runs.

## Separating presentation and host costs

In the scripted run an idle WebKit animation callback arrived every 16 ms at the median.
Copying a single previously captured 1,560 × 720 canvas with a one-pixel shift took the median
interval to 157 ms. Chromium measured 16.7 ms in both cases. This control draws no people or
modules individually. A separate check with the same WebKit bundle measured 109 ms headless
with WPE and 35 ms under Xvfb with GTK for the copy. Browser port and load both changed.

In a separate live check on the integration host, each browser advanced simulation at 10 Hz
and drew the current seat view. The WebKit median / p95 intervals were 121 / 160 ms for the liner
and 253 / 399 ms for the stress ship at 24 px. Chromium recorded 17 / 26.1 and 24.6 / 33.3 ms.
The WebKit p95 for a single host step was 7 ms in both cases, and seat projection p95 was 6 and
7 ms respectively. Both host audits passed. Live and replay frame intervals come from different
workloads, so subtracting one from the other would give a misleading estimate of simulation cost.

Animation callback intervals include scheduling and deferred canvas work. The time inside
`Belt.draw` can exclude raster work or include waits for previous frames. The simple copy control
shows a substantial environment cost even without a running game. These measurements cannot
predict Safari or native WebView performance on a physical iPhone.
