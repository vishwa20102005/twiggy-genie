"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { T, UI, AUTH, LANGS, type Lang } from "@/lib/i18n";
import { clearSession, loadSession, type Session } from "@/lib/session";

type Msg = { role: "user" | "genie" | "tool"; text?: string; tool?: any };
type View = "chat" | "browse" | "favourites" | "orders" | "profile";
type Toast = {
  id: number;
  kind: "success" | "error" | "info";
  text: string;
  action?: { label: string; run: () => void };
};
type Favourites = { restaurants: any[]; dishes: any[] };

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const CUISINES = [
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Seafood",
  "Desserts",
];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];
const DEFAULT_PROFILE = {
  diet: "veg",
  allergens: ["peanut"],
  city: "Bengaluru",
  budget: 500,
  address: "Indiranagar, Bengaluru",
  name: "Guest",
};

/** Escape HTML, then allow the agent's **bold** markers only. */
function renderBold(text: string) {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}
function lsGet<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function lsSet(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
const errText = (data: any, fallback: string) => data?.error?.message || fallback;

export default function Home() {
  const [token, setToken] = useState("");
  const [user, setUser] = useState<Session | null>(null);
  const [profile, setProfile] = useState<any>(DEFAULT_PROFILE);
  const [lang, setLang] = useState<Lang>("en");
  const [view, setView] = useState<View>("chat");
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "genie", text: T.en.welcome }]);
  const [input, setInput] = useState("");
  const [cart, setCart] = useState<any>(null);
  const [confirmation, setConfirmation] = useState<any>(null);
  const [order, setOrder] = useState<any>(null);
  const [suggestions, setSuggestions] = useState<string[]>([
    "Spicy veg under ₹300 in 30 minutes",
    "Chicken biryani for two",
    "Light Jain lunch",
    "Dessert under ₹150",
    "Kuch teekha khilao, ₹250 ke andar",
  ]);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<any>(null);
  const [alternative, setAlternative] = useState<any>(null);
  const [audit, setAudit] = useState<string[]>([]);
  const [usual, setUsual] = useState("");
  const [voiceReply, setVoiceReply] = useState(false);
  const [listening, setListening] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [favourites, setFavourites] = useState<Favourites>({ restaurants: [], dishes: [] });
  const [orderHistory, setOrderHistory] = useState<any[]>([]);
  // Browse state
  const [filters, setFilters] = useState({
    query: "",
    cuisine: "",
    city: "",
    maxPrice: "",
    minRating: "",
    vegOnly: false,
  });
  const [browse, setBrowse] = useState<{ loading: boolean; error: string; list: any[] }>({
    loading: false,
    error: "",
    list: [],
  });
  const [modal, setModal] = useState<{ restaurant: any; dishes: any[]; loading: boolean; error: string } | null>(null);
  const [addingId, setAddingId] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [sort, setSort] = useState<"best" | "cheapest" | "fastest" | "rated">("best");
  const [coupon, setCoupon] = useState("");
  const [schedule, setSchedule] = useState("");
  const [groupPeople, setGroupPeople] = useState(2);
  const [reco, setReco] = useState<any>(null);
  const [installEvt, setInstallEvt] = useState<any>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const prevStatus = useRef("");

  const t = { ...T[lang], ...UI[lang] };
  const bottom = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const modalCloseRef = useRef<HTMLButtonElement>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const toastId = useRef(0);

  const toast = useCallback((kind: Toast["kind"], text: string, action?: Toast["action"]) => {
    const id = ++toastId.current;
    setToasts((xs) => [...xs.slice(-3), { id, kind, text, action }]);
    setTimeout(() => setToasts((xs) => xs.filter((x) => x.id !== id)), action ? 12000 : 6000);
  }, []);
  const dismissToast = (id: number) => setToasts((xs) => xs.filter((x) => x.id !== id));

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, cart, order, view]);

  const ensureToken = useCallback(
    async (p: any) => {
      try {
        const res = await fetch("/api/eval/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(p),
        });
        const data = await res.json();
        if (!res.ok || !data.token) throw new Error(errText(data, "Could not start a session"));
        setToken(data.token);
        lsSet("twiggy-token", data.token);
        lsSet("twiggy-profile", p);
        return data.token as string;
      } catch (e: any) {
        toast("error", e.message || "Could not start a session");
        return "";
      }
    },
    [toast],
  );

  // Restore persisted profile/token/favourites/orders/language on first load.
  // Reusing the token keeps the same user_id, so order tracking keeps working.
  useEffect(() => {
    const savedLang = localStorage.getItem("twiggy-lang") as Lang | null;
    if (savedLang && LANGS.some((l) => l.code === savedLang)) {
      setLang(savedLang);
      setMsgs([{ role: "genie", text: T[savedLang].welcome }]);
    }
    setUsual(localStorage.getItem("twiggy-usual") || "");
    setFavourites(lsGet("twiggy-favourites", { restaurants: [], dishes: [] }));
    setOrderHistory(lsGet("twiggy-orders", []));
    const sess = loadSession();
    const savedProfile = sess.profile || lsGet<any>("twiggy-profile", null);
    const savedToken = sess.token || lsGet<string>("twiggy-token", "");
    const p = savedProfile ? { ...DEFAULT_PROFILE, ...savedProfile } : DEFAULT_PROFILE;
    setProfile(p);
    setUser(sess.session);
    setFilters((f) => ({ ...f, city: p.city }));
    if (savedToken && savedProfile) setToken(savedToken);
    else ensureToken(p);
    const g = new URLSearchParams(location.search).get("group");
    if (g) {
      try {
        const items = JSON.parse(atob(g));
        setMsgs((m) => [
          ...m,
          {
            role: "genie",
            text: `👥 Group order link opened: ${items.map((i: any) => i.name + " × " + i.quantity).join(", ")}. Tell me what to add for you!`,
          },
        ]);
      } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcuts: "/" focuses chat, Esc closes the modal.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setModal((m) => {
          if (m) lastFocusRef.current?.focus();
          return null;
        });
        return;
      }
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement as HTMLElement | null;
      if (
        el &&
        (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)
      )
        return;
      e.preventDefault();
      setView("chat");
      setTimeout(() => inputRef.current?.focus(), 0);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const th = (localStorage.getItem("twiggy-theme") as "dark" | "light") || "dark";
    setTheme(th); document.documentElement.dataset.theme = th;
    const onInstall = (e: any) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener("beforeinstallprompt", onInstall);
    return () => window.removeEventListener("beforeinstallprompt", onInstall);
  }, []);
  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next); document.documentElement.dataset.theme = next;
    localStorage.setItem("twiggy-theme", next);
  }
  useEffect(() => {
    if (!token) return;
    fetch("/api/recommendations", { headers: auth() }).then((r) => r.json()).then(setReco).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, profile.city, profile.diet]);
  // Live order status polling -> toast on change (G3 notifications).
  useEffect(() => {
    if (!order?.order_id || ["DELIVERED", "CANCELLED"].includes(order.status)) return;
    const id = setInterval(async () => {
      try {
        const o = await trackOrder(order.order_id);
        if (o.status !== prevStatus.current) {
          if (prevStatus.current) toast("info", `🛵 ${o.restaurant_name}: ${String(o.status).replaceAll("_", " ")}`);
          prevStatus.current = o.status;
        }
      } catch {}
    }, 20000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.order_id, order?.status]);

  useEffect(() => {
    if (modal) modalCloseRef.current?.focus();
  }, [modal?.restaurant?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const auth = (tok = token) => ({ "Content-Type": "application/json", Authorization: `Bearer ${tok}` });

  async function applyProfile() {
    const tok = await ensureToken(profile);
    if (!tok) return;
    localStorage.setItem("twiggy-lang", lang);
    setCart(null);
    setConfirmation(null);
    setModal(null);
    toast("success", t.profileSaved);
    setMsgs((m) => [
      ...m,
      {
        role: "genie",
        text: `Profile updated: ${profile.diet}, allergens [${profile.allergens.join(", ") || "none"}], ${profile.city}, budget ₹${profile.budget}. Guardrails now enforce exactly this.`,
      },
    ]);
    setFilters((f) => ({ ...f, city: profile.city }));
  }

  function changeLang(l: Lang) {
    setLang(l);
    localStorage.setItem("twiggy-lang", l);
    setMsgs((m) => [...m, { role: "genie", text: T[l].welcome }]);
  }

  function detectLang(text: string): Lang | null {
    if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
    if (/[\u0C00-\u0C7F]/.test(text)) return "te";
    if (/[\u0C80-\u0CFF]/.test(text)) return "kn";
    if (/[\u0900-\u097F]/.test(text)) return "hi";
    return null;
  }
  async function send(text: string) {
    if (!text.trim() || busy) return;
    const detected = detectLang(text);
    const useLang = detected || lang;
    if (detected && detected !== lang) { setLang(detected); localStorage.setItem("twiggy-lang", detected); }
    if (/confirm order/i.test(text) && confirmation) return confirmOrder();
    setView("chat");
    setMsgs((m) => [...m, { role: "user", text }]);
    setInput("");
    setBusy(true);
    setSuggestions([]);
    const tok = token || (await ensureToken(profile));
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: auth(tok),
        body: JSON.stringify({ message: text, lang: useLang, cart_id: cart?.cart_id }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(errText(data, `Chat failed (${res.status})`));
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() || "";
        for (const part of parts) {
          if (!part.startsWith("data: ")) continue;
          const e = JSON.parse(part.slice(6));
          if (e.type === "tool")
            setMsgs((m) => {
              const i = m.findIndex((x) => x.role === "tool" && x.tool.id === e.id);
              if (i >= 0) { const next = [...m]; next[i] = { role: "tool", tool: e }; return next; }
              return [...m, { role: "tool", tool: e }];
            });
          if (e.type === "text") {
            setMsgs((m) => [...m, { role: "genie", text: e.text }]);
            if (voiceReply && window.speechSynthesis) {
              const u = new SpeechSynthesisUtterance(e.text.replace(/[*#]/g, ""));
              u.lang = LANGS.find((l) => l.code === useLang)!.speech;
              speechSynthesis.speak(u);
            }
          }
          if (e.type === "cart") {
            setAlternative(null);
            setCart(e.cart);
            if (e.confirmation_id) setConfirmation(e);
          }
          if (e.type === "suggestions") setSuggestions(e.items);
          if (e.type === "why") {
            setWhy(e);
            localStorage.setItem("twiggy-usual", e.dish.name);
            setUsual(e.dish.name);
          }
          if (e.type === "audit") setAudit(e.entries);
          if (e.type === "alternative") { setAlternative(e); setWhy(null); }
        }
      }
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "genie", text: "⚠️ " + e.message }]);
      toast("error", e.message);
    }
    setBusy(false);
  }

  function saveOrderToHistory(o: any) {
    setOrderHistory((prev) => {
      const next = [o, ...prev.filter((x) => x.order_id !== o.order_id)].slice(0, 50);
      lsSet("twiggy-orders", next);
      return next;
    });
  }

  async function confirmOrder() {
    if (!confirmation) return;
    setMsgs((m) => [...m, { role: "user", text: "✅ Confirm order" }]);
    setBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: auth(),
        body: JSON.stringify({
          action: "place",
          confirmation_id: confirmation.confirmation_id,
          confirm_high_value: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.order) throw new Error(errText(data, "Could not place order"));
      setOrder(data.order);
      saveOrderToHistory(data.order);
      setCart(null);
      setConfirmation(null);
      toast(
        "success",
        `🎉 ${data.order.restaurant_name} · ₹${data.order.total_inr} · ETA ~${data.order.eta_minutes} min`,
      );
      setMsgs((m) => [
        ...m,
        {
          role: "genie",
          text: `🎉 Order placed at ${data.order.restaurant_name}! Total ₹${data.order.total_inr}, ETA ~${data.order.eta_minutes} min. Tracking below — it advances every minute in this simulator.`,
        },
      ]);
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "genie", text: "⚠️ " + e.message }]);
      toast("error", e.message);
    }
    setBusy(false);
  }

  async function trackOrder(orderId: string) {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ action: "track", order_id: orderId }),
    });
    const data = await res.json();
    if (!res.ok || !data.order) throw new Error(errText(data, "Could not track order"));
    saveOrderToHistory(data.order);
    if (order?.order_id === orderId) setOrder(data.order);
    return data.order;
  }
  async function trackCurrent() {
    if (!order) return;
    try {
      setOrder(await trackOrder(order.order_id));
    } catch (e: any) {
      toast("error", e.message);
    }
  }

  function voice() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      toast("error", t.voiceUnsupported);
      return;
    }
    const rec = new SR();
    rec.lang = LANGS.find((l) => l.code === lang)!.speech;
    setListening(true);
    rec.onresult = (e: any) => send(e.results[0][0].transcript);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.start();
  }
  const toggleAllergen = (a: string) =>
    setProfile((p: any) => ({
      ...p,
      allergens: p.allergens.includes(a) ? p.allergens.filter((x: string) => x !== a) : [...p.allergens, a],
    }));

  /* ---------- Browse / menu / add-to-cart (guardrails enforced server-side) ---------- */
  const loadBrowse = useCallback(async () => {
    if (!token) return;
    setBrowse((b) => ({ ...b, loading: true, error: "" }));
    const q = new URLSearchParams({ limit: "25" });
    if (filters.query) q.set("query", filters.query);
    if (filters.cuisine) q.set("cuisine", filters.cuisine);
    if (filters.city) q.set("city", filters.city);
    if (filters.maxPrice) q.set("max_price", filters.maxPrice);
    if (filters.minRating) q.set("min_rating", filters.minRating);
    if (filters.vegOnly) q.set("veg_only", "true");
    try {
      const res = await fetch(`/api/restaurants?${q}`, { headers: auth() });
      const data = await res.json();
      if (!res.ok) throw new Error(errText(data, t.loadError));
      setBrowse({ loading: false, error: "", list: data.restaurants || [] });
    } catch (e: any) {
      setBrowse({ loading: false, error: e.message || t.loadError, list: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, filters]);

  useEffect(() => {
    if (view !== "browse" || !token) return;
    const id = setTimeout(loadBrowse, 300); // debounce filter typing
    return () => clearTimeout(id);
  }, [view, token, loadBrowse]);

  async function openRestaurant(r: any) {
    lastFocusRef.current = document.activeElement as HTMLElement;
    setModal({ restaurant: r, dishes: [], loading: true, error: "" });
    try {
      const res = await fetch(`/api/restaurants/${encodeURIComponent(r.id)}/menu`, { headers: auth() });
      const data = await res.json();
      if (!res.ok) throw new Error(errText(data, t.loadError));
      setModal({ restaurant: data.restaurant || r, dishes: data.dishes || [], loading: false, error: "" });
    } catch (e: any) {
      setModal({ restaurant: r, dishes: [], loading: false, error: e.message || t.loadError });
    }
  }
  function closeModal() {
    setModal(null);
    lastFocusRef.current?.focus();
  }

  async function addDish(dish: any, replace = false) {
    setAddingId(dish.id);
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: auth(),
        body: JSON.stringify({
          dish_id: dish.id,
          quantity: 1,
          cart_id: replace ? undefined : cart?.cart_id,
          replace_cart: replace || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.error?.code === "CART_CONFLICT") {
          toast("error", errText(data, "Cart conflict"), {
            label: t.replaceCart,
            run: () => addDish(dish, true),
          });
        } else {
          // GUARDRAIL / CLOSED: show the exact blocked reason.
          toast("error", `🛡️ ${errText(data, "Blocked by guardrail")}`);
        }
        return;
      }
      setCart(data.cart);
      // Preview immediately so the cart panel has a confirmation_id to confirm.
      const pv = await fetch("/api/orders", {
        method: "POST",
        headers: auth(),
        body: JSON.stringify({ action: "preview", cart_id: data.cart.cart_id }),
      });
      const pvData = await pv.json();
      if (pv.ok && pvData.confirmation_id) {
        setConfirmation(pvData);
        setCart(pvData.cart || data.cart);
      }
      toast("success", `${dish.name} ${t.added} · ₹${(pvData.cart || data.cart).total_inr}`);
    } catch (e: any) {
      toast("error", e.message || t.loadError);
    } finally {
      setAddingId("");
    }
  }

  async function refreshPreview(extra: any = {}) {
    if (!cart?.cart_id) return;
    const pv = await fetch("/api/orders", { method: "POST", headers: auth(),
      body: JSON.stringify({ action: "preview", cart_id: cart.cart_id, coupon_code: coupon || undefined, scheduled_for: schedule || undefined, ...extra }) });
    const d = await pv.json();
    if (!pv.ok) { toast("error", errText(d, "Preview failed")); return; }
    setConfirmation(d); setCart(d.cart);
    if (d.cart.coupon?.applied) toast("success", `🎟️ ${d.cart.coupon.code}: ${d.cart.coupon.label} · −₹${d.cart.discount_inr}`);
  }
  async function changeQty(item: any, qty: number) {
    const res = await fetch("/api/cart", { method: "PATCH", headers: auth(),
      body: JSON.stringify({ cart_id: cart.cart_id, dish_id: item.dish_id, quantity: qty }) });
    const d = await res.json();
    if (!res.ok) { toast("error", `🛡️ ${errText(d, "Blocked")}`); return; }
    setCart(d.cart);
    if (d.cart.items.length) {
      const pv = await fetch("/api/orders", { method: "POST", headers: auth(),
        body: JSON.stringify({ action: "preview", cart_id: d.cart.cart_id, coupon_code: coupon || undefined, scheduled_for: schedule || undefined }) });
      const pd = await pv.json(); if (pv.ok) { setConfirmation(pd); setCart(pd.cart); }
    } else setConfirmation(null);
  }
  async function reorder(o: any) {
    for (const i of o.items || []) await addDish({ id: i.dish_id, name: i.name });
    setView("chat"); toast("success", "🔁 Reorder added — confirm to place it again");
  }
  async function clearCart() {
    try {
      const res = await fetch("/api/cart", { method: "DELETE", headers: auth() });
      if (!res.ok) throw new Error(errText(await res.json(), "Could not clear cart"));
      setCart(null);
      setConfirmation(null);
      toast("info", t.empty);
    } catch (e: any) {
      toast("error", e.message);
    }
  }

  /* ---------- Favourites (localStorage) ---------- */
  function toggleFav(kind: "restaurants" | "dishes", item: any) {
    setFavourites((prev) => {
      const exists = prev[kind].some((x) => x.id === item.id);
      const next = {
        ...prev,
        [kind]: exists ? prev[kind].filter((x) => x.id !== item.id) : [item, ...prev[kind]],
      };
      lsSet("twiggy-favourites", next);
      return next;
    });
  }
  const isFav = (kind: "restaurants" | "dishes", id: string) => favourites[kind].some((x) => x.id === id);

  const tabs: { id: View; label: string }[] = [
    { id: "chat", label: `🧞 ${t.chat}` },
    { id: "browse", label: `🍽️ ${t.browse}` },
    {
      id: "favourites",
      label: `♥ ${t.favourites}${favourites.restaurants.length + favourites.dishes.length ? ` (${favourites.restaurants.length + favourites.dishes.length})` : ""}`,
    },
    { id: "orders", label: `📦 ${t.orders}${orderHistory.length ? ` (${orderHistory.length})` : ""}` },
    { id: "profile", label: `👤 ${t.profileTab}` },
  ];

  return (
    <>
      <header className="wrap site-header">
        <div>
          <h1 className="brand">
            🧞 Twiggy <span className="accent">Genie</span>
          </h1>
          <p className="tagline">{t.tagline}</p>
        </div>
        <div className="header-actions">
          <label className="sr-only" htmlFor="lang-select">
            {t.language}
          </label>
          <select
            id="lang-select"
            className="inp"
            value={lang}
            onChange={(e) => changeLang(e.target.value as Lang)}
            aria-label={t.language}
          >
            {LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <a className="btn btn-small" href="/metrics">📊 Metrics</a>
          <button type="button" className="btn btn-small" onClick={toggleTheme} aria-label="Toggle theme">{theme === "dark" ? "☀️ Light" : "🌙 Dark"}</button>
          {installEvt && <button type="button" className="btn btn-small" onClick={async () => { installEvt.prompt(); setInstallEvt(null); }}>📲 Install app</button>}
          <button type="button" className="btn btn-amber" onClick={() => setView("profile")}>
            👤 {profile.diet} · {profile.city} · ₹{profile.budget}
          </button>
          {user ? (
            <>
              <span className="btn btn-small user-chip" title={user.email}>
                <span className="avatar" aria-hidden="true">{(user.name || "U").trim().charAt(0).toUpperCase()}</span>
                {user.name}
              </span>
              <button type="button" className="btn btn-small" onClick={() => { clearSession(); location.assign("/login"); }}>
                {AUTH[lang].logout}
              </button>
            </>
          ) : (
            <a className="btn btn-small btn-green" href="/login">🔐 {AUTH[lang].login}</a>
          )}
        </div>
      </header>

      <div className="wrap hero">
        <div>
          <h2 className="hero-title">Craving something? <span className="accent">Just ask the Genie.</span></h2>
          <p className="muted">Voice or text in English · हिन्दी · தமிழ் · తెలుగు · ಕನ್ನಡ — diet &amp; allergen guardrails enforced in code, confirmation before every order.</p>
          <div className="suggestions">
            {["Spicy veg under ₹300", "Dessert under ₹150", "Chicken biryani for two", "Light Jain lunch"].map((x) => (
              <button key={x} type="button" className="chip chip-cta" onClick={() => send(x)}>{x}</button>
            ))}
          </div>
        </div>
        <FoodArt cuisine="Biryani" label="Twiggy Genie" big />
      </div>
      {reco?.dishes?.length > 0 && (
        <div className="wrap">
          <h3 className="reco-title">✨ For you · {reco.slot} in {reco.city} <span className="muted small">({reco.diet}-safe, within ₹{profile.budget})</span></h3>
          <div className="reco-row" role="list" aria-label="Recommendations">
            {reco.dishes.map((d: any) => (
              <article key={d.id + d.restaurant_name} className="card reco-card" role="listitem">
                <FoodArt cuisine={d.cuisine} label={d.name} />
                <b>{d.name}</b>
                <span className="muted small">{d.restaurant_name} · ★{d.rating} · ⏱{d.eta_minutes}m</span>
                <span className="row-between"><b>₹{d.price_inr}</b>
                  <button type="button" className="btn btn-small btn-amber" disabled={addingId === d.id} onClick={() => addDish(d)}>+ Add</button></span>
              </article>
            ))}
          </div>
        </div>
      )}
      <div className="wrap">
        <nav aria-label="Primary">
          <div className="tabs" role="tablist" aria-label="Views">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={view === tab.id}
                aria-controls={`panel-${tab.id}`}
                className="tab"
                onClick={() => setView(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </nav>
      </div>

      <div className="wrap layout">
        <main id="main" tabIndex={-1}>
          {view === "chat" && (
            <section className="card" role="tabpanel" id="panel-chat" aria-labelledby="tab-chat">
              <h2 className="sr-only">{t.chat}</h2>
              <div className="chat-log" role="log" aria-live="polite" aria-label={t.chat}>
                {msgs.map((m, i) =>
                  m.role === "tool" ? (
                    <div key={m.tool.id || i} className={`tool-trace${m.tool.status === "error" ? " error" : ""}`}>
                      <span className="trace-icon" aria-hidden="true">{m.tool.icon || "🔧"}</span>
                      <span className="trace-summary">{m.tool.summary || m.tool.name.replaceAll("_", " ")}</span>
                      {m.tool.guardrail && <span className="badge badge-safe" title="Genie Guard checked diet & allergens">🛡️ Guard</span>}
                      <span className={`trace-status ${m.tool.status}`}>
                        {m.tool.status === "running" ? "…" : m.tool.status === "error" ? "⚠️" : "✓"}
                        {m.tool.duration_ms != null && m.tool.status !== "running" ? ` ${m.tool.duration_ms}ms` : ""}
                      </span>
                      <details className="trace-details">
                        <summary>details</summary>
                        <code>{m.tool.name}({JSON.stringify(m.tool.args)})</code>
                      </details>
                    </div>
                  ) : (
                    <div key={i} className={`msg-row ${m.role}`}>
                      <div className={`msg ${m.role}`} dangerouslySetInnerHTML={{ __html: renderBold(m.text || "") }} />
                    </div>
                  ),
                )}
                {busy && (
                  <div aria-live="polite">
                    <p className="muted">{t.thinking}</p>
                    <div className="skeleton" style={{ width: "55%", height: 42 }} aria-hidden="true" />
                  </div>
                )}
                <div ref={bottom} />
              </div>
              <div className="suggestions">
                {suggestions.map((s) => (
                  <button key={s} type="button" className="chip" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
              <form
                className="chat-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(input);
                }}
              >
                <label className="sr-only" htmlFor="chat-input">
                  {t.placeholder}
                </label>
                <input
                  id="chat-input"
                  ref={inputRef}
                  className="inp"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t.placeholder}
                  autoComplete="off"
                />
                <button
                  type="button"
                  className="btn"
                  onClick={voice}
                  aria-label={t.voice}
                  aria-pressed={listening}
                  title={t.voice}
                >
                  {listening ? "🔴" : "🎤"}
                </button>
                <button type="submit" className="btn btn-amber" disabled={busy}>
                  {t.send}
                </button>
              </form>
              <p className="small muted" style={{ marginBottom: 0 }}>
                <label>
                  <input type="checkbox" checked={voiceReply} onChange={(e) => setVoiceReply(e.target.checked)} /> 🔊{" "}
                  {t.speakReplies}
                </label>{" "}
                · {t.shortcutsHint}
              </p>
            </section>
          )}

          {view === "browse" && (
            <section role="tabpanel" id="panel-browse" aria-labelledby="tab-browse">
              <h2 className="sr-only">{t.browse}</h2>
              <form
                className="card filters"
                aria-label={t.browse}
                onSubmit={(e) => {
                  e.preventDefault();
                  loadBrowse();
                }}
              >
                <label className="field search-field">
                  {t.search}
                  <input
                    className="inp"
                    type="search"
                    value={filters.query}
                    onChange={(e) => setFilters({ ...filters, query: e.target.value })}
                    placeholder="biryani, dosa, pizza…"
                  />
                </label>
                <label className="field">
                  {t.cuisine}
                  <select
                    className="inp"
                    value={filters.cuisine}
                    onChange={(e) => setFilters({ ...filters, cuisine: e.target.value })}
                  >
                    <option value="">{t.allCuisines}</option>
                    {CUISINES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t.city}
                  <select
                    className="inp"
                    value={filters.city}
                    onChange={(e) => setFilters({ ...filters, city: e.target.value })}
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t.maxPrice}
                  <select
                    className="inp"
                    value={filters.maxPrice}
                    onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
                  >
                    <option value="">{t.anyPrice}</option>
                    {[150, 250, 350, 500, 800].map((p) => (
                      <option key={p} value={p}>
                        ≤ ₹{p}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t.minRating}
                  <select
                    className="inp"
                    value={filters.minRating}
                    onChange={(e) => setFilters({ ...filters, minRating: e.target.value })}
                  >
                    <option value="">{t.anyRating}</option>
                    {[4, 4.3, 4.5].map((r) => (
                      <option key={r} value={r}>
                        ★ {r}+
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>
                    <input
                      type="checkbox"
                      checked={filters.vegOnly}
                      onChange={(e) => setFilters({ ...filters, vegOnly: e.target.checked })}
                    />{" "}
                    🟢 {t.vegOnly}
                  </span>
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() =>
                      setFilters({
                        query: "",
                        cuisine: "",
                        city: profile.city,
                        maxPrice: "",
                        minRating: "",
                        vegOnly: false,
                      })
                    }
                  >
                    {t.clearFilters}
                  </button>
                </label>
              </form>

              {browse.loading ? (
                <div className="grid" aria-busy="true" aria-label={t.loading}>
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="card skeleton-card" aria-hidden="true">
                      <div className="skeleton" style={{ width: "70%", height: 22 }} />
                      <div className="skeleton" style={{ width: "45%" }} />
                      <div className="skeleton" style={{ width: "90%" }} />
                      <div className="skeleton" style={{ width: "40%", height: 38 }} />
                    </div>
                  ))}
                </div>
              ) : browse.error ? (
                <div className="card state-box error-box" role="alert">
                  <span className="big" aria-hidden="true">
                    ⚠️
                  </span>
                  <p>{browse.error}</p>
                  <button type="button" className="btn" onClick={loadBrowse}>
                    {t.retry}
                  </button>
                </div>
              ) : browse.list.length === 0 ? (
                <div className="card state-box">
                  <span className="big" aria-hidden="true">
                    🍽️
                  </span>
                  <p>{t.noResults}</p>
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      setFilters({
                        query: "",
                        cuisine: "",
                        city: profile.city,
                        maxPrice: "",
                        minRating: "",
                        vegOnly: false,
                      })
                    }
                  >
                    {t.clearFilters}
                  </button>
                </div>
              ) : (
                <>
                  <div className="suggestions" role="group" aria-label="Sort">
                    {([["best","✨ Best match"],["cheapest","💸 Cheapest"],["fastest","⚡ Fastest"],["rated","★ Best rated"]] as const).map(([k,label]) => (
                      <button key={k} type="button" className="chip" aria-pressed={sort===k} onClick={() => setSort(k)}>{label}</button>
                    ))}
                  </div>
                  {browse.list.length > 1 && (
                    <div className="card compare-strip" aria-label="Compare top options">
                      <b>⚖️ Compare</b>
                      {[...browse.list].sort((a,b)=>(a.cheapest_safe_dish_inr??9999)-(b.cheapest_safe_dish_inr??9999)).slice(0,3).map((r) => (
                        <span key={r.id} className="compare-item">{r.name}: from ₹{r.cheapest_safe_dish_inr} · ⏱{r.eta_minutes}m · ★{r.rating}</span>
                      ))}
                    </div>
                  )}
                  <p className="muted" aria-live="polite">
                    {browse.list.length} {t.results} · {filters.city} · {profile.diet}
                    {profile.allergens.length ? ` · 🚫 ${profile.allergens.join(", ")}` : ""}
                  </p>
                  <div className="grid">
                    {[...browse.list].sort((a,b)=> sort==="cheapest" ? (a.cheapest_safe_dish_inr??9999)-(b.cheapest_safe_dish_inr??9999) : sort==="fastest" ? a.eta_minutes-b.eta_minutes : sort==="rated" ? b.rating-a.rating : b.rating-a.rating || a.eta_minutes-b.eta_minutes).map((r) => (
                      <article key={r.id} className="card rest-card">
                        <FoodArt cuisine={r.cuisine} label={r.name} />
                        <div className="row-between">
                          <h3>{r.name}</h3>
                          <button
                            type="button"
                            className="heart"
                            aria-pressed={isFav("restaurants", r.id)}
                            aria-label={`${isFav("restaurants", r.id) ? t.favRemove : t.favAdd}: ${r.name}`}
                            onClick={() => toggleFav("restaurants", r)}
                          >
                            {isFav("restaurants", r.id) ? "♥" : "♡"}
                          </button>
                        </div>
                        <p className="muted small" style={{ margin: 0 }}>
                          {r.cuisine} · {r.city} · {"₹".repeat(r.price_band || 1)}
                        </p>
                        <p className="small" style={{ margin: 0 }}>
                          ★ {r.rating} · ⏱ {r.eta_minutes} {t.etaMin} · 🛡️ {r.dishes_safe_for_you}/{r.dishes_total}{" "}
                          {t.safeDishes}
                          {r.cheapest_safe_dish_inr != null && (
                            <>
                              {" "}
                              · {t.fromPrice} ₹{r.cheapest_safe_dish_inr}
                            </>
                          )}
                        </p>
                        {r.top_dishes?.length > 0 && (
                          <p className="muted small" style={{ margin: 0 }}>
                            {r.top_dishes.map((d: any) => `${d.name} ₹${d.price_inr}`).join(" · ")}
                          </p>
                        )}
                        <div className="spacer" />
                        <button type="button" className="btn btn-amber" onClick={() => openRestaurant(r)}>
                          {t.viewMenu}
                        </button>
                      </article>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {view === "favourites" && (
            <section role="tabpanel" id="panel-favourites" aria-labelledby="tab-favourites">
              <h2 className="sr-only">{t.favourites}</h2>
              {favourites.restaurants.length === 0 && favourites.dishes.length === 0 ? (
                <div className="card state-box">
                  <span className="big" aria-hidden="true">
                    ♡
                  </span>
                  <p>{t.noFavourites}</p>
                  <button type="button" className="btn btn-amber" onClick={() => setView("browse")}>
                    🍽️ {t.browse}
                  </button>
                </div>
              ) : (
                <>
                  {favourites.restaurants.length > 0 && (
                    <>
                      <h3>{t.favRestaurants}</h3>
                      <div className="grid">
                        {favourites.restaurants.map((r) => (
                          <article key={r.id} className="card rest-card">
                            <div className="row-between">
                              <h3>{r.name}</h3>
                              <button
                                type="button"
                                className="heart"
                                aria-pressed={true}
                                aria-label={`${t.favRemove}: ${r.name}`}
                                onClick={() => toggleFav("restaurants", r)}
                              >
                                ♥
                              </button>
                            </div>
                            <p className="muted small" style={{ margin: 0 }}>
                              {r.cuisine} · {r.city} · ★ {r.rating}
                            </p>
                            <div className="spacer" />
                            <button type="button" className="btn btn-amber" onClick={() => openRestaurant(r)}>
                              {t.viewMenu}
                            </button>
                          </article>
                        ))}
                      </div>
                    </>
                  )}
                  {favourites.dishes.length > 0 && (
                    <div className="card" style={{ marginTop: 18 }}>
                      <h3>{t.favDishes}</h3>
                      {favourites.dishes.map((d) => (
                        <DishRow
                          key={d.id}
                          dish={d}
                          t={t}
                          adding={addingId === d.id}
                          fav={true}
                          onAdd={() => addDish(d)}
                          onFav={() => toggleFav("dishes", d)}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {view === "orders" && (
            <section role="tabpanel" id="panel-orders" aria-labelledby="tab-orders">
              <h2>{t.orderHistory}</h2>
              {orderHistory.length === 0 ? (
                <div className="card state-box">
                  <span className="big" aria-hidden="true">
                    📦
                  </span>
                  <p>{t.noOrders}</p>
                  <button type="button" className="btn btn-amber" onClick={() => setView("chat")}>
                    🧞 {t.chat}
                  </button>
                </div>
              ) : (
                orderHistory.map((o) => (
                  <article key={o.order_id} className="card">
                    <div className="row-between">
                      <h3 style={{ margin: 0 }}>{o.restaurant_name}</h3>
                      <span className="badge badge-safe">{String(o.status || "").replaceAll("_", " ")}</span>
                    </div>
                    <p className="muted small">
                      {t.placedOn}: {o.placed_at ? new Date(o.placed_at).toLocaleString() : "—"} · ₹{o.total_inr} ·{" "}
                      {o.items?.length || 0} {t.items}
                      {o.delivery_address ? ` · 📍 ${o.delivery_address}` : ""}
                    </p>
                    <ul className="small" style={{ margin: "6px 0", paddingLeft: 18 }}>
                      {(o.items || []).map((i: any) => (
                        <li key={i.dish_id}>
                          {i.name} × {i.quantity} — ₹{i.line_total_inr}
                        </li>
                      ))}
                    </ul>
                    {o.timeline && (
                      <p className="small muted" aria-label={t.tracking}>
                        {o.timeline
                          .map((s: any) => `${s.done ? "●" : "○"} ${s.step.replaceAll("_", " ")}`)
                          .join("  →  ")}
                      </p>
                    )}
                    <TrackingMap order={o} />
                    <button type="button" className="btn btn-small btn-amber" onClick={() => reorder(o)}>🔁 Reorder</button>{" "}
                    <button
                      type="button"
                      className="btn btn-small"
                      onClick={async () => {
                        try {
                          const updated = await trackOrder(o.order_id);
                          toast("info", `${updated.restaurant_name}: ${String(updated.status).replaceAll("_", " ")}`);
                        } catch (e: any) {
                          toast("error", e.message);
                        }
                      }}
                    >
                      {t.refresh}
                    </button>
                  </article>
                ))
              )}
            </section>
          )}

          {view === "profile" && (
            <section className="card" role="tabpanel" id="panel-profile" aria-labelledby="tab-profile">
              <h2>{t.profile}</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyProfile();
                }}
              >
                <div className="form-grid">
                  <label className="field">
                    {t.name}
                    <input
                      className="inp"
                      value={profile.name || ""}
                      onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                      autoComplete="name"
                    />
                  </label>
                  <label className="field">
                    {t.diet}
                    <select
                      className="inp"
                      value={profile.diet}
                      onChange={(e) => setProfile({ ...profile, diet: e.target.value })}
                    >
                      <option value="veg">Vegetarian</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-veg</option>
                    </select>
                  </label>
                  <label className="field">
                    {t.city}
                    <select
                      className="inp"
                      value={profile.city}
                      onChange={(e) => setProfile({ ...profile, city: e.target.value })}
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    {t.budget}
                    <input
                      className="inp"
                      type="number"
                      min={1}
                      value={profile.budget}
                      onChange={(e) => setProfile({ ...profile, budget: Number(e.target.value) })}
                    />
                  </label>
                  <label className="field">
                    {t.language}
                    <select className="inp" value={lang} onChange={(e) => changeLang(e.target.value as Lang)}>
                      {LANGS.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    {t.address}
                    <input
                      className="inp"
                      value={profile.address || ""}
                      onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                      autoComplete="street-address"
                    />
                  </label>
                </div>
                <fieldset style={{ border: "none", padding: 0, margin: "16px 0 0" }}>
                  <legend className="muted">{t.allergens}</legend>
                  <div className="allergen-row">
                    {ALLERGENS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        className="chip"
                        aria-pressed={profile.allergens.includes(a)}
                        onClick={() => toggleAllergen(a)}
                      >
                        {profile.allergens.includes(a) ? "🚫 " : ""}
                        {a}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <button type="submit" className="btn btn-green" style={{ marginTop: 18 }}>
                  {t.save}
                </button>
                <p className="small muted">
                  Demo login: demo@twiggy.app / demo1234 · MCP: POST /mcp with Bearer token from /api/eval/token
                </p>
              </form>
            </section>
          )}
        </main>

        <aside aria-label={t.cart} className={`cart-aside${cartOpen ? " open" : ""}`}>
          <section className="card" aria-labelledby="cart-heading">
            <h2 id="cart-heading" style={{ fontSize: 18 }}>
              🛒 {t.cart}
            </h2>
            {!cart?.items?.length ? (
              <div className="state-box" style={{ padding: "18px 8px" }}>
                <span className="big" aria-hidden="true">
                  🛒
                </span>
                <p>{t.empty}</p>
                <button type="button" className="btn btn-small" onClick={() => setView("browse")}>
                  🍽️ {t.browse}
                </button>
              </div>
            ) : (
              <>
                {cart.items.map((i: any) => (
                  <div key={i.dish_id} className="row-between" style={{ marginTop: 8 }}>
                    <span>
                      {i.name}
                      <br />
                      <small className="muted">{i.veg_type} · 🌶{i.spice_level} · ₹{i.unit_price_inr}</small>
                      <span className="qty-controls">
                        <button type="button" aria-label={`Remove one ${i.name}`} onClick={() => changeQty(i, i.quantity - 1)}>−</button>
                        <b aria-label="quantity">{i.quantity}</b>
                        <button type="button" aria-label={`Add one ${i.name}`} onClick={() => changeQty(i, i.quantity + 1)}>+</button>
                      </span>
                    </span>
                    <b>₹{i.line_total_inr}</b>
                  </div>
                ))}
                <hr style={{ borderColor: "#3b3670" }} />
                <Row k="Subtotal" v={cart.subtotal_inr} />
                <Row k={cart.delivery_fee_inr === 0 ? "Delivery (FREE)" : "Delivery"} v={cart.delivery_fee_inr} />
                <Row k="GST (5%)" v={cart.taxes_inr} />
                {cart.discount_inr > 0 && <div className="row-between" style={{ color: "var(--green)" }}><span>🎟️ {cart.coupon?.code} discount</span><span>−₹{cart.discount_inr}</span></div>}
                <form className="coupon-row" onSubmit={(e) => { e.preventDefault(); refreshPreview(); }}>
                  <label className="sr-only" htmlFor="coupon">Coupon code</label>
                  <input id="coupon" className="inp" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="Coupon: GENIE10 / FIRST50 / FREEDEL" />
                  <button type="submit" className="btn btn-small">Apply</button>
                </form>
                <label className="field">🕐 Schedule for later
                  <input type="datetime-local" className="inp" value={schedule} onChange={(e) => { setSchedule(e.target.value); }} onBlur={() => refreshPreview()} />
                </label>
                {cart.scheduled_for && <p className="small muted">Scheduled: {new Date(cart.scheduled_for).toLocaleString()}</p>}
                <label className="field">👥 Split bill between
                  <span className="qty-controls">
                    <button type="button" aria-label="Fewer people" onClick={() => setGroupPeople(Math.max(1, groupPeople - 1))}>−</button>
                    <b>{groupPeople}</b>
                    <button type="button" aria-label="More people" onClick={() => setGroupPeople(Math.min(20, groupPeople + 1))}>+</button>
                    <span className="muted small">₹{Math.ceil(cart.total_inr / groupPeople)} each</span>
                  </span>
                </label>
                <div className="row-between" style={{ fontSize: 18, marginTop: 8 }}>
                  <b>{t.total}</b>
                  <b>₹{cart.total_inr}</b>
                </div>
                <p className="muted">
                  📍 {cart.restaurant_name} · ETA ~{cart.eta_minutes} min
                </p>
                {confirmation && (
                  <button type="button" className="btn btn-green btn-block" onClick={confirmOrder} disabled={busy}>
                    {confirmation.requires_high_value_confirmation
                      ? `⚠️ Confirm ₹${cart.total_inr} order (above ₹2,000)`
                      : `✅ ${t.confirm} · ₹${cart.total_inr}`}
                  </button>
                )}
                <button type="button" className="btn btn-small" style={{ marginTop: 10 }} onClick={clearCart}>
                  🗑 {t.clearCart}
                </button>
              </>
            )}
          </section>

          {order && (
            <section className="card" aria-labelledby="tracking-heading">
              <h2 id="tracking-heading" style={{ fontSize: 18 }}>
                📦 {t.tracking}
              </h2>
              <p className="muted">
                {order.restaurant_name} · ₹{order.total_inr} · <b>{String(order.status).replaceAll("_", " ")}</b>
                {order.scheduled_for ? ` · 🕐 ${new Date(order.scheduled_for).toLocaleString()}` : ""}
              </p>
              <TrackingMap order={order} />
              {order.timeline.map((s: any) => (
                <div
                  key={s.step}
                  style={{ opacity: s.done ? 1 : 0.55, margin: "5px 0" }}
                  aria-current={s.done ? "step" : undefined}
                >
                  {s.done ? "●" : "○"} {s.step.replaceAll("_", " ")}
                </div>
              ))}
              <button type="button" className="btn btn-small" style={{ marginTop: 10 }} onClick={trackCurrent}>
                {t.refresh}
              </button>
            </section>
          )}

          {why && (
            <section className="card small" style={{ lineHeight: 1.7 }} aria-label={t.why}>
              <b>
                💡 {t.why} — {why.dish.name}
              </b>
              {why.breakdown.map((b: any) => (
                <div key={b.label} className="row-between">
                  <span className="muted">{b.label}</span>
                  <b>{b.value}</b>
                </div>
              ))}
              <div style={{ marginTop: 6 }}>
                {"🌶".repeat(why.dish.spice_level)}
                <span style={{ opacity: 0.35 }}>{"🌶".repeat(5 - why.dish.spice_level)}</span> · {why.dish.veg_type} · ₹
                {why.dish.price_inr}
              </div>
            </section>
          )}


          {alternative && (
            <section className="card small" style={{ lineHeight: 1.7, borderColor: "#d97706" }} aria-label="Closest safe alternative">
              <b>🧭 Closest safe alternative</b>
              <div className="row-between">
                <span>{alternative.dish_name} × {alternative.quantity} · {alternative.restaurant_name}</span>
                <b>₹{alternative.total_inr}</b>
              </div>
              <div className="row-between">
                <span className="muted">Your budget</span>
                <b>₹{alternative.budget_inr}</b>
              </div>
              <div className="row-between">
                <span className="muted">Over budget by</span>
                <b>₹{alternative.over_by_inr}</b>
              </div>
              <p className="muted" style={{ margin: "6px 0 0" }}>
                This dish is not in your cart yet — tap the suggestion below only if ₹{alternative.total_inr} works for you.
              </p>
            </section>
          )}

          {audit.length > 0 && (
            <section className="card small" style={{ lineHeight: 1.7, borderColor: "#16a34a" }} aria-label={t.audit}>
              <b>{t.audit}</b>
              {audit.map((a, i) => (
                <div key={i}>{a}</div>
              ))}
            </section>
          )}

          <section className="card small" style={{ lineHeight: 1.6 }}>
            {usual && (
              <p>
                ⭐ {t.usual}:{" "}
                <button type="button" className="chip" onClick={() => send("order " + usual)}>
                  {usual}
                </button>
              </p>
            )}
            <button
              type="button"
              className="btn btn-small"
              onClick={async () => {
                const items = cart?.items || [];
                const link = location.origin + "/?group=" + btoa(JSON.stringify(items));
                try {
                  await navigator.clipboard.writeText(link);
                  toast("success", `${t.copied}: ${link}`);
                } catch {
                  toast("info", link);
                }
              }}
            >
              {t.group}
            </button>
            <p className="muted">🎤 {t.voice}: tap mic, speak in your language. Replies can be spoken back.</p>
          </section>

          <section className="card small" style={{ lineHeight: 1.6 }}>
            <b>🔌 Use from any AI assistant</b>
            <p className="muted">
              MCP endpoint <code>/mcp</code> (Streamable HTTP). Get a token: <code>POST /api/eval/token</code>, then
              connect Claude Desktop / Cursor / MCP Inspector with Bearer auth. Tools: search_restaurants, get_menu,
              add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order.
            </p>
          </section>
        </aside>
      </div>

      <button type="button" className="cart-fab" onClick={() => setCartOpen(!cartOpen)} aria-expanded={cartOpen}>
        🛒 {cart?.items?.length ? `${cart.items.reduce((n: number, i: any) => n + i.quantity, 0)} · ₹${cart.total_inr}` : t.cart}
      </button>
      <nav className="bottom-nav" aria-label="Mobile">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" aria-current={view === tab.id} onClick={() => setView(tab.id)}>{tab.label}</button>
        ))}
      </nav>
      <footer className="wrap site-footer">
        <nav aria-label="Footer">
          <a href="/api/openapi.json">{t.docs}</a>
          <a href="/metrics">📊 {t.metrics}</a>
          <a href="/api/health">{t.health}</a>
          <a href="/manifest.webmanifest">PWA manifest</a>
        </nav>
        <p>
          {t.shortcutsHint} · 🛡️ Genie Guard: allergens &amp; diet enforced in code, never by prompt · ₹0 —
          deterministic agent, no LLM API calls.
        </p>
      </footer>

      {modal && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="menu-title">
            <div className="modal-head">
              <div>
                <h2 id="menu-title">{modal.restaurant.name}</h2>
                <p className="muted small" style={{ margin: "4px 0 0" }}>
                  {modal.restaurant.cuisine} · {modal.restaurant.city} · ★ {modal.restaurant.rating} · {t.openHours}{" "}
                  {modal.restaurant.open_hours} · ⏱ {modal.restaurant.eta_minutes} {t.etaMin}
                </p>
                <p className="small" style={{ margin: "6px 0 0" }}>
                  <span className="badge badge-safe">
                    🛡️ {modal.restaurant.dishes_safe_for_you}/{modal.restaurant.dishes_total} {t.safeDishes}
                  </span>
                  <span className="badge">
                    {profile.diet}
                    {profile.allergens.length ? ` · 🚫 ${profile.allergens.join(", ")}` : ""}
                  </span>
                </p>
              </div>
              <div style={{ display: "flex", alignItems: "center" }}>
                <button
                  type="button"
                  className="heart"
                  aria-pressed={isFav("restaurants", modal.restaurant.id)}
                  aria-label={`${isFav("restaurants", modal.restaurant.id) ? t.favRemove : t.favAdd}: ${modal.restaurant.name}`}
                  onClick={() => toggleFav("restaurants", modal.restaurant)}
                >
                  {isFav("restaurants", modal.restaurant.id) ? "♥" : "♡"}
                </button>
                <button
                  type="button"
                  ref={modalCloseRef}
                  className="btn btn-small"
                  onClick={closeModal}
                  aria-label={t.close}
                >
                  ✕ {t.close}
                </button>
              </div>
            </div>
            <h3 style={{ marginBottom: 0 }}>{t.fullMenu}</h3>
            {modal.loading ? (
              <div aria-busy="true" aria-label={t.loading}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="skeleton" style={{ height: 52, margin: "12px 0" }} aria-hidden="true" />
                ))}
              </div>
            ) : modal.error ? (
              <div className="state-box error-box" role="alert">
                <span className="big" aria-hidden="true">
                  ⚠️
                </span>
                <p>{modal.error}</p>
                <button type="button" className="btn" onClick={() => openRestaurant(modal.restaurant)}>
                  {t.retry}
                </button>
              </div>
            ) : modal.dishes.length === 0 ? (
              <div className="state-box">
                <span className="big" aria-hidden="true">
                  🍽️
                </span>
                <p>{t.noResults}</p>
              </div>
            ) : (
              modal.dishes.map((d) => (
                <DishRow
                  key={d.id}
                  dish={{ ...d, restaurant_name: modal.restaurant.name }}
                  t={t}
                  adding={addingId === d.id}
                  fav={isFav("dishes", d.id)}
                  onAdd={() => addDish(d)}
                  onFav={() => toggleFav("dishes", { ...d, restaurant_name: modal.restaurant.name })}
                />
              ))
            )}
          </div>
        </div>
      )}

      <div className="toasts" aria-live="polite" aria-atomic="false">
        {toasts.map((x) => (
          <div key={x.id} className={`toast ${x.kind}`} role={x.kind === "error" ? "alert" : "status"}>
            <span aria-hidden="true">{x.kind === "success" ? "✅" : x.kind === "error" ? "⚠️" : "ℹ️"}</span>
            <span className="toast-body">{x.text}</span>
            {x.action && (
              <button
                type="button"
                className="btn btn-small btn-amber"
                onClick={() => {
                  x.action!.run();
                  dismissToast(x.id);
                }}
              >
                {x.action.label}
              </button>
            )}
            <button type="button" className="toast-close" aria-label={t.close} onClick={() => dismissToast(x.id)}>
              ✕
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v: number }) {
  return (
    <div className="row-between muted">
      <span>{k}</span>
      <span>₹{v}</span>
    </div>
  );
}

/** One dish with diet/allergen safety badges vs the user's profile. */
function DishRow({
  dish,
  t,
  adding,
  fav,
  onAdd,
  onFav,
}: {
  dish: any;
  t: Record<string, string>;
  adding: boolean;
  fav: boolean;
  onAdd: () => void;
  onFav: () => void;
}) {
  const safe = dish.safe_for_you !== false;
  return (
    <div className="dish-row">
      <div>
        <b>{dish.name}</b> <span className="muted">₹{dish.price_inr}</span>
        {dish.restaurant_name && <span className="muted small"> · {dish.restaurant_name}</span>}
        <div>
          <span className={`badge ${safe ? "badge-safe" : "badge-blocked"}`}>
            {safe ? `🛡️ ${t.safe}` : `🚫 ${t.blocked}`}
          </span>
          <span className={`badge badge-${dish.veg_type}`}>
            {dish.veg_type === "veg" ? `🟢 ${t.veg}` : dish.veg_type === "egg" ? `🟡 ${t.egg}` : `🔴 ${t.nonveg}`}
          </span>
          {dish.jain_friendly && <span className="badge">{t.jainFriendly}</span>}
          {dish.allergens?.length > 0 && (
            <span className="badge badge-blocked">
              {t.contains}: {dish.allergens.join(", ")}
            </span>
          )}
          <span className="badge">🌶{dish.spice_level}/5</span>
          <span className="badge">★ {dish.rating}</span>
          <span className="badge">⏱ {dish.prep_minutes} min</span>
        </div>
        {!safe && dish.guardrail && (
          <p className="small" style={{ color: "var(--red)", margin: "4px 0 0" }}>
            {dish.guardrail}
          </p>
        )}
      </div>
      <div className="dish-actions">
        <button
          type="button"
          className="heart"
          aria-pressed={fav}
          aria-label={`${fav ? t.favRemove : t.favAdd}: ${dish.name}`}
          onClick={onFav}
        >
          {fav ? "♥" : "♡"}
        </button>
        <button
          type="button"
          className={`btn btn-small ${safe ? "btn-amber" : ""}`}
          onClick={onAdd}
          disabled={adding}
          aria-label={`${t.add} ${dish.name}`}
          title={safe ? undefined : dish.guardrail}
        >
          {adding ? "…" : `+ ${t.add}`}
        </button>
      </div>
    </div>
  );
}

/** Generated SVG food art per cuisine — no external/copyrighted images. */
function FoodArt({ cuisine, label, big }: { cuisine?: string; label: string; big?: boolean }) {
  const palettes: Record<string, [string, string, string]> = {
    Biryani: ["#f59e0b", "#b45309", "#78350f"], "South Indian": ["#22c55e", "#15803d", "#14532d"],
    "North Indian": ["#f97316", "#c2410c", "#7c2d12"], Chinese: ["#ef4444", "#991b1b", "#450a0a"],
    Desserts: ["#ec4899", "#be185d", "#500724"], Healthy: ["#14b8a6", "#0f766e", "#042f2e"],
    Seafood: ["#38bdf8", "#0369a1", "#082f49"], "Street Food": ["#eab308", "#a16207", "#422006"],
  };
  const [a, b, c] = palettes[cuisine || ""] || ["#8b5cf6", "#6d28d9", "#2e1065"];
  const id = (cuisine || "genie").replace(/\W/g, "") + (big ? "big" : label.replace(/\W/g, "").slice(0, 8));
  return (
    <svg className={`food-art${big ? " big" : ""}`} viewBox="0 0 320 140" role="img" aria-label={label} preserveAspectRatio="xMidYMid slice">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor={a} /><stop offset="60%" stopColor={b} /><stop offset="100%" stopColor={c} />
      </linearGradient></defs>
      <rect width="320" height="140" fill={`url(#${id})`} />
      <circle cx="160" cy="78" r="46" fill="#fff7ed" opacity="0.95" />
      <circle cx="160" cy="78" r="34" fill={a} />
      <circle cx="146" cy="66" r="7" fill="#fff" opacity="0.8" /><circle cx="172" cy="84" r="6" fill={c} opacity="0.7" />
      <circle cx="158" cy="90" r="5" fill="#16a34a" /><circle cx="176" cy="64" r="4" fill="#dc2626" />
      <path d="M40 120 Q160 96 280 120" stroke="#fff" strokeWidth="3" fill="none" opacity="0.5" />
      <text x="16" y="30" fill="#fff" fontSize="15" fontWeight="700">{cuisine || "Twiggy Genie"}</text>
    </svg>
  );
}

/** SVG live-tracking map: restaurant -> rider -> home, progress by status. */
function TrackingMap({ order }: { order: any }) {
  const steps = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  const idx = Math.max(0, steps.indexOf(order.status));
  const pct = order.status === "CANCELLED" ? 0 : idx / (steps.length - 1);
  const x = 36 + pct * 248, y = 96 - Math.sin(pct * Math.PI) * 44;
  const etaLeft = Math.max(0, Math.round((order.eta_minutes || 30) * (1 - pct)));
  return (
    <figure className="tracking-map" aria-label={`Tracking map, ${String(order.status).replaceAll("_", " ")}, about ${etaLeft} minutes away`}>
      <svg viewBox="0 0 320 130" role="img">
        <rect width="320" height="130" rx="14" fill="#141233" />
        {[24, 56, 88].map((yy) => <line key={yy} x1="0" y1={yy} x2="320" y2={yy} stroke="#2c2870" strokeWidth="6" />)}
        {[60, 130, 200, 262].map((xx) => <line key={xx} x1={xx} y1="0" x2={xx} y2="130" stroke="#2c2870" strokeWidth="6" />)}
        <path d="M36 96 Q160 8 284 96" stroke="#4c4685" strokeWidth="4" fill="none" strokeDasharray="7 6" />
        <path d="M36 96 Q160 8 284 96" stroke="#f59e0b" strokeWidth="4" fill="none" strokeDasharray="340" strokeDashoffset={340 * (1 - pct)} />
        <circle cx="36" cy="96" r="13" fill="#f59e0b" /><text x="36" y="101" textAnchor="middle" fontSize="13">🍽</text>
        <circle cx="284" cy="96" r="13" fill="#22c55e" /><text x="284" y="101" textAnchor="middle" fontSize="13">⌂</text>
        <g className="rider"><circle cx={x} cy={y} r="14" fill="#fff" /><text x={x} y={y + 5} textAnchor="middle" fontSize="14">🛵</text></g>
      </svg>
      <figcaption className="small muted">
        {order.status === "DELIVERED" ? "Delivered 🎉" : order.status === "CANCELLED" ? "Cancelled" : `ETA ~${etaLeft} min · ${String(order.status).replaceAll("_", " ")}`}
      </figcaption>
    </figure>
  );
}
