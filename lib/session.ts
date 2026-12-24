/** Client session storage shared by /login and the home app.
 * Remember-me ON  -> localStorage (survives browser restart)
 * Remember-me OFF -> sessionStorage (cleared when tab closes) */
export type Session = { name: string; email: string };
const KEYS = ["twiggy-token", "twiggy-profile", "twiggy-session"] as const;
export function saveSession(token: string, profile: any, remember: boolean) {
  const store = remember ? localStorage : sessionStorage;
  const other = remember ? sessionStorage : localStorage;
  try {
    store.setItem("twiggy-token", JSON.stringify(token));
    store.setItem("twiggy-profile", JSON.stringify(profile));
    store.setItem("twiggy-session", JSON.stringify({ name: profile?.name || "User", email: profile?.email || "" }));
    other.removeItem("twiggy-session");
  } catch {}
}
export function loadSession(): { token: string; profile: any; session: Session | null } {
  for (const store of [localStorage, sessionStorage]) {
    try {
      const s = store.getItem("twiggy-session");
      if (s) return { token: JSON.parse(store.getItem("twiggy-token") || '""'), profile: JSON.parse(store.getItem("twiggy-profile") || "null"), session: JSON.parse(s) };
    } catch {}
  }
  return { token: "", profile: null, session: null };
}
export function clearSession() {
  for (const store of [localStorage, sessionStorage]) for (const k of KEYS) try { store.removeItem(k); } catch {}
}
