"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { encodeFunctionData, parseAbi } from "viem";
// @ts-ignore plain mjs helpers, tested in tests/
import { exitPlan, validateLeave, leaveMask, minAmounts, freezeProne, searchComposites } from "../lib/leavebehind.mjs";

type Leg = { address: string; symbol: string; weightBps: number; imageUrl: string | null };
type Comp = { address: string; name: string; symbol: string; byMontra: boolean; creator: string; legs: Leg[]; holders: number | null; heldUsd: number | null; valueUsd: number | null; pool: boolean; imageUrl: string | null; factoryVerified: boolean | null };
type Sim = { amounts: { raw: string; formatted: string; left: boolean }[]; leaveMask: string; simulated: boolean | null; simNote: string };

const money = (n: number | null) => n == null ? "not priced" : "$" + n.toLocaleString(undefined, { maximumFractionDigits: n < 100 ? 2 : 0 });
const pct = (n: number) => n.toFixed(1) + "%";
const short = (a: string) => a.slice(0, 6) + "..." + a.slice(-4);
const redeemAbi = parseAbi(["function redeem(uint256 shares, address to, uint256 leaveMask, uint256[] minAmounts) returns (uint256[])"]);

const initials = (n: string) => n.replace(/[^A-Za-z0-9 ]/g, "").split(" ").filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
const compImage = (c: Comp) => c.imageUrl || c.legs.find(l => l.imageUrl)?.imageUrl || null;
function CompIcon({ c, size = 44 }: { c: Comp; size?: number }) {
  const [bad, setBad] = useState(false);
  const src = compImage(c);
  if (src && !bad) return <img className="compicon" src={src} alt={c.name + " logo"} width={size} height={size} loading="eager" decoding="async" onError={() => setBad(true)} />;
  return <span className="compicon fallback" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-label={c.name + " initials"}>{initials(c.name)}</span>;
}
function LegIcon({ leg, left }: { leg: Leg; left: boolean }) {
  const [bad, setBad] = useState(false);
  if (leg.imageUrl && !bad) return <span className="legicon"><img src={leg.imageUrl} alt={leg.symbol + " logo"} width={42} height={42} loading="eager" decoding="async" onError={() => setBad(true)} /></span>;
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
  const [q, setQ] = useState("");
  const [pickAddr, setPickAddr] = useState("");
  const [leave, setLeave] = useState<number[]>([]);
  const [shares, setShares] = useState(1);
  const [sim, setSim] = useState<Sim | null>(null);
  const [simErr, setSimErr] = useState("");
  const [copied, setCopied] = useState("");
  const [wallet, setWallet] = useState("");
  const [walletMsg, setWalletMsg] = useState("");
  const [confirmTx, setConfirmTx] = useState(false);
  const initRef = useRef(false);

  useEffect(() => {
    fetch("/api/catalogue").then((r) => r.json()).then((d) => {
      if (d.error) { setErr(d.error); return; }
      const comps: Comp[] = d.composites || [];
      setList(comps); setTotals(d.totals);
      const params = new URLSearchParams(location.search);
      const wanted = (params.get("c") || "").toLowerCase();
      const start = comps.find((c) => c.address.toLowerCase() === wanted)
        || comps.find((c) => c.name === "Megacap") || comps[0];
      if (start) {
        setPickAddr(start.address);
        const fromUrl = (params.get("leave") || "").split(",").map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < start.legs.length);
        if (fromUrl.length) setLeave(fromUrl);
        else {
          const frozen = start.legs.map((l, i) => (freezeProne(l.symbol) ? i : -1)).filter((i) => i >= 0);
          setLeave(frozen.length ? [frozen.sort((a, b) => start.legs[a].weightBps - start.legs[b].weightBps)[0]] : []);
        }
        const s = Number(params.get("shares"));
        if (s > 0) setShares(s);
      }
      initRef.current = true;
    }).catch(() => setErr("Could not load the live catalogue. Check your connection and refresh."))
      .finally(() => setLoading(false));
  }, []);

  const pick = useMemo(() => list.find((c) => c.address === pickAddr) || null, [list, pickAddr]);
  const plan = useMemo(() => (pick ? exitPlan(pick.legs, leave, shares, pick.valueUsd) : null), [pick, leave, shares]);
  const validity = pick ? validateLeave(leave, pick.legs.length) : { ok: false, why: "" };
  const shown: Comp[] = useMemo(() => searchComposites(list, q).slice(0, 8), [list, q]);
  const freezeStats = useMemo(() => {
    const exposed = list.filter((c) => c.legs.some((l) => freezeProne(l.symbol)));
    return { n: exposed.length, held: exposed.reduce((s, c) => s + (c.heldUsd || 0), 0) };
  }, [list]);

  useEffect(() => {
    if (!pick || !initRef.current) return;
    const t = setTimeout(() => {
      fetch("/api/simulate", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: pick.address, shares, leaveIndexes: leave, account: wallet || undefined, creator: pick.creator }),
      }).then((r) => r.json()).then((d) => {
        if (d.error) { setSimErr(d.error); setSim(null); } else { setSim(d); setSimErr(""); }
      }).catch(() => setSimErr("Onchain check could not run. The percentages above still come from the live recipe."));
    }, 350);
    return () => clearTimeout(t);
  }, [pickAddr, leave, shares, wallet]);

  function choose(c: Comp) {
    setPickAddr(c.address); setQ(""); setConfirmTx(false);
    const frozen = c.legs.map((l, i) => (freezeProne(l.symbol) ? i : -1)).filter((i) => i >= 0);
    setLeave(frozen.length ? [frozen.sort((a, b) => c.legs[a].weightBps - c.legs[b].weightBps)[0]] : []);
  }
  function toggle(i: number) {
    setConfirmTx(false);
    setLeave((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i].sort((a, b) => a - b)));
  }
  function copy(text: string, label: string) {
    navigator.clipboard?.writeText(text).then(() => { setCopied(label); setTimeout(() => setCopied(""), 2000); });
  }
  function shareLink() {
    if (!pick) return;
    copy(`${location.origin}/?c=${pick.address}&leave=${leave.join(",")}&shares=${shares}`, "link");
  }
  function calldata() {
    if (!pick || !sim) return "";
    const sharesRaw = BigInt(Math.round(shares * 1e6)) * 10n ** 12n;
    return encodeFunctionData({
      abi: redeemAbi, functionName: "redeem",
      args: [sharesRaw, (wallet || pick.creator) as `0x${string}`, leaveMask(leave), minAmounts(sim.amounts.map((a) => BigInt(a.raw)), leave)],
    });
  }

  async function connect() {
    const eth = (window as any).ethereum;
    if (!eth) { setWalletMsg("No wallet found in this browser. The exit plan and prepared transaction still work without one."); return; }
    try {
      const accounts = await eth.request({ method: "eth_requestAccounts" });
      try {
        await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x1863d" }] });
      } catch (e: any) {
        if (e?.code === 4902) {
          await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId: "0x1863d", chainName: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: ["https://rpc.elysium.kinetiq.xyz"] }] });
        } else throw e;
      }
      setWallet(accounts[0]); setWalletMsg("Connected on Elysium, chain 99901.");
    } catch { setWalletMsg("Wallet connection was cancelled or the network switch failed. Nothing was sent."); }
  }
  function disconnect() { setWallet(""); setConfirmTx(false); setWalletMsg("Disconnected. This page never reconnects on its own."); }

  async function execute() {
    if (!pick || !wallet || !sim) return;
    if (!confirmTx) { setConfirmTx(true); return; }
    const eth = (window as any).ethereum;
    try {
      const hash = await eth.request({ method: "eth_sendTransaction", params: [{ from: wallet, to: pick.address, data: calldata() }] });
      setWalletMsg("Transaction sent: " + hash);
    } catch { setWalletMsg("Transaction was not sent. You may have rejected it, or the wallet could not sign it."); }
    setConfirmTx(false);
  }

  const exposed = useMemo(() => list.filter((c) => c.legs.some((l) => freezeProne(l.symbol)))
    .sort((a, b) => (b.heldUsd || 0) - (a.heldUsd || 0)), [list]);
  function goBoard() { setTimeout(() => document.getElementById("board")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }
  function chooseAndGo(c: Comp) { choose(c); goBoard(); }
  function runPreset(p: { name: string; sym: string }) {
    const c = list.find((x) => x.name === p.name);
    if (!c) return;
    setPickAddr(c.address); setQ(""); setConfirmTx(false);
    const i = c.legs.findIndex((l) => l.symbol === p.sym);
    setLeave(i >= 0 ? [i] : []);
    goBoard();
  }

  const presets = [
    { label: "Megacap, NVIDIA leg frozen", name: "Megacap", sym: "wNVDAx" },
    { label: "Elon, Tesla leg frozen", name: "Elon", sym: "EQTSLA" },
    { label: "Compute, SpaceX leg frozen", name: "Compute", sym: "EQSPCX" },
  ];

  return (
    <main>
      <header className="top"><nav className="pillnav">
        <a className="brand" href="/"><img className="logoimg" src="/logo.svg" alt="LeaveBehind logo" width={36} height={36} />LeaveBehind</a>
        <span className="navlinks"><a href="#board">Plan an exit</a><a href="#examples">Examples</a><a href="/how-it-works">How it works</a></span>
        <a className="cta" href="#board">Plan an exit ›</a>
      </nav></header>

      <section className="hero">
        <p className="badge"><i /> Live on Montra Composites, Elysium</p>
        <h1>One frozen token <img className="headtile" src="/logo.svg" alt="" width={64} height={64} /> should not trap <span>the whole basket.</span></h1>
        <p className="lede">
          A Composite can hold tokenized stocks, and an issuer can freeze one. A normal redeem would fail on that leg.
          Montra built an escape hatch into every Composite: redeem around the stuck token and leave it behind.
          Pick a basket, mark the stuck token, see exactly what you keep.
        </p>
        <form className="search" onSubmit={(e) => { e.preventDefault(); if (shown[0]) chooseAndGo(shown[0]); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search any Composite by name, symbol or address" aria-label="Search Composites" enterKeyHint="search" />
          {q && <button type="button" className="clearx" onClick={() => setQ("")} aria-label="Clear search">×</button>}
          <button type="submit" className="checkbtn">Find</button>
        </form>
        <p className="searchhint">Type a name and press Enter, or tap a preset. The clear × inside the box wipes it.</p>
        {q && !loading && (
          <div className="results">
            {shown.length === 0 && <p className="noresult">No Composite matches that. Try a name like Bedrock.</p>}
            {shown.map((c) => (
              <button key={c.address} onClick={() => chooseAndGo(c)}>
                <CompIcon c={c} size={38} />
                <span><b>{c.name}</b><br /><span>{c.symbol} · {c.legs.length} tokens · {money(c.heldUsd)} held{c.byMontra ? " · made by Montra" : ""}</span></span>
              </button>
            ))}
          </div>
        )}
        <div className="quick">
          {presets.map((p) => <button key={p.label} onClick={() => runPreset(p)}>{p.label}</button>)}
        </div>
        {totals && !loading && (
          <p className="stats">
            {totals.composites} Composites live · {freezeStats.n} hold a tokenized-stock leg an issuer could freeze · {money(freezeStats.held)} held in those baskets. No wallet needed to plan.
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
              <b>You keep {pct(plan.keptPct)}</b>
              <small>{plan.keptUsd != null ? `about ${money(plan.keptUsd)} comes back to you` : "comes back to you"}</small>
            </div>
            <div className="floatcard fc-right" aria-hidden="true">
              <span className="fcicon blue">{I.snow}</span>
              <b>{plan.left.length ? `Give up ${plan.left.map((r: any) => r.symbol).join(", ")}` : "Nothing left behind"}</b>
              <small>{freezeStats.n} live baskets hold a leg an issuer could freeze{sim?.simulated ? " · simulation passed" : ""}</small>
            </div>
          <section className="board" id="board">
            <div className="basket">
              <div className="baskethead">
                <div>
                  <h2><CompIcon c={pick} size={44} />{pick.name} <span>{pick.symbol}</span></h2>
                  <p className="sub">
                    {money(pick.valueUsd)} per share · {money(pick.heldUsd)} held · {pick.holders ?? "?"} holders
                    {pick.byMontra ? " · made by Montra" : ""} · {pick.factoryVerified ? "verified on the Composite factory" : "factory check unavailable"}
                  </p>
                </div>
                <label className="shares">Shares
                  <input type="number" min="0" step="0.1" value={shares}
                    onChange={(e) => setShares(Math.max(0, Number(e.target.value) || 0))} aria-label="Shares to redeem" />
                </label>
              </div>
              <p className="hint">Tap a token to mark it stuck. Stuck tokens get left behind, everything else comes back to you.</p>
              <div className="legs">
                {plan.rows.map((r: any) => (
                  <button key={r.index} className={"leg" + (r.left ? " left" : "")} onClick={() => toggle(r.index)} aria-pressed={r.left}>
                    <LegIcon leg={pick.legs[r.index]} left={r.left} />
                    <span className="legmain">
                      <b>{r.symbol}</b>
                      {freezeProne(r.symbol) && <em>tokenized stock, issuer can freeze it</em>}
                      <span className="legbar"><i style={{ width: Math.min(100, r.pct) + "%" }} /></span>
                    </span>
                    <span className="legnums">
                      <b>{pct(r.pct)}</b>
                      <span>{r.usd == null ? "" : money(r.usd)}</span>
                      <span className="legstate">{r.left ? "left behind" : "comes back"}</span>
                    </span>
                  </button>
                ))}
              </div>
              {sim && (
                <div className="amounts">
                  <h3>Exact amounts from the contract</h3>
                  {sim.amounts.map((a, i) => (
                    <p key={i}><span>{pick.legs[i]?.symbol}</span><b>{a.left ? "0, left behind" : Number(a.formatted).toLocaleString(undefined, { maximumFractionDigits: 6 })}</b></p>
                  ))}
                  <p className="simnote">{sim.simulated ? "✓ " : ""}{sim.simNote}</p>
                </div>
              )}
              {simErr && <p className="state error">{simErr}</p>}
            </div>

            <aside className="verdictcard">
              <h3>Your exit</h3>
              <div className="keepbar" role="img" aria-label={`You keep ${pct(plan.keptPct)}`}>
                <i className="kept" style={{ width: plan.keptPct + "%" }} />
                <i className="gone" style={{ width: plan.leftPct + "%" }} />
              </div>
              <p className="bigkeep">You keep {pct(plan.keptPct)}{plan.keptUsd != null ? `, about ${money(plan.keptUsd)}` : ""}</p>
              <p className="giveup">
                {plan.left.length
                  ? `You give up ${pct(plan.leftPct)}${plan.leftUsd != null ? `, about ${money(plan.leftUsd)}` : ""} of ${plan.left.map((r: any) => r.symbol).join(", ")}. It stays with the holders who remain, for good. There is no undo.`
                  : "Nothing is marked stuck, so this is a normal full redeem."}
              </p>
              <p className="judge">{plan.verdict}</p>
              {!validity.ok && <p className="warn">{I.alert} {validity.why}</p>}
              <p className="fine">Redeeming does not collect waiting rewards. Collect them first if this basket has any, or your share of them stays behind too.</p>

              <div className="actions">
                <button className="ghost" onClick={shareLink}>{I.copy} {copied === "link" ? "Link copied" : "Copy exit link"}</button>
                <button className="ghost" disabled={!sim || !validity.ok} onClick={() => copy(calldata(), "calldata")}>
                  {I.copy} {copied === "calldata" ? "Calldata copied" : "Copy prepared transaction"}
                </button>
              </div>
              {sim && validity.ok && (
                <p className="txline">To {short(pick.address)} · leaveMask {sim.leaveMask} · minimums set 1% under the contract preview, zero on left-behind legs.</p>
              )}

              <div className="walletbox">
                {!wallet ? (
                  <button className="primary" onClick={connect}>{I.wallet} Connect wallet to redeem</button>
                ) : (
                  <>
                    <p className="walletline">Connected {short(wallet)} on Elysium</p>
                    <div className="actions">
                      <button className="primary" disabled={!sim || !validity.ok} onClick={execute}>
                        {I.exit} {confirmTx ? "Tap again to sign in your wallet" : "Redeem, leaving the stuck leg"}
                      </button>
                      <button className="ghost" onClick={disconnect}>Disconnect wallet</button>
                    </div>
                  </>
                )}
                {walletMsg && <p className="fine">{walletMsg}</p>}
                <p className="fine">No wallet needed to plan the exit. Nothing is sent until you sign it yourself.</p>
              </div>
            </aside>
          </section>
          </section>

        {!loading && !err && exposed.length > 0 && (
          <section className="examples" id="examples">
            <p className="seclabel"><i /> Exposed baskets</p>
            <h2 className="sechead">Baskets one freeze<br />could trap</h2>
            <p className="exampleslabel">Examples. {exposed.length} live baskets hold a leg an issuer could freeze, {money(freezeStats.held)} held in them. Tap any one to plan its exit.</p>
            <div className="wallets">
              {exposed.slice(0, 8).map((c) => (
                <button className="wallet" key={c.address} onClick={() => chooseAndGo(c)}>
                  <span className="wtop"><CompIcon c={c} size={40} /><i className="wdot2">↗</i></span>
                  <b>{c.name}</b>
                  <small>{c.legs.filter((l) => freezeProne(l.symbol)).map((l) => l.symbol).join(", ")} could freeze · {money(c.heldUsd)} held</small>
                </button>
              ))}
            </div>
          </section>
        )}

          <section className="how">
            <h2>Why this exists</h2>
            <p className="howlede">The recipe is fixed for life, issuers can freeze their token, and the escape hatch is already in the contract. The cost is permanent, so LeaveBehind prices it before you sign.</p>
            <a className="howbtn" href="/how-it-works">Read how it works ›</a>
          </section>
        </>
      )}

      <footer><img className="logoimg small" src="/logo.svg" alt="LeaveBehind logo" width={26} height={26} /> LeaveBehind. One frozen token should not trap the whole basket. <a href="/how-it-works">How it works</a></footer>
    </main>
  );
}
