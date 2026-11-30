/**
 * Fixture checkouts per source repo (`../testing`). Each is a full working
 * tree (~200 MB without `node_modules`), and a lease is held for one test
 * file; two let two pushes run their checkout tests at once, a third waits
 * for a slot.
 */
export const FIXTURE_CHECKOUT_SLOTS = 2;
