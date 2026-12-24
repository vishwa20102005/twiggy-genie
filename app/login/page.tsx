"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AUTH, LANGS, type Lang } from "@/lib/i18n";
import { loadSession, saveSession } from "@/lib/session";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];
const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [lang, setLang] = useState<Lang>("en");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [diet, setDiet] = useState<string>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [city, setCity] = useState("Bengaluru");
  const [budget, setBudget] = useState("500");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const firstError = useRef<HTMLInputElement | null>(null);
  const t = AUTH[lang];

  useEffect(() => {
    const saved = localStorage.getItem("twiggy-lang") as Lang | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate persisted language once
    if (saved && LANGS.some((l) => l.code === saved)) setLang(saved);
    const th = localStorage.getItem("twiggy-theme") || "dark";
    document.documentElement.dataset.theme = th;
    if (loadSession().session) location.replace(nextPath());
    const m = new URLSearchParams(location.search).get("mode");
    if (m === "signup") setMode("signup");
  }, []);

  function nextPath() {
    const n = new URLSearchParams(location.search).get("next") || "/";
    return n.startsWith("/") && !n.startsWith("//") ? n : "/";
  }
  function changeLang(l: Lang) {
    setLang(l);
    localStorage.setItem("twiggy-lang", l);
  }
  const strength = password.length === 0 ? 0 : password.length < 8 ? 1 : /[A-Z]/.test(password) && /\d/.test(password) ? 3 : 2;

  function validate() {
    const e: Record<string, string> = {};
    if (mode === "signup" && !name.trim()) e.name = t.errName;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = t.errEmail;
    if (password.length < 6) e.password = t.errPassword;
    if (mode === "signup") {
      const b = Number(budget);
      if (!Number.isFinite(b) || b < 50 || b > 100000) e.budget = t.errBudget;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev?: React.FormEvent, demo = false) {
    ev?.preventDefault();
    setServerError("");
    if (!demo && !validate()) {
      setTimeout(() => firstError.current?.focus(), 0);
      return;
    }
    setBusy(true);
    try {
      const payload = demo
        ? { email: "demo@twiggy.app", password: "demo1234" }
        : mode === "signup"
          ? { name: name.trim(), email: email.trim(), password, diet, allergens, city, budget: Number(budget) }
          : { email: email.trim(), password };
      const res = await fetch(mode === "signup" && !demo ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) throw new Error(data?.error?.message || "Something went wrong. Try again.");
      saveSession(data.token, data.profile, demo ? true : remember);
      location.replace(nextPath());
    } catch (err: any) {
      setServerError(err.message || "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  const field = (id: string, label: string, input: React.ReactNode) => (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      {input}
      {errors[id] && (
        <p className="auth-error" id={`${id}-error`} role="alert">
          {errors[id]}
        </p>
      )}
    </div>
  );
  const errProps = (id: string) => ({
    "aria-invalid": !!errors[id] || undefined,
    "aria-describedby": errors[id] ? `${id}-error` : undefined,
    ref: (el: HTMLInputElement | null) => {
      if (errors[id] && !firstError.current) firstError.current = el;
    },
  });

  return (
    <main className="auth-wrap">
      <div className="auth-top">
        <Link href="/" className="auth-back">
          {t.back}
        </Link>
        <label className="sr-only" htmlFor="auth-lang">
          {t.language}
        </label>
        <select id="auth-lang" className="inp" value={lang} onChange={(e) => changeLang(e.target.value as Lang)} aria-label={t.language}>
          {LANGS.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </div>

      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand" aria-hidden="true">
          🧞
        </div>
        <h1 id="auth-title" className="auth-title">
          Twiggy <span className="accent">Genie</span>
        </h1>
        <p className="auth-subtitle">{mode === "login" ? t.welcomeBack : t.createAccount}</p>
        <p className="muted auth-sub2">{t.subtitle}</p>

        <div className="auth-tabs" role="tablist" aria-label="Auth">
          {(["login", "signup"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={`auth-tab${mode === m ? " active" : ""}`}
              onClick={() => {
                setMode(m);
                setErrors({});
                setServerError("");
                firstError.current = null;
              }}
            >
              {m === "login" ? t.login : t.signup}
            </button>
          ))}
        </div>

        <button type="button" className="btn btn-green btn-block" disabled={busy} onClick={() => submit(undefined, true)}>
          ⚡ {t.demo}
          <span className="auth-demo-hint">{t.demoHint}</span>
        </button>
        <div className="auth-or" aria-hidden="true">
          <span>{t.or}</span>
        </div>

        {serverError && (
          <p className="auth-server-error" role="alert">
            ⚠️ {serverError}
          </p>
        )}

        <form onSubmit={submit} noValidate>
          {mode === "signup" &&
            field(
              "name",
              t.name,
              <input id="name" className="inp auth-inp" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Vishwa V" {...errProps("name")} />,
            )}
          {field(
            "email",
            t.email,
            <input id="email" type="email" className="inp auth-inp" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" {...errProps("email")} />,
          )}
          {field(
            "password",
            t.password,
            <div className="auth-pw">
              <input
                id="password"
                type={showPw ? "text" : "password"}
                className="inp auth-inp"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                {...errProps("password")}
              />
              <button type="button" className="auth-eye" onClick={() => setShowPw(!showPw)} aria-label={showPw ? t.hide : t.show} aria-pressed={showPw}>
                {showPw ? "🙈" : "👁️"}
              </button>
            </div>,
          )}
          {mode === "signup" && password && (
            <div className="auth-strength" aria-label={`${t.strength}: ${strength === 1 ? t.weak : strength === 2 ? t.fair : t.strong}`}>
              <div className={`auth-strength-bar s${strength}`} />
              <span className="muted small">{strength === 1 ? t.weak : strength === 2 ? t.fair : t.strong}</span>
            </div>
          )}

          {mode === "signup" && (
            <>
              <div className="auth-grid">
                <div className="auth-field">
                  <label htmlFor="diet">{t.diet}</label>
                  <select id="diet" className="inp auth-inp" value={diet} onChange={(e) => setDiet(e.target.value)}>
                    {DIETS.map((d) => (
                      <option key={d} value={d}>
                        {t[d]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="auth-field">
                  <label htmlFor="city">{t.city}</label>
                  <select id="city" className="inp auth-inp" value={city} onChange={(e) => setCity(e.target.value)}>
                    {CITIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              {field(
                "budget",
                t.budget,
                <input id="budget" type="number" min={50} max={100000} className="inp auth-inp" value={budget} onChange={(e) => setBudget(e.target.value)} {...errProps("budget")} />,
              )}
              <fieldset className="auth-fieldset">
                <legend>{t.allergens}</legend>
                <div className="auth-chips">
                  {ALLERGENS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      className="chip"
                      aria-pressed={allergens.includes(a)}
                      onClick={() => setAllergens(allergens.includes(a) ? allergens.filter((x) => x !== a) : [...allergens, a])}
                    >
                      {allergens.includes(a) ? "🛡️ " : ""}
                      {a.replace("_", " ")}
                    </button>
                  ))}
                </div>
              </fieldset>
            </>
          )}

          <label className="auth-remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> {t.remember}
          </label>

          <button type="submit" className="btn btn-amber btn-block" disabled={busy}>
            {busy ? (mode === "login" ? t.loggingIn : t.signingUp) : mode === "login" ? t.login : t.signup}
          </button>
        </form>

        <p className="auth-switch muted">
          {mode === "login" ? t.noAccount : t.haveAccount}{" "}
          <button type="button" className="auth-link" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
            {mode === "login" ? t.signup : t.login}
          </button>
        </p>
        <p className="muted small auth-guard">🛡️ Genie Guard · MCP /mcp · ₹0</p>
      </section>
    </main>
  );
}
