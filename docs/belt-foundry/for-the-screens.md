# For whoever owns the screens

What other lanes changed and the screens still have to follow. The owner of `ui/` takes a line out once it is done. Anybody else
only adds lines. Checked against `8d3a00e` on 2026-12-27.

- **Short names.** Rooms with a name that does not fit into narrow places have a `short` in `shared/modules.ts`: "Large storage",
  "Dense storage", "Advanced battery" and so on. Use `MODULES[type].short ?? MODULES[type].name` there. No screen reads it yet.
- **The starting ship** gets a small third thruster in front that brakes (flight lane). `ui/lesson.ts` says "The two rear thrusters
  push and turn the ship." That is still true. If there is room: "The one in front brakes."
