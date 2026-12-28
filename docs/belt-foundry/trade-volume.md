# Trade volume

**Market** shows units traded across both exchanges in the existing price list and selected resource. **Colony buys** counts deliveries to the settlement. **Colony sells** counts goods the settlement handed to buyers. The selected deal uses the same perspective. An exhausted offer with recent volume stays visible without a trade button until its last execution expires.

- Count each matched quantity once after both exchange accounts settle. All parties count, including automated traders. A freight trip across depots adds nothing.
- At the Colony, count the actual paid quantity when ownership changes at handover or pickup. A later cancellation leaves settled loads counted. Quotes, unfilled orders, reserved cargo, unpaid loads, ordinary transfers and passenger fares add nothing.
- Use the game clock. A tick at the start of the interval drops out exactly 15 minutes later. At 10 ticks per second, an execution at tick 77 counts through 9076 and leaves at 9077. Pausing keeps the same interval. Before 15 minutes the detail says **since start**.
- The optional host save field `State.volumes` holds totals and a sparse bucket per execution tick, grouped by channel and good. Only the most recent 9,000 ticks can have buckets. The optional `View.volumes` sends the same aggregate counts to each seat. No individual counterparties or buckets travel in the view.
- Within known totals, a missing good means zero. Missing coverage in an old save or a gap from playing with an older host starts a new interval. Until a full window has elapsed, the list shows a dash and the detail says **15 min volume unavailable**. The existing all-time chart total is separate. No schema, rules or release number changes.

## Checks

Run the volume, delivery and Colony economy crew tests for the cutoff, cancelled sales, two depots, multiple companies, exhausted quotes, pause, resume and guest equality. The browser check in `scripts/e2e-belt-foundry-volume.ts` opens a saved simulation through the launcher with docking and initial supplies provided. It exercises both Colony directions and the exchange at 956×440 and 568×320. Use `--late` for a window after 15 minutes and `--webkit` for WebKit.
