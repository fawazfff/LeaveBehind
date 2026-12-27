import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "How LeaveBehind works | Redeem around a frozen token",
  description: "A frozen tokenized-stock leg can block a full Composite redeem. Learn how the leave-behind mask works, what you give up for good, and why rewards need collecting first.",
};
export default function HowItWorks() {
  return (
    <main>
      <header className="top"><nav className="pillnav">
        <a className="brand" href="/"><img className="logoimg" src="/logo.svg" alt="LeaveBehind logo" width={36} height={36} />LeaveBehind</a>
        <span className="navlinks"><a href="/">Plan an exit</a><a href="/how-it-works">How it works</a></span>
        <a className="cta" href="/">Plan an exit ›</a>
      </nav></header>

      <section className="howhero">
        <p className="badge"><b>Plain words</b><i /> No wallet needed to plan</p>
        <h1>How the exit works</h1>
        <p className="lede">A Montra Composite recipe is fixed for life. Nobody can swap a bad token out, not even Montra. That is fine until an issuer freezes one leg inside your basket.</p>
      </section>

      <section className="steps">
        <article><span>1</span><h2>The frozen leg</h2><p>Composites can hold tokenized stocks. The issuer behind that stock token can freeze it, and Montra's own docs warn that a frozen token makes a full redemption fail. Your whole basket looks trapped because of one leg.</p></article>
        <article><span>2</span><h2>Mark it stuck</h2><p>Pick your basket and tap the frozen token. It slides aside. Everything else stays in your exit. You can mark more than one leg, but leaving every leg behind is refused by the contract itself.</p></article>
        <article><span>3</span><h2>See the trade</h2><p>LeaveBehind prices what you keep and what you give up, in percent, dollars and exact token amounts from the contract's own previewRedeem. The full redeem call is also simulated against the live contract where a holder balance allows it.</p></article>
        <article><span>4</span><h2>Redeem around it</h2><p>Copy a shareable exit link, copy the prepared transaction, or connect a wallet on Elysium and sign it yourself. The contract makes no call to the frozen token, so it cannot block you.</p></article>
      </section>

      <section className="how">
        <h2>What you give up, in plain words</h2>
        <ol>
          <li><b>The mask.</b> Every Composite redeem takes a leave-behind mask. Bit by bit, it names the legs to skip. LeaveBehind builds that mask in the contract's own recipe order, so the token you mark is the token you actually leave.</li>
          <li><b>Forever means forever.</b> What you leave behind stays with the holders who remain. It does not come back to you later, even if the issuer unfreezes the token. There is no undo, which is why the cost is priced before you sign.</li>
          <li><b>Rewards stay behind too.</b> Redeeming does not collect waiting rewards. If your basket has rewards waiting, collect them first, or your share of them stays behind with the rest.</li>
          <li><b>Planning sends nothing.</b> The plan, the link and the prepared transaction need no wallet and no money. Nothing moves until you connect a wallet, tap twice to confirm, and sign it yourself. Disconnect is always visible, and this page never reconnects on its own.</li>
        </ol>
        <p className="fine">Catalogue from Montra's public API, every basket verified against the Composite factory on Elysium, chain 99901, amounts from each contract's previewRedeem. Built for the Montra Composites competition. Not financial advice. Check the address before you sign.</p>
        <a className="howbtn" href="/">Try it on Megacap, NVIDIA leg frozen ›</a>
      </section>
      <footer><img className="logoimg small" src="/logo.svg" alt="LeaveBehind logo" width={26} height={26} /> LeaveBehind. One frozen token should not trap the whole basket. <a href="/">Back to the planner</a></footer>
    </main>
  );
}
