// Core leave-behind math. Pure functions, tested in tests/.
// A Composite redeem can skip legs: redeem(shares, to, leaveMask, minAmounts)
// where bit i of leaveMask leaves leg i behind for the remaining holders.

export function leaveMask(leaveIndexes) {
  let mask = 0n;
  for (const i of leaveIndexes) mask |= 1n << BigInt(i);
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
  if (leaveIndexes.length >= legCount)
    return { ok: false, why: "You cannot leave every token behind. The contract refuses that, and you would get nothing back." };
  return { ok: true, why: leaveIndexes.length ? "" : "Nothing marked stuck yet. This is a normal full redeem." };
}

// legs: [{symbol, weightBps}] in recipe order. valuePerShareUsd may be null.
export function exitPlan(legs, leaveIndexes, shares, valuePerShareUsd) {
  const leave = new Set(leaveIndexes);
  const totalBps = legs.reduce((s, l) => s + (l.weightBps || 0), 0) || 10000;
  const rows = legs.map((leg, i) => {
    const pct = ((leg.weightBps || 0) / totalBps) * 100;
    const usd = valuePerShareUsd == null ? null : (valuePerShareUsd * shares * pct) / 100;
    return { index: i, symbol: leg.symbol, pct, usd, left: leave.has(i) };
  });
  const kept = rows.filter((r) => !r.left);
  const left = rows.filter((r) => r.left);
  const sum = (rs, k) => rs.reduce((s, r) => s + (r[k] || 0), 0);
  const keptPct = sum(kept, "pct");
  const leftPct = sum(left, "pct");
  const priced = valuePerShareUsd != null;
  return {
    rows,
    kept,
    left,
    keptPct,
    leftPct,
    keptUsd: priced ? sum(kept, "usd") : null,
    leftUsd: priced ? sum(left, "usd") : null,
    totalUsd: priced ? valuePerShareUsd * shares : null,
    verdict: verdict(keptPct, left.length),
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
  const leave = new Set(leaveIndexes);
  return previewAmounts.map((amt, i) =>
    leave.has(i) ? 0n : (BigInt(amt) * BigInt(10000 - slippageBps)) / 10000n
  );
}

// Tokenized-stock style legs are the ones an issuer can freeze (Montra docs
// call this out). Heuristic on symbols only, labelled as such in the UI.
export function freezeProne(symbol) {
  return /^EQ[A-Z]/.test(symbol || "") || /^w[A-Z]{2,}x$/.test(symbol || "");
}

export function searchComposites(list, q) {
  const n = String(q || "").trim().toLowerCase();
  const addr = n.match(/0x[a-f0-9]{40}/);
  if (addr) return list.filter((c) => c.address.toLowerCase() === addr[0]);
  if (!n) return list;
  return list.filter(
    (c) => c.name.toLowerCase().includes(n) || (c.symbol || "").toLowerCase().includes(n)
  );
}
