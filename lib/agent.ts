import { callTool } from "./tools";
import { dishes, restaurants, dishById, restaurantById } from "./data";
import { dishRefusal, normalizeAllergens } from "./guardrails";
import type { AuthUser } from "./store";
import { R, type Lang } from "./i18n";
/**
 * Genie agent. Deterministic intent parser + the SAME tool handlers as MCP,
 * so the web chat can never bypass a guardrail. Works with zero API keys.
 * Ask-vs-act policy: ask when the request is ambiguous (no dish/cuisine/budget
 * signal), when a requested dish conflicts with allergens/diet (offer a safe
 * alternative), and ALWAYS confirm before place_order / above ₹2000.
 */
export interface AgentEvent {
  type: string;
  [k: string]: any;
}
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
const ALLERGEN_WORDS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  dairy: "dairy",
  milk: "dairy",
  cheese: "dairy",
  paneer: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  egg: "egg",
  eggs: "egg",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  nuts: "tree_nut",
  "tree nut": "tree_nut",
  मूंगफली: "peanut",
  வேர்க்கடலை: "peanut",
  వేరుశెనగ: "peanut",
  ಕಡಲೆಕಾಯಿ: "peanut",
  दूध: "dairy",
  பால்: "dairy",
  పాలు: "dairy",
  ಹಾಲು: "dairy",
  अंडा: "egg",
  முட்டை: "egg",
  గుడ్డు: "egg",
  ಮೊಟ್ಟೆ: "egg",
  झींगा: "shellfish",
  இறால்: "shellfish",
  రొయ్య: "shellfish",
  ಸೀಗಡಿ: "shellfish",
};

export function parseIntent(text: string, profile: any) {
  const t = " " + text.toLowerCase() + " ";
  const budget =
    t.match(
      /(?:under|below|within|budget|max|ke andar|andar|₹|rs\.?|rupees?|रुपये|के अंदर|க்குள்|లోపు|ಒಳಗೆ)\s*₹?\s*(\d{2,5})/,
    )?.[1] || t.match(/(\d{2,5})\s*-?\s*(?:के अंदर|க்குள்|లోపు|ಒಳಗೆ|ke andar)/)?.[1];
  const eta = t.match(/(\d{1,3})\s*(?:min|minute)/)?.[1];
  const qtyWord = t.match(/\b(\d{1,2})\s*(?:x|plates?|biryanis?|dosas?|items?|for the office)?\b/);
  const forTwo = /for two|for 2|do log|2 people/.test(t);
  const cuisine =
    CUISINES.find((c) => t.includes(c.toLowerCase())) ||
    (/biryani/.test(t)
      ? "Biryani"
      : /chinese|noodle|fried rice|manchurian/.test(t)
        ? "Chinese"
        : /dessert|sweet|ice cream|cake/.test(t)
          ? "Desserts"
          : /dosa|idli|south/.test(t)
            ? "South Indian"
            : undefined);
  const requestedAllergens = Object.entries(ALLERGEN_WORDS)
    .filter(([w]) => t.includes(" " + w))
    .map(([, a]) => a);
  const wantsSpicy =
    /spicy|teekha|tikha|mirchi|hot|masaledar|तीखा|मसालेदार|காரம்|காரமான|కారం|కారంగా|ಖಾರ|ಖಾರವಾಗಿ|kaaram|karam/.test(t);
  const light = /light|healthy|salad|soup|halka|हल्का|லேசான|తేలిక|ಹಗುರ/.test(t);
  const vague = /^(something nice|make it two|anything|surprise me|kuch bhi|whatever)[.! ]*$/.test(
    text.trim().toLowerCase(),
  );
  const hinglish = /bhaiya|kuch|bina|khilao|chahiye|ke andar|mein/.test(t);
  const dishQuery = [
    "paneer biryani",
    "chicken biryani",
    "egg fried rice",
    "prawn curry",
    "masala dosa",
    "biryani",
    "dosa",
    "pizza",
    "burger",
    "noodles",
    "fried rice",
    "paneer",
    "chicken",
    "dessert",
  ].find((q) => t.includes(q));
  const restaurantName = restaurants.find((r) => t.includes(r.name.toLowerCase()));
  return {
    hinglish,
    explicitBudget: budget ? Number(budget) : undefined,
    budget: budget ? Number(budget) : profile.budget,
    eta: eta ? Number(eta) : undefined,
    quantity: forTwo ? 2 : qtyWord && Number(qtyWord[1]) > 1 && Number(qtyWord[1]) <= 20 ? Number(qtyWord[1]) : 1,
    cuisine,
    requestedAllergens: [...new Set(requestedAllergens)],
    wantsSpicy,
    light,
    vague,
    dishQuery,
    restaurantName,
  };
}

