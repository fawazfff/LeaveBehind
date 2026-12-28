"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { encodeFunctionData, parseAbi, parseUnits } from "viem";
// @ts-ignore plain mjs helpers, tested in tests/
import { exitPlan, validateLeave, leaveMask, minAmounts, freezeProne, searchComposites, parseExitParams, validShares, MAX_SHARES } from "../lib/leavebehind.mjs";

type Leg = { address: string; symbol: string; weightBps: number | null; imageUrl: string | null; reward?: boolean };
type Comp = { address: string; name: string; symbol: string; byMontra: boolean; creator: string | null; legs: Leg[]; holders: number | null; heldUsd: number | null; valueUsd: number | null; pool: boolean; imageUrl: string | null; factoryVerified: boolean | null; recipeOrder: boolean };
type Sim = { assets: string[]; amounts: { raw: string; formatted: string; left: boolean }[]; leaveMask: string; simulated: boolean | null; simNote: string; accountBalance: string | null };

const money = (n: number | null) => n == null ? "not priced" : "$" + n.toLocaleString(undefined, { maximumFractionDigits: n < 1 ? 4 : n < 100 ? 2 : 0 });
const pct = (n: number | null) => n == null ? "not priced" : n.toFixed(1) + "%";
const short = (a: string) => a.slice(0, 6) + "..." + a.slice(-4);
// Trim a full-precision decimal string for display without going through
// Number(), which would round tiny amounts to 0 and huge ones to exponents.
const fmtAmount = (s: string) => {
  const [whole, frac = ""] = s.split(".");
  const trimmed = frac.slice(0, 8).replace(/0+$/, "");
  const grouped = Number(whole).toLocaleString(undefined, { maximumFractionDigits: 0 });
  return trimmed ? `${grouped}.${trimmed}` : grouped;
};
const redeemAbi = parseAbi(["function redeem(uint256 shares, address to, uint256 leaveMask, uint256[] minAmounts) returns (uint256[])"]);
const ELYSIUM = "0x1863d"; // 99901

const initials = (n: string) => n.replace(/[^A-Za-z0-9 ]/g, "").split(" ").filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
const compImage = (c: Comp) => c.imageUrl || c.legs.find(l => l.imageUrl)?.imageUrl || null;
function CompIcon({ c, size = 44 }: { c: Comp; size?: number }) {
  const [badSrc, setBadSrc] = useState("");
  const src = compImage(c);
  if (src && badSrc !== src) return <img className="compicon" src={src} alt={c.name + " logo"} width={size} height={size} loading="eager" decoding="async" onError={() => setBadSrc(src)} />;
  return <span className="compicon fallback" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-label={c.name + " initials"}>{initials(c.name)}</span>;
}
function LegIcon({ leg, left }: { leg: Leg; left: boolean }) {
  const [badSrc, setBadSrc] = useState("");
  if (leg.imageUrl && badSrc !== leg.imageUrl) return <span className="legicon"><img src={leg.imageUrl} alt={leg.symbol + " logo"} width={42} height={42} loading="eager" decoding="async" onError={() => setBadSrc(leg.imageUrl || "")} /></span>;
  return <span className="legicon">{left ? I.snow : leg.symbol.replace(/^(w|EQ)/, "").slice(0, 2).toUpperCase()}</span>;
}

const I = {
  snow: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 2v20M4 6l16 12M20 6L4 18M12 2l-2 3m2-3 2 3M12 22l-2-3m2 3 2-3"/></svg>,
  check: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg>,
  alert: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>,
  copy: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>,
  wallet: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/></svg>,
  exit: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/></svg>,
};

