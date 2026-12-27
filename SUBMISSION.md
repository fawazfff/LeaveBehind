# LeaveBehind submission pack

Do not submit until Fawaz gives the go-ahead. Live and GitHub URLs filled in after deploy.

## Name
LeaveBehind

## One line
One frozen token should not trap the whole basket. LeaveBehind prices the leave-behind exit built into every Montra Composite and prepares the redeem call.

## Description
A Composite recipe is fixed for life and nobody can swap a bad token out. That is fine until an issuer freezes one leg, which Montra's own docs warn about for tokenized stocks. A normal redeem fails on the frozen leg, so the whole basket looks trapped.

It is not. Every Composite redeem takes a leave-behind mask: name the stuck legs, no call is made to them, and everything else comes back to you. The catch is permanent. What you leave stays with the remaining holders forever.

LeaveBehind makes that trade visible before you sign. Pick any of the 60 live Composites, mark the stuck token, and see what you keep and what you give up in percent, dollars and exact token amounts from the contract's own previewRedeem. On Megacap with the NVIDIA leg frozen, one $10.08 share keeps 70.0%, about $7.06, and gives up about $3.03 of wNVDAx. Right now 18 live Composites hold a tokenized-stock leg an issuer could freeze, with about $26,169 held in those baskets.

The full redeem call is simulated against the live contract on Elysium where a holder balance allows it, and the page says when it passed. You can copy a shareable exit link, copy the prepared transaction, or connect a wallet and sign it yourself. Planning needs no wallet and no money.

One detail that matters: the API lists legs by weight, but the leave-behind mask follows the contract's recipe order. LeaveBehind reorders every basket into onchain recipe order, so the token you mark is the token you actually leave.

## Links
- Live app: https://leavebehind.vercel.app
- GitHub: https://github.com/fawazfff/LeaveBehind

## Why it is different from my other entry
HarvestMate is about rewards: which baskets can collect them and which rewards are stranded. LeaveBehind is about getting out: redeeming around a frozen leg without giving up the rest of the basket. Different problem, different contract feature, different design.

## X post draft (do not post without Fawaz's go-ahead)
One frozen token should not trap the whole basket.

A @MontraXYZ Composite recipe is fixed for life. If an issuer freezes one leg, a normal redeem fails. But every Composite has a leave-behind exit built in.

I built LeaveBehind: mark the stuck token, see exactly what you keep and what you give up, then redeem around it.

https://leavebehind.vercel.app