/**
 * Closest safe alternative when nothing fits the stated budget.
 * Diet/allergen guardrails are NEVER relaxed here — only the budget is
 * reported back to the user, who must explicitly confirm the higher amount
 * before anything is added to a cart. Preference match (cuisine / dish
 * name) is preferred; if no restaurant in the city serves it, the cheapest
 * safe dish overall is returned with matchedPreference=false so the reply
 * can say so honestly instead of pretending it is what was asked for.
 */
export function closestSafeAlternative(profile: any, intent: { cuisine?: string; dishQuery?: string }) {
  const openInCity = new Map(
    restaurants
      .filter((r) => r.is_open && r.city.toLowerCase() === String(profile.city).toLowerCase())
      .map((r) => [r.id, r]),
  );
  const safe = dishes
    .filter((d) => openInCity.has(d.restaurant_id) && !dishRefusal(profile, d))
    .map((d) => ({ dish: d, restaurant: openInCity.get(d.restaurant_id)! }));
  const preference = safe.filter(
    ({ dish, restaurant }) =>
      (intent.cuisine && restaurant.cuisine.toLowerCase().includes(intent.cuisine.toLowerCase())) ||
      (intent.dishQuery && dish.name.toLowerCase().includes(intent.dishQuery.split(" ")[0])),
  );
  const pool = preference.length ? preference : safe;
  if (!pool.length) return null;
  pool.sort((a, b) => a.dish.price - b.dish.price || b.dish.rating - a.dish.rating);
  return { ...pool[0], matchedPreference: preference.length > 0 };
}

