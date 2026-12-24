
"use client";
import { useEffect, useRef, useState } from "react";
import { T, LANGS, type Lang } from "@/lib/i18n";

type Msg = { role: "user" | "genie" | "tool"; text?: string; tool?: any };
const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];

export default function Home() {
  const [token, setToken] = useState<string>("");
  const [profile, setProfile] = useState<any>({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500, address: "Indiranagar, Bengaluru", name: "Guest" });
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "genie", text: "Namaste! I'm Genie 🧞 Tell me what you're craving — e.g. “order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian”. I check your diet & allergens in code, and I never order without your confirmation." }]);
  const [input, setInput] = useState("");
  const [cart, setCart] = useState<any>(null);
  const [confirmation, setConfirmation] = useState<any>(null);
  const [order, setOrder] = useState<any>(null);
  const [suggestions, setSuggestions] = useState<string[]>(["Spicy veg under ₹300 in 30 minutes", "Chicken biryani for two", "Light Jain lunch", "Dessert under ₹150", "Kuch teekha khilao, ₹250 ke andar"]);
  const [busy, setBusy] = useState(false);
  const [lang, setLang] = useState<Lang>("en");
  const [why, setWhy] = useState<any>(null);
  const [audit, setAudit] = useState<string[]>([]);
  const [usual, setUsual] = useState<string>("");
  const t = T[lang];
  const [showProfile, setShowProfile] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, cart, order]);

  async function ensureToken(p = profile) {
    const res = await fetch("/api/eval/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
    const data = await res.json(); setToken(data.token); return data.token as string;
  }
  useEffect(() => { ensureToken();
    const saved = localStorage.getItem("twiggy-lang") as Lang; if (saved) setLang(saved);
    setUsual(localStorage.getItem("twiggy-usual") || "");
    const g = new URLSearchParams(location.search).get("group");
    if (g) { try { const items = JSON.parse(atob(g)); setMsgs(m => [...m, { role: "genie", text: `👥 Group order link opened: ${items.map((i:any)=>i.name+" × "+i.quantity).join(", ")}. Tell me what to add for you!` }]); } catch {} }
  }, []);
  async function applyProfile() { setShowProfile(false); await ensureToken(); setCart(null); setConfirmation(null);
    setMsgs(m => [...m, { role: "genie", text: `Profile updated: ${profile.diet}, allergens [${profile.allergens.join(", ") || "none"}], ${profile.city}, budget ₹${profile.budget}. Guardrails now enforce exactly this.` }]); }

  async function send(text: string) {
    if (!text.trim() || busy) return;
    if (/confirm order/i.test(text) && confirmation) return confirmOrder();
    setMsgs(m => [...m, { role: "user", text }]); setInput(""); setBusy(true); setSuggestions([]);
    const tok = token || (await ensureToken());
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` }, body: JSON.stringify({ message: text, lang }) });
      const reader = res.body!.getReader(); const dec = new TextDecoder(); let buf = "";
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n"); buf = parts.pop() || "";
        for (const part of parts) {
          if (!part.startsWith("data: ")) continue;
          const e = JSON.parse(part.slice(6));
          if (e.type === "tool" && e.status === "done") setMsgs(m => [...m, { role: "tool", tool: e }]);
          if (e.type === "tool" && e.status === "error") setMsgs(m => [...m, { role: "tool", tool: e }]);
          if (e.type === "text") { setMsgs(m => [...m, { role: "genie", text: e.text }]);
            if ((window as any).__twiggyVoice && window.speechSynthesis) { const u = new SpeechSynthesisUtterance(e.text.replace(/[*#]/g,"")); u.lang = LANGS.find(l => l.code === lang)!.speech; speechSynthesis.speak(u); } }
          if (e.type === "cart") { setCart(e.cart); if (e.confirmation_id) setConfirmation(e); }
          if (e.type === "suggestions") setSuggestions(e.items);
          if (e.type === "why") { setWhy(e); localStorage.setItem("twiggy-usual", e.dish.name); setUsual(e.dish.name); }
          if (e.type === "audit") setAudit(e.entries);
        }
      }
    } catch (e: any) { setMsgs(m => [...m, { role: "genie", text: "⚠️ " + e.message }]); }
    setBusy(false);
  }
  async function confirmOrder() {
    if (!confirmation) return;
    setMsgs(m => [...m, { role: "user", text: "✅ Confirm order" }]); setBusy(true);
    const res = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "place", confirmation_id: confirmation.confirmation_id, confirm_high_value: true }) });
    const data = await res.json();
    if (data.order) { setOrder(data.order); setCart(null); setConfirmation(null);
      setMsgs(m => [...m, { role: "genie", text: `🎉 Order placed at ${data.order.restaurant_name}! Total ₹${data.order.total_inr}, ETA ~${data.order.eta_minutes} min. Tracking below — it advances every minute in this simulator.` }]);
    } else setMsgs(m => [...m, { role: "genie", text: "⚠️ " + (data.error?.message || "Could not place order") }]);
    setBusy(false);
  }
  async function track() {
    if (!order) return;
    const res = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "track", order_id: order.order_id }) });
    const data = await res.json(); if (data.order) setOrder(data.order);
  }
  function voice() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { alert("Voice input needs Chrome. Type instead — Hinglish works too!"); return; }
    const rec = new SR(); rec.lang = LANGS.find(l => l.code === lang)!.speech; rec.onresult = (e: any) => send(e.results[0][0].transcript); rec.start();
  }
  const toggleAllergen = (a: string) => setProfile((p: any) => ({ ...p, allergens: p.allergens.includes(a) ? p.allergens.filter((x: string) => x !== a) : [...p.allergens, a] }));

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", background: "linear-gradient(160deg,#0f1020,#1b1035 55%,#2b0f2e)", color: "#f5f3ff", minHeight: "100vh" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 22px", maxWidth: 1200, margin: "0 auto" }}>
        <div><div style={{ fontSize: 26, fontWeight: 800 }}>🧞 Twiggy <span style={{ color: "#fbbf24" }}>Genie</span></div>
        <div style={{ opacity: .75, fontSize: 13 }}>{t.tagline}</div></div>
        <div style={{ display:"flex", gap:8, alignItems:"center" }}>
          <select value={lang} onChange={e => { const l = e.target.value as Lang; setLang(l); localStorage.setItem("twiggy-lang", l);
            setMsgs(m => [...m, { role: "genie", text: T[l].welcome }]); }} style={inp} aria-label="Language">
            {LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
          <button onClick={() => setShowProfile(!showProfile)} style={btn("#f59e0b")}>👤 {profile.diet} · {profile.city} · ₹{profile.budget}</button>
        </div>
      </header>

      {showProfile && (
        <section style={{ maxWidth: 1200, margin: "0 auto 14px", padding: "0 22px" }}><div style={card}>
          <b>Your profile (enforced by code guardrails)</b>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 12 }}>
            <label>Diet <select value={profile.diet} onChange={e => setProfile({ ...profile, diet: e.target.value })} style={inp}>
              <option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-veg</option></select></label>
            <label>City <select value={profile.city} onChange={e => setProfile({ ...profile, city: e.target.value })} style={inp}>{CITIES.map(c => <option key={c}>{c}</option>)}</select></label>
            <label>Budget ₹<input type="number" value={profile.budget} onChange={e => setProfile({ ...profile, budget: Number(e.target.value) })} style={{ ...inp, width: 90 }} /></label>
            <label>Address <input value={profile.address} onChange={e => setProfile({ ...profile, address: e.target.value })} style={inp} /></label>
          </div>
          <div style={{ marginTop: 12 }}>Allergens (never ordered): {ALLERGENS.map(a =>
            <button key={a} onClick={() => toggleAllergen(a)} style={{ ...chip, background: profile.allergens.includes(a) ? "#dc2626" : "#312e4d" }}>{a}</button>)}</div>
          <button onClick={applyProfile} style={{ ...btn("#16a34a"), marginTop: 14 }}>Save profile</button>
          <span style={{ marginLeft: 12, opacity: .7, fontSize: 13 }}>Demo login: demo@twiggy.app / demo1234 · MCP: POST /mcp with Bearer token from /api/eval/token</span>
        </div></section>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 340px", gap: 18, maxWidth: 1200, margin: "0 auto", padding: "0 22px 30px" }} className="layout">
        <section style={card}>
          <div style={{ height: "58vh", overflowY: "auto", paddingRight: 6 }}>
            {msgs.map((m, i) => m.role === "tool" ? (
              <div key={i} style={{ fontFamily: "monospace", fontSize: 12, background: "#17142e", border: "1px solid #3b3670", borderRadius: 10, padding: "7px 10px", margin: "6px 0", color: m.tool.status === "error" ? "#fca5a5" : "#a5b4fc" }}>
                🔧 {m.tool.name}({JSON.stringify(m.tool.args)}) {m.tool.status === "error" ? "→ ⚠️ " + m.tool.error : "→ ✓"}
              </div>
            ) : (
              <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", margin: "8px 0" }}>
                <div style={{ maxWidth: "82%", padding: "11px 15px", borderRadius: 16, lineHeight: 1.5, whiteSpace: "pre-wrap",
                  background: m.role === "user" ? "#f59e0b" : "#26224a", color: m.role === "user" ? "#1c1005" : "#f5f3ff" }}
                  dangerouslySetInnerHTML={{ __html: (m.text || "").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>") }} />
              </div>
            ))}
            {busy && <div style={{ opacity: .7 }}>{t.thinking}</div>}
            <div ref={bottom} />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
            {suggestions.map(s => <button key={s} onClick={() => send(s)} style={chip}>{s}</button>)}
          </div>
          <form onSubmit={e => { e.preventDefault(); send(input); }} style={{ display: "flex", gap: 8 }}>
            <input value={input} onChange={e => setInput(e.target.value)} placeholder={t.placeholder} style={{ ...inp, flex: 1, padding: "13px 15px", fontSize: 16 }} />
            <button type="button" onClick={voice} style={btn("#312e4d")} title="Voice ordering">🎤</button>
            <button style={btn("#f59e0b")}>{t.send}</button>
          </form>
        </section>

        <aside>
          <section style={card}>
            <b>🛒 {t.cart}</b>
            {!cart?.items?.length ? <p style={{ opacity: .7 }}>{t.empty}</p> : <>
              {cart.items.map((i: any) => <div key={i.dish_id} style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                <span>{i.name} × {i.quantity}<br /><small style={{ opacity: .65 }}>{i.dish_id} · {i.veg_type} · 🌶{i.spice_level}</small></span><b>₹{i.line_total_inr}</b></div>)}
              <hr style={{ borderColor: "#3b3670" }} />
              <Row k="Subtotal" v={cart.subtotal_inr} /><Row k="Delivery" v={cart.delivery_fee_inr} /><Row k="Taxes (5%)" v={cart.taxes_inr} />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 18, marginTop: 8 }}><b>Total</b><b>₹{cart.total_inr}</b></div>
              <p style={{ opacity: .75 }}>📍 {cart.restaurant_name} · ETA ~{cart.eta_minutes} min</p>
              {confirmation && <button onClick={confirmOrder} disabled={busy} style={{ ...btn("#16a34a"), width: "100%", padding: 13, fontSize: 16 }}>
                {confirmation.requires_high_value_confirmation ? `⚠️ Confirm ₹${cart.total_inr} order (above ₹2,000)` : `✅ Confirm order · ₹${cart.total_inr}`}</button>}
            </>}
          </section>
          {order && <section style={{ ...card, marginTop: 16 }}>
            <b>📦 {t.tracking}</b>
            <p style={{ opacity: .8 }}>{order.restaurant_name} · ₹{order.total_inr} · <b>{order.status}</b></p>
            {order.timeline.map((t: any) => <div key={t.step} style={{ opacity: t.done ? 1 : .4, margin: "5px 0" }}>{t.done ? "●" : "○"} {t.step.replaceAll("_", " ")}</div>)}
            <button onClick={track} style={{ ...btn("#312e4d"), marginTop: 10 }}>{t.refresh}</button>
          </section>}
          {why && <section style={{ ...card, marginTop: 16, fontSize: 13, lineHeight: 1.7 }}>
            <b>💡 {t.why} — {why.dish.name}</b>
            {why.breakdown.map((b: any) => <div key={b.label} style={{ display:"flex", justifyContent:"space-between" }}><span style={{opacity:.75}}>{b.label}</span><b>{b.value}</b></div>)}
            <div style={{ marginTop:6 }}>{"🌶".repeat(why.dish.spice_level)}<span style={{opacity:.3}}>{"🌶".repeat(5-why.dish.spice_level)}</span> · {why.dish.veg_type} · ₹{why.dish.price_inr}</div>
          </section>}
          {audit.length > 0 && <section style={{ ...card, marginTop: 16, fontSize: 13, lineHeight: 1.7, borderColor:"#16a34a" }}>
            <b>{t.audit}</b>{audit.map((a,i) => <div key={i}>{a}</div>)}
          </section>}
          <section style={{ ...card, marginTop: 16, fontSize: 13, lineHeight: 1.6 }}>
            {usual && <p>⭐ {t.usual}: <button style={chip} onClick={() => send("order " + usual)}>{usual}</button></p>}
            <button style={btn("#312e4d")} onClick={() => { const items = cart?.items || []; const link = location.origin + "/?group=" + btoa(JSON.stringify(items));
              navigator.clipboard?.writeText(link); alert(link); }}>{t.group}</button>
            <p style={{opacity:.75}}>🎤 Voice: tap mic, speak in your language. Replies can be spoken back.</p>
          </section>
          <section style={{ ...card, marginTop: 16, fontSize: 13, lineHeight: 1.6 }}>
            <b>🔌 Use from any AI assistant</b>
            <p style={{ opacity: .8 }}>MCP endpoint <code>/mcp</code> (Streamable HTTP). Get a token: <code>POST /api/eval/token</code>, then connect Claude Desktop / Cursor / MCP Inspector with Bearer auth. Tools: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order.</p>
          </section>
        </aside>
      </div>
      <style>{`@media (max-width: 860px){ .layout{grid-template-columns:1fr !important} }`}</style>
    </main>
  );
}
const card: React.CSSProperties = { background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.14)", borderRadius: 18, padding: 18, backdropFilter: "blur(8px)" };
const inp: React.CSSProperties = { background: "#17142e", color: "#fff", border: "1px solid #3b3670", borderRadius: 10, padding: "8px 10px", marginLeft: 6 };
const chip: React.CSSProperties = { background: "#312e4d", color: "#e0e7ff", border: "1px solid #4c4685", borderRadius: 999, padding: "7px 13px", cursor: "pointer", marginRight: 6, marginTop: 6 };
const btn = (bg: string): React.CSSProperties => ({ background: bg, color: bg === "#f59e0b" ? "#1c1005" : "#fff", border: "none", borderRadius: 12, padding: "11px 18px", fontWeight: 700, cursor: "pointer" });
function Row({ k, v }: any) { return <div style={{ display: "flex", justifyContent: "space-between", opacity: .85 }}><span>{k}</span><span>₹{v}</span></div>; }
