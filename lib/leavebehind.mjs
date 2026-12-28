// Core leave-behind math. Pure functions, tested in tests/.
// A Composite redeem can skip legs: redeem(shares, to, leaveMask, minAmounts)
// where bit i of leaveMask leaves leg i behind for the remaining holders.

export const MAX_SHARES = 1_000_000;

function validIndexes(leaveIndexes) {
  if (!Array.isArray(leaveIndexes)) return [];
  return [...new Set(leaveIndexes.filter((i) => Number.isInteger(i) && i >= 0))].sort((a, b) => a - b);
}

export function leaveMask(leaveIndexes) {
  let mask = 0n;
  for (const i of validIndexes(leaveIndexes)) mask |= 1n << BigInt(i);
  return mask;
}

export function maskIndexes(mask, legCount) {
  const out = [];
  for (let i = 0; i < legCount; i++) if ((BigInt(mask) >> BigInt(i)) & 1n) out.push(i);
  return out;
}

// The contract reverts if you try to leave every leg behind (verified by
// simulation against a live Composite), and leaving nothing is a plain redeem.
export function validateLeave(leaveIndexes, legCount) {
  if (!legCount) return { ok: false, why: "This basket has no legs to redeem." };
  const raw = Array.isArray(leaveIndexes) ? leaveIndexes : [];
  if (raw.some((i) => !Number.isInteger(i) || i < 0 || i >= legCount))
    return { ok: false, why: "That exit marks a token that is not in this basket." };
  const leave = validIndexes(raw);
  if (leave.length >= legCount)
    return { ok: false, why: "You cannot leave every token behind. The contract refuses that, and you would get nothing back." };
  return { ok: true, why: leave.length ? "" : "Nothing marked stuck yet. This is a normal full redeem." };
}

export function validShares(shares) {
  return typeof shares === "number" && Number.isFinite(shares) && shares > 0 && shares <= MAX_SHARES;
}

// Parse a shared exit link. `leave=none` (and the old empty `leave=`) mean
// nothing left behind; a missing leave param means "use the default".
export function parseExitParams(params, legCount) {
  const rawLeave = params.get("leave");
  let leave = null;
  if (rawLeave !== null) {
    leave = rawLeave === "" || rawLeave === "none"
      ? []
      : validIndexes(rawLeave.split(",").map((s) => (s.trim() === "" ? NaN : Number(s))))
          .filter((i) => i < legCount);
  }
  const rawShares = params.get("shares");
  const parsed = rawShares === null ? NaN : Number(rawShares);
  return { leave, shares: validShares(parsed) ? parsed : null };
}

// legs: [{symbol, weightBps}] in recipe order. valuePerShareUsd may be null,
// and weightBps may be null for baskets Montra has not priced. Unknown
// weights must never render as 0%: percentages come back null instead and
// the exact contract amounts carry the plan.
export function exitPlan(legs, leaveIndexes, shares, valuePerShareUsd) {
  const leave = new Set(validIndexes(leaveIndexes).filter((i) => i < legs.length));
  const weightsKnown = legs.length > 0 && legs.every((l) => Number.isFinite(l.weightBps) && l.weightBps >= 0)
    && legs.reduce((s, l) => s + l.weightBps, 0) > 0;
  const totalBps = weightsKnown ? legs.reduce((s, l) => s + l.weightBps, 0) : 0;
  const priced = valuePerShareUsd != null && Number.isFinite(valuePerShareUsd) && validShares(shares);
  const rows = legs.map((leg, i) => {
    const pct = weightsKnown ? (leg.weightBps / totalBps) * 100 : null;
    const usd = priced && pct != null ? (valuePerShareUsd * shares * pct) / 100 : null;
    return { index: i, symbol: leg.symbol, pct, usd, left: leave.has(i) };
  });
  const kept = rows.filter((r) => !r.left);
  const left = rows.filter((r) => r.left);
  const sum = (rs, k) => rs.reduce((s, r) => s + (r[k] || 0), 0);
  const keptPct = weightsKnown ? sum(kept, "pct") : null;
  const leftPct = weightsKnown ? sum(left, "pct") : null;
  return {
    rows,
    kept,
    left,
    weightsKnown,
    keptPct,
    leftPct,
    keptUsd: priced && weightsKnown ? sum(kept, "usd") : null,
    leftUsd: priced && weightsKnown ? sum(left, "usd") : null,
    totalUsd: priced ? valuePerShareUsd * shares : null,
    verdict: weightsKnown
      ? verdict(keptPct, left.length)
      : "Montra has not priced this basket's weights, so there is no honest percentage. Use the exact contract amounts below.",
  };
}

export function verdict(keptPct, leftCount) {
  if (!leftCount) return "Full exit. Every token comes back to you.";
  if (keptPct >= 90) return "Cheap escape. You keep almost everything and walk past the stuck leg.";
  if (keptPct >= 70) return "Worth it if the stuck leg is truly frozen. You keep most of the basket.";
  if (keptPct >= 50) return "A real haircut. Only do this if the left-behind part is never coming back.";
  return "You would give up more than you keep. Waiting, or selling the share, may beat this exit.";
}

// minAmounts for the redeem call: 99% of preview for kept legs, 0 for left legs.
export function minAmounts(previewAmounts, leaveIndexes, slippageBps = 100) {
  const leave = new Set(validIndexes(leaveIndexes));
  return previewAmounts.map((amt, i) =>
    leave.has(i) ? 0n : (BigInt(amt) * BigInt(10000 - slippageBps)) / 10000n
  );
}

// Tokenized-stock style legs are the ones an issuer can freeze (Montra docs
// call this out). Heuristic on symbols only, labelled as such in the UI.
export function freezeProne(symbol) {
  return /^EQ[A-Z]/.test(symbol || "") || /^w[A-Z]{2,}x$/.test(symbol || "");
}

// Search by basket name/symbol, a token inside the basket, or a full or
// partial contract address. Exact and prefix matches rank first, then the
// baskets holding the most money.
export function searchComposites(list, q) {
  const n = String(q || "").trim().toLowerCase();
  if (!n) return list;
  const scored = [];
  for (const c of list || []) {
    const name = (c.name || "").toLowerCase();
    const symbol = (c.symbol || "").toLowerCase();
    const address = (c.address || "").toLowerCase();
    const legs = (c.legs || []).map((l) => (l.symbol || "").toLowerCase());
    let score = -1;
    if (name === n || symbol === n || address === n) score = 0;
    else if (name.startsWith(n) || symbol.startsWith(n)) score = 1;
    else if (n.startsWith("0x") && address.startsWith(n)) score = 2;
    else if (name.includes(n) || symbol.includes(n)) score = 3;
    else if (legs.some((s) => s === n || s.includes(n))) score = 4;
    else if (n.length >= 6 && address.includes(n.replace(/^0x/, ""))) score = 5;
    if (score >= 0) scored.push({ c, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || (b.c.heldUsd || 0) - (a.c.heldUsd || 0))
    .map((s) => s.c);
}