export async function runAgent(
  user: AuthUser,
  text: string,
  history: any[] = [],
  emit: (e: AgentEvent) => void,
  lang: Lang = "en",
  cartId?: string,
) {
  const L = R[lang] || R.en;
  const p = user.profile;
  // Human-readable trace: one event id per tool call, updated running->done
  // (the UI upserts by id, so no duplicates), signed ids masked, raw args
  // kept only for the collapsed "details" view.
  let seq = 0;
  const mask = (a: any) => {
    const out: any = {};
    for (const [k, v] of Object.entries(a || {})) {
      if (v === undefined) continue;
      out[k] = /(_id|token)$/.test(k) && typeof v === "string" && v.length > 12 ? "•••" : v;
    }
    return out;
  };
  const summarize = (name: string, args: any, result?: any, error?: string): string => {
    const hi = lang === "hi",
      ta = lang === "ta",
      te = lang === "te",
      kn = lang === "kn";
    if (error) return error;
    switch (name) {
      case "search_restaurants": {
        const what = args.query || args.cuisine || "food";
        const where = args.city || p.city;
        const cap = args.max_price ? ` under ₹${args.max_price}` : "";
        const n = result?.restaurants?.length;
        if (hi) return `${where} में ${what}${cap} खोजा${n != null ? ` — ${n} सुरक्षित विकल्प` : ""}`;
        if (ta) return `${where}-இல் ${what}${cap} தேடினேன்${n != null ? ` — ${n} பாதுகாப்பான இடங்கள்` : ""}`;
        if (te) return `${where}లో ${what}${cap} వెతికాను${n != null ? ` — ${n} సురక్షిత ఎంపికలు` : ""}`;
        if (kn) return `${where}ನಲ್ಲಿ ${what}${cap} ಹುಡುಕಿದೆ${n != null ? ` — ${n} ಸುರಕ್ಷಿತ ಆಯ್ಕೆಗಳು` : ""}`;
        return `Searched ${what} in ${where}${cap}${n != null ? ` — ${n} safe place${n === 1 ? "" : "s"} found` : ""}`;
      }
      case "get_menu": {
        const rn = result?.restaurant?.name;
        const safe = result?.dishes?.filter((d: any) => d.safe_for_you !== false).length;
        return rn
          ? `Checked the menu at ${rn}${safe != null ? ` — ${safe} dishes safe for you` : ""}`
          : "Checking the menu for dishes safe for you…";
      }
      case "add_to_cart":
        return result?.added
          ? `Added ${result.added.name} × ${args.quantity || 1} · ₹${result.added.price_inr * (args.quantity || 1)}`
          : "Adding to your cart…";
      case "view_cart":
        return `Checked your cart — total ₹${result?.cart?.total_inr ?? ""}`;
      case "preview_order":
        return result?.cart
          ? `Order preview ready — total ₹${result.cart.total_inr} · ETA ~${result.cart.eta_minutes} min. Waiting for your confirmation`
          : "Preparing your order preview…";
      case "place_order":
        return `Order placed${result?.order ? ` at ${result.order.restaurant_name} · ₹${result.order.total_inr}` : ""}`;
      case "track_order":
        return `Tracking: ${String(result?.order?.status || "").replaceAll("_", " ")}`;
      case "cancel_order":
        return "Order cancelled";
      default:
        return name.replaceAll("_", " ");
    }
  };
  const ICONS: Record<string, string> = {
    search_restaurants: "🔍",
    get_menu: "📖",
    add_to_cart: "🛒",
    view_cart: "🧺",
    preview_order: "🧾",
    place_order: "✅",
    track_order: "🛵",
    cancel_order: "✖️",
  };
  const tool = (name: string, args: any) => {
    const id = `tool-${++seq}`;
    const started = Date.now();
    emit({
      type: "tool",
      id,
      name,
      icon: ICONS[name] || "🔧",
      args: mask(args),
      summary: summarize(name, args),
      status: "running",
    });
    try {
      const result = callTool(user, name, args);
      emit({
        type: "tool",
        id,
        name,
        icon: ICONS[name] || "🔧",
        args: mask(args),
        summary: summarize(name, args, result),
        status: "done",
        duration_ms: Date.now() - started,
        guardrail: name === "search_restaurants" || name === "get_menu" || name === "add_to_cart",
      });
      return result;
    } catch (e: any) {
      emit({
        type: "tool",
        id,
        name,
        icon: ICONS[name] || "🔧",
        args: mask(args),
        summary: summarize(name, args, undefined, e.message),
        status: "error",
        error: e.message,
        duration_ms: Date.now() - started,
        guardrail: /GUARDRAIL|allergen|diet|blocked/i.test(e.code || e.message || ""),
      });
      throw e;
    }
  };
  const say = (s: string) => emit({ type: "text", text: s });
  const lower = text.toLowerCase().trim();

  // Conversational commands against existing cart/order (multi-turn edits).
  if (/^(track|where is my order|order status)/.test(lower)) {
    say("Paste your order_id (from the order card) and I'll track it — or tap Track on the order card.");
    return;
  }
  const intent = parseIntent(text, p);

  // Multi-turn follow-ups ("Make it two", "Something cheaper",
  // "Different cuisine") act on the CURRENT cart. The UI passes the signed
  // cart_id it already holds, so this works even if the request lands on a
  // fresh serverless instance; the warm per-user cache is the fallback.
  // With no cart to act on, ask a clarifying question instead of guessing —
  // a standalone "make it two" must never invent an order. Every change
  // still goes through the same add_to_cart/preview_order tool handlers, so
  // diet/allergen guardrails and preview confirmation cannot be bypassed.
  const followUp = /make it (two|2)|add one more|^one more[.! ]*$/.test(lower)
    ? "two"
    : /something cheaper|cheaper option|^cheaper[.! ]*$/.test(lower)
      ? "cheaper"
      : /different cuisine|another cuisine|something else|other options?/.test(lower)
        ? "different"
        : null;
  if (followUp && !intent.dishQuery && !intent.explicitBudget) {
    const current = tool("view_cart", cartId ? { cart_id: cartId } : {}).cart;
    if (!current?.items?.length) {
      say(
        followUp === "two"
          ? "Two of what? Tell me a dish or cuisine first — for example, \u201cChicken biryani for two\u201d — and I will set the quantity for you."
          : followUp === "cheaper"
            ? "Cheaper than what? Order something first, then tap \u201cSomething cheaper\u201d and I will find a safe dish for less. What are you craving?"
            : "Different from what? Tell me what you are craving first, and I can switch cuisines from there. What sounds good?",
      );
      emit({
        type: "suggestions",
        items: ["Spicy veg under ₹300 in 30 minutes", "Chicken biryani for two", "Light Jain lunch"],
      });
      return;
    }
    const item = current.items[0];
    const currentRestaurant = current.restaurant_id ? restaurantById.get(current.restaurant_id) : undefined;
    const finish = (added: any, message: string) => {
      emit({ type: "cart", cart: added.cart });
      const preview = tool("preview_order", { cart_id: added.cart.cart_id });
      emit({
        type: "cart",
        cart: preview.cart,
        confirmation_id: preview.confirmation_id,
        requires_high_value_confirmation: preview.requires_high_value_confirmation,
      });
      // Refresh "Why this dish?" for the new dish so the panel never
      // describes the previous cart after a follow-up switch.
      const whyRestaurant = preview.cart.restaurant_id ? restaurantById.get(preview.cart.restaurant_id) : undefined;
      emit({
        type: "why",
        dish: added.added,
        restaurant: whyRestaurant
          ? { name: whyRestaurant.name, rating: whyRestaurant.rating, cuisine: whyRestaurant.cuisine }
          : { name: preview.cart.restaurant_name, rating: added.added.rating },
        breakdown: [
          { label: "Price", value: `₹${added.added.price_inr} each · total ₹${preview.cart.total_inr}` },
          { label: "ETA", value: `~${preview.cart.eta_minutes} min (${preview.cart.distance_km} km)` },
          {
            label: "Rating",
            value: `${added.added.rating}★ dish${whyRestaurant ? ` · ${whyRestaurant.rating}★ restaurant` : ""}`,
          },
          { label: "Spice match", value: `🌶 ${added.added.spice_level}/5` },
          {
            label: "Genie Guard",
            value: `✓ ${p.diet} diet${p.allergens.length ? " · no " + p.allergens.join("/") : ""}`,
          },
        ],
      });
      emit({
        type: "audit",
        entries: [
          `🛡️ Genie Guard re-checked your ${p.diet} diet${p.allergens.length ? " and no " + p.allergens.join("/") : ""} for this change`,
          `🧾 Confirmation required before ordering${preview.requires_high_value_confirmation ? " + extra re-confirmation above ₹2,000" : ""}`,
        ],
      });
      say(message.replace("{total}", String(preview.cart.total_inr)));
      emit({
        type: "suggestions",
        items: ["✅ Confirm order", "Make it two", "Something cheaper", "Different cuisine"],
      });
    };
    if (followUp === "two") {
      if (item.quantity >= 2) {
        const preview = tool("preview_order", { cart_id: current.cart_id });
        emit({
          type: "cart",
          cart: preview.cart,
          confirmation_id: preview.confirmation_id,
          requires_high_value_confirmation: preview.requires_high_value_confirmation,
        });
        say(
          `Already **${item.name}** × ${item.quantity} from **${current.restaurant_name}** — total ₹${preview.cart.total_inr} including delivery + taxes. Shall I place this order?`,
        );
        emit({ type: "suggestions", items: ["✅ Confirm order", "Something cheaper", "Different cuisine"] });
        return;
      }
      const added = tool("add_to_cart", { dish_id: item.dish_id, quantity: 1, cart_id: current.cart_id });
      finish(
        added,
        `Done — **${item.name}** × 2 from **${current.restaurant_name}**. Total ₹{total} including delivery + taxes, still safe for your ${p.diet} diet${p.allergens.length ? " and no " + p.allergens.join("/") : ""}. Shall I place this order?`,
      );
      return;
    }
    // Cheaper / different-cuisine: pick from open restaurants in the user's
    // city, diet/allergen-safe only (dishRefusal), never relaxing guardrails.
    const openInCity = new Map(
      restaurants
        .filter((r) => r.is_open && r.city.toLowerCase() === String(p.city).toLowerCase())
        .map((r) => [r.id, r]),
    );
    const safe = dishes
      .filter((d) => openInCity.has(d.restaurant_id) && d.id !== item.dish_id && !dishRefusal(p, d))
      .map((d) => ({ dish: d, restaurant: openInCity.get(d.restaurant_id)! }));
    if (followUp === "cheaper") {
      const cheaper = safe.filter(({ dish }) => dish.price < item.unit_price_inr);
      const sameCuisine = cheaper.filter(
        ({ restaurant }) => currentRestaurant && restaurant.cuisine === currentRestaurant.cuisine,
      );
      const pool = (sameCuisine.length ? sameCuisine : cheaper).sort(
        (a, b) => a.dish.price - b.dish.price || b.dish.rating - a.dish.rating,
      );
      if (!pool.length) {
        say(
          `**${item.name}** at ₹${item.unit_price_inr} is already the cheapest safe option I can find in ${p.city} for your ${p.diet} diet${p.allergens.length ? " and no " + p.allergens.join("/") : ""} — I kept your cart unchanged. Shall I place this order?`,
        );
        emit({ type: "suggestions", items: ["✅ Confirm order", "Make it two", "Different cuisine"] });
        return;
      }
      const pick = pool[0];
      const saving = (item.unit_price_inr - pick.dish.price) * item.quantity;
      const added = tool("add_to_cart", {
        dish_id: pick.dish.id,
        quantity: item.quantity,
        replace_cart: true,
      });
      finish(
        added,
        `Switched to something cheaper: **${pick.dish.name}**${item.quantity > 1 ? ` × ${item.quantity}` : ""} from **${pick.restaurant.name}** (${pick.restaurant.cuisine}) for ₹${pick.dish.price} each — you save ₹${saving} on the dish. Total ₹{total} including delivery + taxes, still safe for your ${p.diet} diet${p.allergens.length ? " and no " + p.allergens.join("/") : ""}. Shall I place this order?`,
      );
      return;
    }
    // Different cuisine: best-rated safe dish from another cuisine, within
    // the profile budget when one is set (falling back to any safe dish).
    const otherCuisine = safe.filter(
      ({ restaurant }) => !currentRestaurant || restaurant.cuisine !== currentRestaurant.cuisine,
    );
    const budgetCap = p.budget;
    const withinBudget = budgetCap
      ? otherCuisine.filter(({ dish }) => dish.price * item.quantity <= budgetCap)
      : otherCuisine;
    const pool = (withinBudget.length ? withinBudget : otherCuisine).sort(
      (a, b) => b.dish.rating - a.dish.rating || a.dish.price - b.dish.price,
    );
    if (!pool.length) {
      say(
        `I could not find a safe dish from a different cuisine in ${p.city} right now, so I kept **${item.name}** in your cart unchanged. Shall I place this order?`,
      );
      emit({ type: "suggestions", items: ["✅ Confirm order", "Make it two", "Something cheaper"] });
      return;
    }
    const pick = pool[0];
    const added = tool("add_to_cart", { dish_id: pick.dish.id, quantity: item.quantity, replace_cart: true });
    finish(
      added,
      `Switched cuisine${currentRestaurant ? ` from ${currentRestaurant.cuisine}` : ""} to ${pick.restaurant.cuisine}: **${pick.dish.name}**${item.quantity > 1 ? ` × ${item.quantity}` : ""} from **${pick.restaurant.name}** (${pick.dish.rating}★) for ₹${pick.dish.price} each. Total ₹{total} including delivery + taxes, still safe for your ${p.diet} diet${p.allergens.length ? " and no " + p.allergens.join("/") : ""}. Shall I place this order?`,
    );
    return;
  }

  // Clarify when there is nothing actionable — asking beats guessing with food.
  if (
    intent.vague ||
    (!intent.dishQuery &&
      !intent.cuisine &&
      !intent.restaurantName &&
      !intent.budget &&
      !intent.light &&
      !/jain|veg|vegetarian|dinner|lunch|breakfast|food|खाना|சாப்பாடு|ఆహారం|ಊಟ/.test(lower) &&
      text.split(" ").length <= 4)
  ) {
    say(L.clarify);
    emit({
      type: "suggestions",
      items: [
        "Spicy veg under ₹300 in 30 minutes",
        "Chicken biryani for two",
        "Light Jain lunch",
        "Dessert under ₹150",
      ],
    });
    return;
  }

  // If they asked for something their own allergens forbid, say so + alternative.
  const conflicts = intent.requestedAllergens.filter((a) => normalizeAllergens(p.allergens).includes(a));
  const maxPrice = intent.budget ? Math.floor(intent.budget / intent.quantity) : undefined;

  // Relaxation ladder: exact dish -> cuisine -> any safe dish in budget -> any safe dish.
  // Guardrails (diet/allergen) are NEVER relaxed; only preference filters are.
  let search = tool("search_restaurants", {
    query: intent.dishQuery,
    cuisine: intent.cuisine,
    city: p.city,
    max_price: maxPrice,
    max_eta_minutes: intent.eta,
    spice_level: intent.wantsSpicy ? 4 : undefined,
    limit: 6,
  });
  if (!search.restaurants.length && intent.dishQuery)
    search = tool("search_restaurants", { cuisine: intent.cuisine, city: p.city, max_price: maxPrice, limit: 6 });
  if (!search.restaurants.length) search = tool("search_restaurants", { city: p.city, max_price: maxPrice, limit: 6 });
  if (!search.restaurants.length && maxPrice)
    search = tool("search_restaurants", { city: p.city, cuisine: intent.cuisine, limit: 6 });
  if (!search.restaurants.length) search = tool("search_restaurants", { city: p.city, max_price: maxPrice, limit: 6 });
  if (!search.restaurants.length) search = tool("search_restaurants", { city: p.city, limit: 6 });
  if (!search.restaurants.length) {
    say(L.none);
    emit({ type: "suggestions", items: ["Show best rated near me", "Under ₹500 please", "Try South Indian"] });
    return;
  }
  // Pick best dish: prefer named restaurant, dish-name match, spicy/light, rating, price.
  let best: any = null;
  for (const r of search.restaurants) {
    if (intent.restaurantName && r.id !== intent.restaurantName.id) continue;
    for (const d of r.top_dishes) {
      let score = d.rating * 10 - d.price_inr / 50 - r.eta_minutes / 10;
      if (intent.dishQuery && d.name.toLowerCase().includes(intent.dishQuery.split(" ")[0])) score += 30;
      if (intent.wantsSpicy) score += d.spice_level * 4;
      if (intent.light) score += (5 - d.spice_level) * 3;
      if (!best || score > best.score) best = { score, restaurant: r, dish: d };
    }
  }
  if (!best) {
    say("No safe dish matched. Try another cuisine or budget?");
    return;
  }
  if (conflicts.length) {
    say(L.blocked);
  }
  if (intent.explicitBudget && best.dish.price_inr * intent.quantity > intent.explicitBudget) {
    // Dead-end fix: name the TRUE closest safe alternative (cheapest dish
    // that passes diet/allergen guardrails), state exactly how far over
    // budget it is, and let the user explicitly confirm the new amount via
    // a suggestion chip. Nothing is added to a cart in this branch.
    const alt = closestSafeAlternative(p, intent);
    if (alt && alt.dish.price * intent.quantity <= intent.explicitBudget) {
      // The best-scored dish was over budget, but a safe dish does fit —
      // serve that instead of refusing.
      best = {
        score: 0,
        restaurant: alt.restaurant,
        dish: { ...alt.dish, price_inr: alt.dish.price },
      };
    } else if (alt) {
      const total = alt.dish.price * intent.quantity;
      const overBy = total - intent.explicitBudget;
      const label = intent.dishQuery
        ? intent.dishQuery[0].toUpperCase() + intent.dishQuery.slice(1)
        : intent.cuisine || "Food";
      emit({
        type: "alternative",
        dish_name: alt.dish.name,
        restaurant_name: alt.restaurant.name,
        price_inr: alt.dish.price,
        quantity: intent.quantity,
        total_inr: total,
        budget_inr: intent.explicitBudget,
        over_by_inr: overBy,
        matched_preference: alt.matchedPreference,
      });
      emit({
        type: "audit",
        entries: [
          `🛡️ Genie Guard kept your ${p.diet} diet${p.allergens.length ? " and no " + p.allergens.join("/") : ""} — only the budget needs your confirmation`,
          `🧾 Nothing added to your cart yet`,
        ],
      });
      say(
        `Nothing safe fits ₹${intent.explicitBudget} in ${p.city}` +
          (alt.matchedPreference ? "" : ` — and no open place here serves ${label.toLowerCase()} right now`) +
          `. Closest safe option: **${alt.dish.name}**${intent.quantity > 1 ? ` × ${intent.quantity}` : ""} from **${alt.restaurant.name}** for ₹${total} — that's ₹${overBy} over your budget. ` +
          `I won't exceed your budget without asking. Shall I go with ₹${total}?`,
      );
      emit({
        type: "suggestions",
        items: [`${label} under ₹${total} please`, "Try another cuisine", "Show best rated near me"],
      });
      return;
    } else if (!alt) {
      say(L.none + ` (I won't exceed your ₹${intent.explicitBudget} budget without asking.)`);
      emit({ type: "suggestions", items: ["Under ₹500 please", "Show best rated near me"] });
      return;
    }
  }
  const menu = tool("get_menu", { restaurant_id: best.restaurant.id, safe_only: true });
  const chosen = menu.dishes.find((d: any) => d.id === best.dish.id) || menu.dishes[0];
  const added = tool("add_to_cart", { dish_id: chosen.id, quantity: intent.quantity, replace_cart: true });
  emit({ type: "cart", cart: added.cart });
  const preview = tool("preview_order", { cart_id: added.cart.cart_id });
  emit({
    type: "cart",
    cart: preview.cart,
    confirmation_id: preview.confirmation_id,
    requires_high_value_confirmation: preview.requires_high_value_confirmation,
  });
  emit({
    type: "why",
    dish: chosen,
    restaurant: best.restaurant,
    breakdown: [
      {
        label: "Budget fit",
        value: intent.budget ? `₹${chosen.price_inr} within ₹${intent.budget}` : `₹${chosen.price_inr}`,
      },
      { label: "ETA", value: `~${preview.cart.eta_minutes} min (${preview.cart.distance_km} km)` },
      { label: "Rating", value: `${chosen.rating}★ dish · ${best.restaurant.rating}★ restaurant` },
      { label: "Spice match", value: `🌶 ${chosen.spice_level}/5${intent.wantsSpicy ? " — you asked spicy" : ""}` },
      { label: "Genie Guard", value: `✓ ${p.diet} diet${p.allergens.length ? " · no " + p.allergens.join("/") : ""}` },
    ],
  });
  emit({
    type: "audit",
    entries: [
      `🛡️ Genie Guard checked ${search.restaurants.length} restaurants — only diet/allergen-safe dishes counted`,
      conflicts.length
        ? `⛔ Blocked your requested ${conflicts.join(", ")} (in your allergen list), offered safe alternative`
        : `✓ No allergen/diet conflicts in chosen dish`,
      `🧾 Confirmation required before ordering${preview.requires_high_value_confirmation ? " + extra re-confirmation above ₹2,000" : ""}`,
    ],
  });
  say(
    `${L.found}: **${chosen.name}** × ${intent.quantity} from **${best.restaurant.name}** (${best.restaurant.rating}★, ~${preview.cart.eta_minutes} min). ` +
      `Total ₹${preview.cart.total_inr} including delivery + taxes. Safe for your ${p.diet} diet${p.allergens.length ? " and no " + p.allergens.join("/") : ""}. ` +
      (preview.requires_high_value_confirmation ? L.high : L.shall),
  );
  emit({ type: "suggestions", items: ["✅ Confirm order", "Make it two", "Something cheaper", "Different cuisine"] });
}
