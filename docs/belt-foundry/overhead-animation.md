# Reading the belt from above

One orthographic camera. Each sprite is drawn in deck, rock or world coordinates. A machine's positive x axis points to its front before applying its quarter turn and the ship heading. Quantities and inspection text stay upright. All motion samples use the same fractional host tick, frozen at the paused view. A far view keeps the outlines, direction and larger effects, omitting tiny moving parts.

## Crew

Read each row together with the phase and load tables. A bot has no individual hit points in this ruleset. Its authoritative position is botAt(place, tick). It can share a point with another bot. Draw occupied posts and resting crew first, loaded movers last. Keep the actual path and endpoints.

| Task | Source | Destination and visual action |
| --- | --- | --- |
| null | none | Return toward quarters, settle in the assigned bunk facing the aisle. Keep any interrupted load clamped. |
| operate | none | Face the equipment at the post. Hold the controls while stopped, alternate hands on a working console. |
| energy | reactor | Grip one luminous yellow power pack. Insert at a consumer. |
| supply | stock or output | Bring an actual ingredient to the intake or steel to a gun. |
| store | production output or redirected load | Open the jaws at storage. Show the stack when it appears in stacks. |
| sort | rejected stock | Move the same physical item between bays. |
| collect | visible loose goods | Reach outside, grip ore or salvage, fly to an airlock, then unload into storage. |
| transfer | ship or depot | Carry through airlocks and across space. Inside the depot the bot disappears. |
| build | ship or depot | Present materials to the planned footprint. The module appears on host installation. |
| repair | stock if needed | Fetch with empty jaws, carry, then work a tool against the damaged room. Stop immediately on cancellation, healing or reassignment. |

| Projected phase | Pose |
| --- | --- |
| resting | Folded treads, quiet eyes and a berth light. Finish a remaining walk first. |
| home | Returning tread cycle, or waiting when stuck. |
| toSource | Empty ready arms along the path. The assigned good stays in its source. |
| working at source | Open, reach and close tongs. No cargo until carrying changes. |
| toTarget | Gripped cargo in front, or empty approach to staff or mend. Loaded stance spreads the arms. |
| working at target | Extend to deposit while still carrying. Held goods disappear immediately on delivery. A worker on a console or repair job uses its own pose. |
| outside | Thruster pair during travel. Hold position at arrival. Hidden inside the depot. |
| rerouted or interrupted | Follow the current path and retained load. No completion animation carried across jobs. |
| lost | Remove absent crew immediately. Only confirmed losses can leave transient debris. |
| rival | Chassis, owner trim, travel and EVA only. Jobs and goods are private. |

The assignment field good is never a held sprite. The carrying field supplies the type and amount. A larger load fills the clamps, reaching full size at CARRY. Power is a single packet. The storage, market and physical cargo share silhouettes.

| Type | Top view | Type | Top view |
| --- | --- | --- | --- |
| iron | rust chunk with a chipped seam | steel | parallel silver ingots |
| copper | orange split nugget | wire | copper coil with a tail |
| silica | pale green prongs | coolant | blue canister with a cap |
| ice | cyan shard with a frost line | polymer | cluster of green pellets |
| carbon | charcoal lump with fractures | wafer | purple gridded disc |
| stellium | pink crystal cluster | control | green pinned chip |
| truss | cross-braced rail | motor | orange case and shaft |
| exchanger | cyan fins | battery | lime cell marked + |
| radar | scanner ring | core | pink hexagonal housing |
| nav | violet pointer | energy | bright yellow cell with a bolt |

## Installed modules

Every type inherits the damage, disconnection and refit rows below wherever the host reports those conditions. The running state of a passive room describes availability. Passive structure never gets a fictitious motor. The same stays true of a fully charged machine that has no work to do.

| Type | Available, idle or passive | Actual action and gate |
| --- | --- | --- |
| corridor | Connected floor, occasional grating | Passing tread and door light at a real traveller |
| plating | Solid square armor | Scars and breaks, no floor or post |
| wedge | Chamfered trim | Scars and breaks, no floor or post |
| airlock | Striped closed hatch | Doors part for a crossing bot |
| quarters | Empty bunk sockets | Docked crew and occupied berth lights |
| storage | Ten individual bays, filter and reservations in inspector | Actual stack shapes and quantities, inbound rail and handling at a bay |
| command | Bridge console, empty post or pilot | Instrument sweep and console keys while running |
| radar | Parked scanner | Rotating sweep on the outer ring while running |
| reactor | Containment collar and reserve | Rotor and current collectors with operator, quiet at capacity |
| thruster | Dry nozzle and charge | Injectors and plume length and deflection from burn |
| drill | Parked auger | Coupled gears, moving flutes and cutting at a live assigned cell with positive pace |
| fab1 | Recipe and feed | Mechanical press and gear driven by batch progress |
| fab2 | Recipe and feed | Rotating tooling and shuttle driven by batch progress |
| fab3 | Recipe and feed | Moving precision head and scanner driven by batch progress |
| cannon | Steel feed and aimed mount | Breech recoil on fire |
| beam | Capacitor and aimed emitter | Discharge on fire |
| interceptor | Tracking mount | Paired firing lights on fire |
| shield | Standby coils | Field segments when active, impact at a confirmed absorption |
| warpCore | Idle central chamber | Counter-rotating containment bands while running |
| manifold | Idle distribution pipes | Directed pulses through pipe branches while running |
| warpGnc | Parked guidance display | Tracking reticle and alignment marks while running |

## Common state axes

| Signal | Treatment |
| --- | --- |
| ready, noTarget, stockTarget | Park mechanisms. A quiet dash or check distinguishes the two reasons. Retain any stored charge. |
| energy, staff | Actual segmented reserve and occupied sockets. Operators on the way leave sockets empty. |
| input, output, storage, incoming | Differentiate actual stock from a lit receiving rail. Never increment stock or draws for a promise. Recipe symbols describe a process. |
| noEnergy, noMaterial | Dark power bus or intake with the missing pack or ingredient. |
| noOperator | Empty control sockets and the post warning. |
| none, waiting, coming, noRoute | Keep exact reasons in the inspector. Incoming gets a receiving cue, no route a broken link. |
| off, noRecipe | Closed switch or blank feed, stopped tools. |
| unreachable, noCommand | Broken connection or disconnected controls. |
| outputFull | Stopped exit gate and output warning. |
| damaged | 100 intact, 75–99 scuffs, 50–74 first split, 30–49 branching rupture, 25–29 disabled and scorched, 1–24 deep break. Use the host status to stop mechanisms. |
| repairing | Work at the real bot's tool. Restore the surface only at the health reported by the host. |
| moveTo, leaving | Reserved footprint or dismantling marks. Keep the existing structure until it moves or disappears. |
| ghost | Dashed plan. Separate delivered and inbound material. Distinguish waiting for materials, support, space or a stop. |
| destroyed | Drop the part from the skin. Brief debris only for confirmed destruction. Refits, a split and loss of sight do not imply a blast. |
| rival | Visible health, running, aim and burn only. No private cause, recipe, input, stock, post or target inferred. |

The first blocker sets the compact pin. A room can have several simultaneous reasons. Its inspector keeps the ordered list. Ore and wreck cells use the same live grid as collision. A dot is open space. Out-of-sight cells have no mineral art.

