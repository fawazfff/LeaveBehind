import { test } from "node:test";
import assert from "node:assert/strict";
import {
  leaveMask, maskIndexes, validateLeave, exitPlan, minAmounts, freezeProne, searchComposites,
} from "../lib/leavebehind.mjs";

const megacap = [
  { symbol: "wSPYx", weightBps: 3984 },
  { symbol: "wQQQx", weightBps: 3014 },
  { symbol: "wNVDAx", weightBps: 3002 },
];

test("leaveMask sets one bit per left leg", () => {
  assert.equal(leaveMask([]), 0n);
  assert.equal(leaveMask([2]), 4n);
  assert.equal(leaveMask([0, 2]), 5n);
  assert.deepEqual(maskIndexes(5n, 3), [0, 2]);
});

test("leaving every leg is refused, like the contract", () => {
  assert.equal(validateLeave([0, 1, 2], 3).ok, false);
  assert.equal(validateLeave([2], 3).ok, true);
  assert.equal(validateLeave([], 3).ok, true);
});

test("exit plan splits kept and left value by weight", () => {
  const plan = exitPlan(megacap, [2], 2, 10);
  assert.ok(Math.abs(plan.keptPct - 69.98) < 0.01);
  assert.ok(Math.abs(plan.leftPct - 30.02) < 0.01);
  assert.ok(Math.abs(plan.keptUsd - 13.996) < 0.01);
  assert.ok(Math.abs(plan.leftUsd - 6.004) < 0.01);
  assert.ok(Math.abs(plan.totalUsd - 20) < 0.001);
  assert.match(plan.verdict, /haircut|Worth it/);
});

test("unpriced baskets still get percentages, no fake dollars", () => {
  const plan = exitPlan(megacap, [0], 1, null);
  assert.equal(plan.keptUsd, null);
  assert.ok(plan.keptPct > 60);
});

test("minAmounts zeroes left legs and haircuts kept legs by 1%", () => {
  const mins = minAmounts([10000n, 20000n, 30000n], [2]);
  assert.deepEqual(mins, [9900n, 19800n, 0n]);
});

test("freeze-prone heuristic catches tokenized stocks only", () => {
  assert.equal(freezeProne("EQTSLA"), true);
  assert.equal(freezeProne("wNVDAx"), true);
  assert.equal(freezeProne("WHYPE"), false);
  assert.equal(freezeProne("MONTRA"), false);
});

test("search matches name, symbol and pasted address", () => {
  const list = [{ name: "Megacap", symbol: "MEGACAP", address: "0x" + "a".repeat(40) }];
  assert.equal(searchComposites(list, "mega").length, 1);
  assert.equal(searchComposites(list, "0x" + "a".repeat(40)).length, 1);
  assert.equal(searchComposites(list, "nope").length, 0);
});

import { parseExitParams, validShares } from "../lib/leavebehind.mjs";

test("share link with nothing left reopens with nothing left", () => {
  assert.deepEqual(parseExitParams(new URLSearchParams("leave=none&shares=2"), 3), { leave: [], shares: 2 });
  // old links wrote leave= for the same thing and used to reopen leaving leg 0
  assert.deepEqual(parseExitParams(new URLSearchParams("leave=&shares=1"), 3).leave, []);
  assert.equal(parseExitParams(new URLSearchParams("shares=1"), 3).leave, null);
  assert.deepEqual(parseExitParams(new URLSearchParams("leave=2,0,2,9,-1,x"), 3).leave, [0, 2]);
  assert.equal(parseExitParams(new URLSearchParams("shares=99999999999"), 3).shares, null);
  assert.equal(parseExitParams(new URLSearchParams("shares=abc"), 3).shares, null);
});

test("invalid leave indexes are refused, duplicates do not fake all-left", () => {
  assert.equal(validateLeave([-1], 3).ok, false);
  assert.equal(validateLeave([3], 3).ok, false);
  assert.equal(validateLeave([1.5], 3).ok, false);
  assert.equal(validateLeave([0, 0, 1], 3).ok, true);
  assert.equal(leaveMask([-1, 1.5, 2, 2]), 4n);
});

test("unpriced weights never render as keeping 0%", () => {
  const plan = exitPlan(
    [{ symbol: "MONTRA", weightBps: null }, { symbol: "ICE", weightBps: null }],
    [0], 1, null
  );
  assert.equal(plan.weightsKnown, false);
  assert.equal(plan.keptPct, null);
  assert.equal(plan.rows[0].pct, null);
  assert.match(plan.verdict, /not priced/);
});

test("search finds partial addresses and tokens inside baskets, ranked", () => {
  const list = [
    { name: "DeepFi wNVDAx", symbol: "DFIW", address: "0x" + "b".repeat(40), heldUsd: 1, legs: [{ symbol: "wNVDAx" }] },
    { name: "Megacap", symbol: "MEGACAP", address: "0xc76051ec06d24f434d8cca2929c90af32fee3a66", heldUsd: 9000, legs: [{ symbol: "wNVDAx" }] },
    { name: "Bedrock", symbol: "BEDROCK", address: "0x" + "c".repeat(40), heldUsd: 5000, legs: [{ symbol: "WHYPE" }] },
  ];
  assert.equal(searchComposites(list, "0xc76051")[0].name, "Megacap");
  assert.deepEqual(searchComposites(list, "NVDA").map((c) => c.name), ["DeepFi wNVDAx", "Megacap"]);
  assert.equal(searchComposites(list, "megacap")[0].name, "Megacap");
  assert.equal(searchComposites([{ name: null, symbol: null, address: null, legs: null }], "x").length, 0);
});

test("shares bounds", () => {
  assert.equal(validShares(0.5), true);
  assert.equal(validShares(0), false);
  assert.equal(validShares(NaN), false);
  assert.equal(validShares(Infinity), false);
  assert.equal(validShares(1e9), false);
});
