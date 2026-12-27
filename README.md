# LeaveBehind

**One frozen token should not trap the whole basket.**

Live: https://leavebehind.vercel.app

A Montra Composite can hold tokenized stocks, and an issuer can freeze one. A normal redeem would fail on that leg, and the recipe is fixed for life, so nobody can swap the bad token out. Montra built an escape hatch into every Composite: redeem around the stuck token and leave it behind. LeaveBehind shows exactly what you keep, what you give up for good, and prepares the call.

![LeaveBehind](assets/screenshot-desktop.png)

## One minute demo

1. Open the site. It loads all 60 live Composites and starts on Megacap with the NVIDIA leg marked frozen. You keep 70.0% of the basket, about $7.06 of a $10.08 share, and give up about $3.03 of wNVDAx.
2. Tap any token to mark it stuck or unstick it. The exit bar, the dollars and the exact token amounts update live.
3. Try the presets: Elon with the Tesla leg frozen, Compute with the SpaceX leg frozen. Or search any Composite by name, symbol or address.
4. Copy the exit link to share the plan, copy the prepared transaction, or connect a wallet on Elysium and sign the redeem yourself.

Right now 18 of the 60 live Composites hold a tokenized-stock leg an issuer could freeze, with about $26,169 held in those baskets. That number is computed live on the page, not typed in.

## How it works

- Catalogue and prices come from Montra's public API, the same API the Composites site runs on.
- Every basket is verified onchain against the Composite factory on Elysium, chain 99901, and its legs are reordered into the contract's own `assets()` recipe order. That order matters: the API lists legs by weight, but the leave-behind mask follows recipe order, so getting it wrong would leave the wrong token behind.
- Exact amounts come from the contract's `previewRedeem`. The full leave-behind redeem call, `redeem(shares, to, leaveMask, minAmounts)`, is also simulated against the live contract where a holder balance allows it, and the page says plainly when that simulation passed.
- Minimum amounts in the prepared transaction sit 1% under the contract preview for kept legs and at zero for left-behind legs.
- Leaving every leg behind is refused by the contract itself. We verified that by simulation, and the UI blocks it with the reason.

## Safety

Planning an exit needs no wallet and sends nothing. The wallet path never reconnects on its own, shows a Disconnect button, switches to Elysium before signing, and asks for a second tap before anything reaches your wallet. What you leave behind stays with the remaining holders forever, so the page prices that cost before you sign. Redeeming does not collect waiting rewards, and the page warns you to collect them first.

## Run it

```bash
npm install
npm test
npm run build
npm start
```

Built for the Montra Composites competition. MIT license.
