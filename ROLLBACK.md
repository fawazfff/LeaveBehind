# Rollback

LeaveBehind is a stateless Next.js app on Vercel (https://leavebehind.vercel.app)
backed by the Montra catalogue API and the Elysium RPC. It holds no database,
no user accounts and no server-side keys, so rollback is only about which
build is serving.

## Fast rollback (bad deploy live)

1. Open the Vercel project for leavebehind, go to Deployments.
2. Find the last deployment that was known good (check its commit message
   against `git log` in this repo).
3. Use "Promote to Production" (or Instant Rollback) on that deployment.
4. Verify: `curl -s https://leavebehind.vercel.app/api/health` returns
   `{"ok":true,...}`, the homepage loads the catalogue, and one basket
   simulation returns exact amounts.

## Code rollback (bad commit on main)

1. `git revert <bad-commit>` on main (never force-push; the submission and
   demo links point at this history).
2. Push; Vercel redeploys automatically.
3. Re-verify health, catalogue and one simulation as above. Pay special
   attention to the leave-mask order: rows must follow the contract
   `assets()` order, including reward tokens inside the basket.

## What rollback cannot undo

Redeems users already signed are onchain and final; leaving a leg behind
cannot be reversed by rolling back this site. If a bad build may have
prepared wrong transactions, say so plainly on the homepage/repo before
anything else, and check which baskets were affected.
