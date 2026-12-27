/** What so many units bring at the bids that others have on the book, best price first, and how many of them nobody bids for. */
export function atBids(bids: readonly { limit: number | null; qty: number; filled: number; owner: number }[], n: number, owner = 0) {
  let left = n,
    cash = 0;
  for (const bid of bids) {
    if (!left) break;
    if (bid.owner === owner) continue;
    const k = Math.min(left, bid.qty - bid.filled);
    cash += k * bid.limit!;
    left -= k;
  }
  return { cash, unsold: left };
}
