# Belt Foundry 0.9 seat and controls

Integration base `cbf61a35`. Frontend owns `ui/`, game-facing launcher wiring,
browser flows and UI tests. Backend owns `shared/`, `core/`, `net/`, replay,
rules, balance and simulation tests. Keep the release channel and lobby intact.

## Integrated contract

The [agreed interface](overhaul-contract.md) and the TypeScript exports in
`shared/index.ts` supersede the proposed field names below. The UI calls
`setCollect`, `setStorage`, `setPriority` and `setRecipe` and sends the complete
desired layout with `refit`. The same IDs name delivery sites and finished rooms.
Bot poses come from `botAt`, hull and rock poses from `session.poses`, and
room reasons from `status.blockers`. `materialsFor` is shared by the inspector
and the editor. The [frontend handoff](frontend-handoff.md) lists live checks.

## First handoff

Keep `BeltSession`, seat-scoped immutable `View`, `session.poses`, command and
saved receipt boundary. Backend TypeScript in `shared/index.ts` is canonical.
The names below are the initial requested extensions for backend coordination.
Publish shared declarations early on the backend branch so the UI can compile
directly against them. Equivalent typed fields there supersede these names.

* Keep world units, ship pivot, clockwise turns, cell and tick conventions.
  Expose the playable catalog, staffing and recipe compatibility via shared
  definitions. Keep IDs stable through refit. Expose per-ship stopped,
  autoCollect, in-range transfer peers, current thruster firing and active drill
  target. Share door edges via the layout helper or projection.
* Own module adds staffed, required, blockers (ordered codes with good, have,
  need and inbound quantities as applicable), storage (stock, held, incoming,
  capacity and allowed goods or null for all). Project energy, input, output,
  recipe, batch progress and site delivered/missing. Distinguish out of stock,
  in transit, unreachable, no operator, no power, full, target reached,
  damaged, disabled and disconnected. Render only authorized rival hull data.
* Keep WorkerView.at segments with task, phase, carried packet. Expose home
  quarters ID and service target. Identify work positions, returning bots and
  space trips. Preserve loose goods and live rock/ore chunk geometry with
  remaining amounts. Expose only known types for unseen deposits.
* Keep setPriority (1/5/9), setRecipe (null limit means unlimited), transfer,
  buildShip, single-vessel flight commands. Add setAutoCollect(ship,on),
  setStorage(ship,module,allowed) and atomic refit(ship, moves, remove, add).
  Moves reference module IDs with new x,y,rot. Host validates the final layout
  and stages construction by actual deliveries. Share new ship vs station
  validation and placement. Rejected edits keep the local draft.
* Keep sorted aggregated bids and asks, all price levels. Market buys specify
  maxSpend, ignoring limit. Return filled, cash, open and the cause for any
  unfilled remainder on the receipt and history.
* Provide a solo practice start option or starter variant without a drill,
  with parts for drill and Fabricator I, accessible ore and no rivals. Run
  the same commands, ticks, jobs and seat projection as a regular match.

The UI keeps camera, selection, editor undo history and local drafts private.
It never assigns work, advances stock, places trades implicitly or extrapolates
bot travel past the end of a projected segment. Verify with the production
launcher and a second browser seat after combining branches.
