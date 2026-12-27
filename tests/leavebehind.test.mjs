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