export default function Home() {
  const [list, setList] = useState<Comp[]>([]);
  const [totals, setTotals] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState("");
  const [q, setQ] = useState("");
  const [pickAddr, setPickAddr] = useState("");
  const [leave, setLeave] = useState<number[]>([]);
  const [sharesStr, setSharesStr] = useState("1");
  const [sim, setSim] = useState<Sim | null>(null);
  const [simKey, setSimKey] = useState("");
  const [simErr, setSimErr] = useState("");
  const [copied, setCopied] = useState("");
  const [copyErr, setCopyErr] = useState("");
  const [wallet, setWallet] = useState("");
  const [walletMsg, setWalletMsg] = useState("");
  const [confirmTx, setConfirmTx] = useState(false);
  const [txBusy, setTxBusy] = useState(false);
  const initRef = useRef(false);
  const walletRef = useRef("");
  useEffect(() => { walletRef.current = wallet; }, [wallet]);

  const shares = Number(sharesStr);
  const sharesOk = validShares(shares);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/catalogue", { signal: ctrl.signal })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok || d.error) throw new Error(d.error || "Catalogue request failed."); return d; })
      .then((d) => {
        const comps: Comp[] = d.composites || [];
        if (!comps.length) { setErr("The live catalogue came back empty. Refresh in a minute."); return; }
        setList(comps); setTotals(d.totals);
        const params = new URLSearchParams(location.search);
        const wanted = (params.get("c") || "").toLowerCase();
        const start = comps.find((c) => c.address.toLowerCase() === wanted)
          || comps.find((c) => c.name === "Megacap") || comps[0];
        if (wanted && start.address.toLowerCase() !== wanted)
          setNotice("That exit link pointed to a basket that is not in the live catalogue, so this is Megacap instead.");
        setPickAddr(start.address);
        const parsed = parseExitParams(params, start.legs.length);
        if (parsed.leave !== null) setLeave(parsed.leave);
        else {
          const frozen = start.legs.map((l, i) => (freezeProne(l.symbol) ? i : -1)).filter((i) => i >= 0);
          setLeave(frozen.length ? [frozen.sort((a, b) => (start.legs[a].weightBps ?? 1e9) - (start.legs[b].weightBps ?? 1e9))[0]] : []);
        }
        if (parsed.shares !== null) setSharesStr(String(parsed.shares));
        initRef.current = true;
      })
      .catch((e) => { if (e?.name !== "AbortError") setErr(e?.message || "Could not load the live catalogue. Check your connection and refresh."); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, []);

  const pick = useMemo(() => list.find((c) => c.address === pickAddr) || null, [list, pickAddr]);
  const plan = useMemo(() => (pick ? exitPlan(pick.legs, leave, sharesOk ? shares : 0, pick.valueUsd) : null), [pick, leave, shares, sharesOk]);
  const validity = pick ? validateLeave(leave, pick.legs.length) : { ok: false, why: "" };
  const shown: Comp[] = useMemo(() => searchComposites(list, q).slice(0, 8), [list, q]);
  const freezeStats = useMemo(() => {
    const exposed = list.filter((c) => c.legs.some((l) => freezeProne(l.symbol)));
    return { n: exposed.length, held: exposed.reduce((s, c) => s + (c.heldUsd || 0), 0) };
  }, [list]);

  // A simulation is only usable for the exact basket/shares/leave/wallet it
  // was computed for. Anything else is stale and must not reach a transaction.
  const currentSimKey = pick ? [pick.address, sharesStr, leave.join(","), wallet].join("|") : "";
  const simReady = !!sim && simKey === currentSimKey && sharesOk;
  const orderProven = !!pick && pick.recipeOrder && pick.factoryVerified === true;
  const walletBalance = simReady && wallet && sim?.accountBalance != null ? BigInt(sim.accountBalance) : null;
  const sharesRaw = sharesOk ? parseUnits(/^\d*(\.\d*)?$/.test(sharesStr.trim()) ? sharesStr.trim() : shares.toFixed(18), 18) : 0n;
  const balanceShort = walletBalance !== null && walletBalance < sharesRaw;

  useEffect(() => {
    if (!pick || !initRef.current) return;
    if (!sharesOk) return; // the verdict card already explains the shares problem
    const key = currentSimKey;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/simulate", {
        method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal,
        body: JSON.stringify({ address: pick.address, shares, leaveIndexes: leave, account: wallet || undefined, creator: pick.creator || undefined }),
      }).then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok || d.error) throw new Error(d.error || "Onchain check failed."); return d; })
        .then((d) => {
          const orderMatches = Array.isArray(d.assets) && d.assets.length === pick.legs.length
            && d.assets.every((a: string, i: number) => a.toLowerCase() === pick.legs[i].address.toLowerCase());
          if (!orderMatches) {
            setSim(null); setSimKey("");
            setSimErr("The contract recipe order does not match the catalogue for this basket, so no transaction can be prepared safely.");
            return;
          }
          setSim(d); setSimKey(key); setSimErr("");
        })
        .catch((e) => { if (e?.name !== "AbortError") { setSim(null); setSimKey(""); setSimErr(e?.message || "Onchain check could not run. The percentages above still come from the live recipe."); } });
    }, 350);
    return () => { clearTimeout(t); ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSimKey]);

  // Follow wallet account/chain changes instead of showing a stale connection.
  useEffect(() => {
    const eth = (window as any).ethereum;
    if (!eth?.on) return;
    const onAccounts = (accounts: string[]) => {
      setConfirmTx(false);
      if (!accounts?.length) { setWallet(""); setWalletMsg("Wallet disconnected in the extension. This page never reconnects on its own."); }
      else if (accounts[0] !== walletRef.current) { setWallet(accounts[0]); setWalletMsg("Wallet account changed to " + short(accounts[0]) + ". Check the exit again before signing."); }
    };
    const onChain = (chainId: string) => {
      setConfirmTx(false);
      if (walletRef.current && chainId !== ELYSIUM)
        setWalletMsg("Your wallet left Elysium (chain 99901). It will be switched back before anything is signed.");
    };
    eth.on("accountsChanged", onAccounts);
    eth.on("chainChanged", onChain);
    return () => { eth.removeListener?.("accountsChanged", onAccounts); eth.removeListener?.("chainChanged", onChain); };
  }, []);

  function choose(c: Comp) {
    setPickAddr(c.address); setQ(""); setConfirmTx(false); setNotice("");
    const frozen = c.legs.map((l, i) => (freezeProne(l.symbol) ? i : -1)).filter((i) => i >= 0);
    setLeave(frozen.length ? [frozen.sort((a, b) => (c.legs[a].weightBps ?? 1e9) - (c.legs[b].weightBps ?? 1e9))[0]] : []);
  }
  function toggle(i: number) {
    setConfirmTx(false);
    setLeave((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i].sort((a, b) => a - b)));
  }
  async function copy(text: string, label: string) {
    setCopyErr("");
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else throw new Error("no clipboard API");
      setCopied(label); setTimeout(() => setCopied(""), 2000);
      return;
    } catch { /* fall through to the textarea route */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const done = document.execCommand("copy");
      ta.remove();
      if (!done) throw new Error("copy refused");
      setCopied(label); setTimeout(() => setCopied(""), 2000);
    } catch {
      setCopied("");
      setCopyErr("Copy failed in this browser. " + (label === "link" ? "The exit link is: " + text : "Connect a wallet and use the redeem button instead, or allow clipboard access and try again."));
    }
  }
  function shareLink() {
    if (!pick) return;
    copy(`${location.origin}/?c=${pick.address}&leave=${leave.length ? leave.join(",") : "none"}&shares=${sharesOk ? shares : 1}`, "link");
  }
  function calldata() {
    if (!pick || !simReady || !sim || !wallet) return "";
    return encodeFunctionData({
      abi: redeemAbi, functionName: "redeem",
      args: [sharesRaw, wallet as `0x${string}`, leaveMask(leave), minAmounts(sim.amounts.map((a) => BigInt(a.raw)), leave)],
    });
  }

  async function ensureElysium(eth: any) {
    const chainId = await eth.request({ method: "eth_chainId" }).catch(() => null);
    if (chainId === ELYSIUM) return;
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: ELYSIUM }] });
    } catch (e: any) {
      if (e?.code === 4902) {
        await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId: ELYSIUM, chainName: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: ["https://rpc.elysium.kinetiq.xyz"] }] });
      } else throw e;
    }
  }
  async function connect() {
    const eth = (window as any).ethereum;
    if (!eth) { setWalletMsg("No wallet found in this browser. The exit plan and exit link still work without one."); return; }
    try {
      const accounts = await eth.request({ method: "eth_requestAccounts" });
      if (!accounts?.length) { setWalletMsg("The wallet returned no account. Nothing was connected."); return; }
      await ensureElysium(eth);
      setWallet(accounts[0]); setConfirmTx(false);
      setWalletMsg("Connected on Elysium, chain 99901.");
    } catch (e: any) {
      setWalletMsg(e?.code === 4001
        ? "Wallet connection was rejected in the extension. Nothing was sent."
        : "Wallet connection was cancelled or the network switch failed. Nothing was sent.");
    }
  }
  function disconnect() { setWallet(""); setConfirmTx(false); setWalletMsg("Disconnected. This page never reconnects on its own."); }

  async function execute() {
    // txBusy guards the whole sign flow: a double-tap (or impatient second
    // tap while the wallet prompt is open) must never queue a second redeem.
    if (txBusy) return;
    if (!pick || !wallet || !simReady || !validity.ok || !orderProven || balanceShort) return;
    if (!confirmTx) { setConfirmTx(true); return; }
    setTxBusy(true);
    const eth = (window as any).ethereum;
    if (!eth) { setWalletMsg("The wallet disappeared from this browser. Nothing was sent."); setConfirmTx(false); setTxBusy(false); return; }
    try {
      // The wallet may have been switched to another chain or account since
      // connecting. Re-check both immediately before signing.
      const accounts = await eth.request({ method: "eth_accounts" }).catch(() => []);
      if (!accounts?.length || accounts[0].toLowerCase() !== wallet.toLowerCase()) {
        setWallet(accounts?.[0] || "");
        setWalletMsg("The wallet account changed, so nothing was sent. Check the exit and tap redeem again.");
        setConfirmTx(false); setTxBusy(false); return;
      }
      await ensureElysium(eth);
      const hash = await eth.request({ method: "eth_sendTransaction", params: [{ from: wallet, to: pick.address, data: calldata() }] });
      setWalletMsg("Transaction sent: " + hash);
    } catch (e: any) {
      setWalletMsg(e?.code === 4001
        ? "Transaction rejected in your wallet. Nothing was sent."
        : "Transaction was not sent. The network switch or signing failed in your wallet.");
    }
    setConfirmTx(false);
    setTxBusy(false);
  }

  const exposed = useMemo(() => list.filter((c) => c.legs.some((l) => freezeProne(l.symbol)))
    .sort((a, b) => (b.heldUsd || 0) - (a.heldUsd || 0)), [list]);
  function goBoard() { setTimeout(() => document.getElementById("board")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }
  function chooseAndGo(c: Comp) { choose(c); goBoard(); }
  function runPreset(p: { name: string; sym: string }) {
    const c = list.find((x) => x.name === p.name);
    if (!c) { setNotice(p.name + " is not in the live catalogue right now. Search for another basket."); return; }
    setPickAddr(c.address); setQ(""); setConfirmTx(false); setNotice("");
    const i = c.legs.findIndex((l) => l.symbol === p.sym);
    setLeave(i >= 0 ? [i] : []);
    goBoard();
  }

  const presets = [
    { label: "Megacap, NVIDIA leg frozen", name: "Megacap", sym: "wNVDAx" },
    { label: "Elon, Tesla leg frozen", name: "Elon", sym: "EQTSLA" },
    { label: "Compute, SpaceX leg frozen", name: "Compute", sym: "EQSPCX" },
  ];
  const busy = loading || !!err;

  return (
    <main>
      <header className="top"><nav className="pillnav">
        <Link className="brand" href="/"><img className="logoimg" src="/logo.svg" alt="LeaveBehind logo" width={36} height={36} />LeaveBehind</Link>
        <span className="navlinks"><a href="#board">Plan an exit</a><a href="#examples">Examples</a><Link href="/how-it-works">How it works</Link></span>
        <a className="cta" href="#board">Plan an exit</a>
      </nav></header>

      <section className="hero">
        <p className="liveline">Live catalogue from Montra Composites on Elysium, chain 99901.</p>
        <h1>One frozen token <img className="headtile" src="/logo.svg" alt="" width={64} height={64} /> should not trap <span>the whole basket.</span></h1>
        <p className="lede">
          A Composite can hold tokenized stocks, and an issuer can freeze one. A normal redeem would fail on that leg.
          Montra built an escape hatch into every Composite: redeem around the stuck token and leave it behind.
          Pick a basket, mark the stuck token, see exactly what you keep.
        </p>
        <form className="search" onSubmit={(e) => { e.preventDefault(); if (shown[0]) chooseAndGo(shown[0]); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search any Composite by name, symbol or address" aria-label="Search Composites" enterKeyHint="search" />
          {q && <button type="button" className="clearx" onClick={() => setQ("")} aria-label="Clear search">×</button>}
          <button type="submit" className="checkbtn" disabled={busy || !q.trim()}>Find</button>
        </form>
        <p className="searchhint">Search by basket name or symbol, a token inside it like NVDA, or its contract address. Press Enter to open the first match.</p>
        {notice && <p className="stats" role="status">{notice}</p>}
        {q && (
          <div className="results" aria-live="polite">
            {loading && <p className="noresult">Loading the live catalogue...</p>}
            {!loading && shown.length === 0 && <p className="noresult">No Composite matches that. Try a name like Bedrock, a token like NVDA, or paste the contract address.</p>}
            {!loading && shown.map((c) => (
              <button key={c.address} onClick={() => chooseAndGo(c)}>
                <CompIcon c={c} size={38} />
                <span><b>{c.name}</b><br /><span>{c.symbol}, {c.legs.length} tokens, {money(c.heldUsd)} held{c.byMontra ? ", made by Montra" : ""}</span></span>
              </button>
            ))}
          </div>
        )}
        <div className="quick">
          {presets.map((p) => <button key={p.label} disabled={busy} onClick={() => runPreset(p)}>{p.label}</button>)}
        </div>
        {totals && !loading && (
          <p className="stats">
            {totals.composites} Composites are live, and {freezeStats.n} of them hold a tokenized-stock leg an issuer could freeze. Those baskets hold {money(freezeStats.held)}. No wallet needed to plan.
          </p>
        )}
        {loading && <p className="stats">Loading the live catalogue from Montra and checking it on Elysium...</p>}
        {err && <p className="error">{err} <button onClick={() => location.reload()}>Retry</button></p>}
      </section>

      {!loading && !err && pick && plan && (
        <>
          <section className="heropanel">
            <div className="floatcard fc-left" aria-hidden="true">
              <span className="fcicon green">{I.check}</span>
              <b>{plan.keptPct != null ? `You keep ${pct(plan.keptPct)}` : "Exact amounts below"}</b>
              <small>{plan.keptUsd != null ? `about ${money(plan.keptUsd)} comes back to you` : plan.weightsKnown ? "comes back to you" : "this basket's weights are not priced"}</small>
            </div>
            <div className="floatcard fc-right" aria-hidden="true">
              <span className="fcicon blue">{I.snow}</span>
              <b>{plan.left.length ? `Give up ${plan.left.map((r: any) => r.symbol).join(", ")}` : "Nothing left behind"}</b>
              <small>{freezeStats.n} live baskets hold a leg an issuer could freeze{simReady && sim?.simulated ? ", and the simulation passed" : ""}</small>
            </div>
          <section className="board" id="board">
            <div className="basket">
              <div className="baskethead">
                <div>
                  <h2><CompIcon c={pick} size={44} />{pick.name} <span>{pick.symbol}</span></h2>
                  <p className="sub">
                    {money(pick.valueUsd)} per share, {money(pick.heldUsd)} held, {pick.holders ?? "?"} holders
                    {pick.byMontra ? ", made by Montra" : ""}. {pick.factoryVerified === true ? "Verified on the Composite factory" : pick.factoryVerified === false ? "Not on the Composite factory" : "Factory check unavailable"}
                    {" ("}{short(pick.address)}{")"}
                  </p>
                </div>
                <label className="shares">Shares
                  <input type="number" min="0" max={MAX_SHARES} step="0.1" value={sharesStr} inputMode="decimal"
                    onChange={(e) => { setSharesStr(e.target.value); setConfirmTx(false); }} aria-label="Shares to redeem" />
                </label>
              </div>
              <p className="hint">Tap a token to mark it stuck. Stuck tokens get left behind, everything else comes back to you.</p>
              {!orderProven && (
                <p className="warn">{I.alert} The recipe order for this basket could not be proven onchain, so preparing or signing a transaction is switched off. The plan below is still readable.</p>
              )}
              <div className="legs">
                {plan.rows.map((r: any) => (
                  <button key={r.index} className={"leg" + (r.left ? " left" : "")} onClick={() => toggle(r.index)} aria-pressed={r.left}>
                    <LegIcon leg={pick.legs[r.index]} left={r.left} />
                    <span className="legmain">
                      <b>{r.symbol}</b>
                      {freezeProne(r.symbol) ? <em>tokenized stock, issuer can freeze it</em> : pick.legs[r.index].reward ? <em>rewards inside the basket</em> : null}
                      <span className="legbar"><i style={{ width: (r.pct == null ? 0 : Math.min(100, r.pct)) + "%" }} /></span>
                    </span>
                    <span className="legnums">
                      <b>{pct(r.pct)}</b>
                      <span>{r.usd == null ? "" : money(r.usd)}</span>
                      <span className="legstate">{r.left ? "left behind" : "comes back"}</span>
                    </span>
                  </button>
                ))}
              </div>
              {simReady && sim ? (
                <div className="amounts">
                  <h3>Exact amounts from the contract</h3>
                  {sim.amounts.map((a, i) => (
                    <p key={i}><span>{pick.legs[i]?.symbol}</span><b>{a.left ? "0, left behind" : fmtAmount(a.formatted)}</b></p>
                  ))}
                  <p className="simnote">{sim.simulated ? "✓ " : ""}{sim.simNote}</p>
                </div>
              ) : sharesOk && !simErr ? (
                <p className="state">Checking the exact amounts on Elysium...</p>
              ) : null}
              {simErr && sharesOk && <p className="state error">{simErr}</p>}
            </div>

            <aside className="verdictcard">
              <h3>What you keep and what you give up</h3>
              {plan.keptPct != null && plan.leftPct != null ? (
                <div className="keepbar" role="img" aria-label={`You keep ${pct(plan.keptPct)}`}>
                  <i className="kept" style={{ width: plan.keptPct + "%" }} />
                  <i className="gone" style={{ width: plan.leftPct + "%" }} />
                </div>
              ) : null}
              <p className="bigkeep">
                {plan.keptPct != null
                  ? `You keep ${pct(plan.keptPct)}${plan.keptUsd != null ? `, about ${money(plan.keptUsd)}` : ""}`
                  : "Weights not priced for this basket"}
              </p>
              <p className="giveup">
                {plan.left.length
                  ? `You give up ${plan.leftPct != null ? pct(plan.leftPct) : "the stuck leg"}${plan.leftUsd != null ? `, about ${money(plan.leftUsd)}` : ""} of ${plan.left.map((r: any) => r.symbol).join(", ")}. It stays with the holders who remain, for good. There is no undo.`
                  : "Nothing is marked stuck, so this is a normal full redeem."}
              </p>
              <p className="judge">{plan.verdict}</p>
              {!validity.ok && <p className="warn">{I.alert} {validity.why}</p>}
              {!sharesOk && <p className="warn">{I.alert} Enter shares above zero (at most {MAX_SHARES.toLocaleString()}) to price the exit.</p>}
              {balanceShort && walletBalance !== null && (
                <p className="warn">{I.alert} This wallet holds {fmtAmount((Number(walletBalance) / 1e18).toString())} shares of {pick.name}, less than the {sharesStr} you entered. Lower the shares or switch wallet.</p>
              )}
              <p className="fine">Reward tokens inside the basket are listed with the legs and come back with your exit unless you mark them stuck too. Rewards still waiting outside the basket are not collected by redeeming, so collect those first.</p>

              <div className="actions">
                <button className="ghost" onClick={shareLink}>{I.copy} {copied === "link" ? "Link copied" : "Copy exit link"}</button>
                <button className="ghost" disabled={!wallet || !simReady || !validity.ok || !orderProven} onClick={() => copy(calldata(), "calldata")}>
                  {I.copy} {copied === "calldata" ? "Calldata copied" : "Copy prepared transaction"}
                </button>
              </div>
              {copyErr && <p className="fine" role="alert" style={{ wordBreak: "break-all" }}>{copyErr}</p>}
              {!wallet && <p className="txline">Connect a wallet to copy the prepared transaction. It encodes your wallet as the recipient, so the tokens can never be sent to somebody else by mistake.</p>}
              {simReady && sim && validity.ok && (
                <p className="txline">To {short(pick.address)}, recipient {wallet ? short(wallet) : "your wallet once connected"}, leaveMask {sim.leaveMask}. Minimums are set 1% under the contract preview, and zero on left-behind legs.</p>
              )}

              <div className="walletbox">
                {!wallet ? (
                  <button className="primary" onClick={connect}>{I.wallet} Connect wallet to redeem</button>
                ) : (
                  <>
                    <p className="walletline">Connected {short(wallet)} on Elysium</p>
                    <div className="actions">
                      <button className="primary" disabled={txBusy || !simReady || !validity.ok || !orderProven || balanceShort} onClick={execute}>
                        {I.exit} {txBusy ? "Waiting for your wallet..." : confirmTx ? "Tap again to sign in your wallet" : leave.length ? "Redeem, leaving the stuck leg" : "Redeem all legs"}
                      </button>
                      <button className="ghost" disabled={txBusy} onClick={disconnect}>Disconnect wallet</button>
                    </div>
                  </>
                )}
                {walletMsg && <p className="fine" role="status" style={{ wordBreak: "break-all" }}>{walletMsg}</p>}
                <p className="fine">No wallet needed to plan the exit. Nothing is sent until you sign it yourself.</p>
              </div>
            </aside>
          </section>
          </section>

        {!loading && !err && exposed.length > 0 && (
          <section className="examples" id="examples">
            
            <h2 className="sechead">These baskets could be trapped by one freeze</h2>
            <p className="exampleslabel">Examples. {exposed.length} live baskets hold a leg an issuer could freeze, {money(freezeStats.held)} held in them. Tap any one to plan its exit.</p>
            <div className="wallets">
              {exposed.slice(0, 8).map((c) => (
                <button className="wallet" key={c.address} onClick={() => chooseAndGo(c)}>
                  <span className="wtop"><CompIcon c={c} size={40} /></span>
                  <b>{c.name}</b>
                  <small>{c.legs.filter((l) => freezeProne(l.symbol)).map((l) => l.symbol).join(", ")} could freeze, {money(c.heldUsd)} held</small>
                </button>
              ))}
            </div>
          </section>
        )}

          <section className="how">
            <h2>Why LeaveBehind exists</h2>
            <p className="howlede">The recipe is fixed for life, issuers can freeze their token, and the escape hatch is already in the contract. The cost is permanent, so LeaveBehind prices it before you sign.</p>
            <Link className="howbtn" href="/how-it-works">Read how it works</Link>
          </section>
        </>
      )}

      <footer><img className="logoimg small" src="/logo.svg" alt="LeaveBehind logo" width={26} height={26} /> LeaveBehind. One frozen token should not trap the whole basket. <Link href="/how-it-works">How it works</Link></footer>
    </main>
  );
}
