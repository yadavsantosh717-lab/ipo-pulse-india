const INDEX_URL = "https://ipos.markets/data/issues_index.json";
const SUB_URL = "https://ipos.markets/api/v1/subscription";
const CACHE_KEY = "ipo-pulse-current-v1";
const TEN_MINUTES = 10 * 60 * 1000;

function dateOnly(s) {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}
function isoNow() { return new Date().toISOString(); }
function fmtBand(v) { return v == null || v === "" ? "Not announced" : String(v).replace(/^Rs\.?\s*/i, "₹"); }
function fmtSize(v) {
  if (v == null || v === "") return "Not available";
  return `₹${Number(v).toLocaleString("en-IN")} Cr`;
}
function isMainboard(issue) { return String(issue.board || "").toLowerCase() === "mainboard"; }
function isCurrentOrUpcoming(issue, now) {
  const open = dateOnly(issue.open);
  const close = dateOnly(issue.close);
  if (!open || !close) return false; // avoid treating unpriced DRHPs as confirmed IPOs
  const today = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  today.setHours(0,0,0,0);
  return open <= today && close >= today || open > today;
}
function statusFor(issue, now) {
  const open = dateOnly(issue.open);
  const close = dateOnly(issue.close);
  const today = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  today.setHours(0,0,0,0);
  return open <= today && close >= today ? "live" : "upcoming";
}
function flattenSubscription(payload) {
  // Accept common API response envelopes; unknown schemas safely yield no fabricated figures.
  let root = payload;
  for (let i=0; i<4 && root && typeof root === "object"; i++) {
    if (Array.isArray(root)) { root = root[0] || null; continue; }
    if (root.data && typeof root.data === "object") { root = root.data; continue; }
    if (root.subscription && typeof root.subscription === "object") { root = root.subscription; continue; }
    if (root.result && typeof root.result === "object") { root = root.result; continue; }
    break;
  }
  if (!root || typeof root !== "object") return [];
  const rows = Array.isArray(root.days) ? root.days :
               Array.isArray(root.history) ? root.history :
               Array.isArray(root.daily) ? root.daily :
               Array.isArray(root.subscription) ? root.subscription : [];
  const norm = (o, keys) => {
    for (const k of keys) if (o[k] !== undefined && o[k] !== null) return String(o[k]);
    return "—";
  };
  return rows.map((r, i) => ({
    day: norm(r, ["day","label","date","bid_day"]) === "—" ? `Day ${i+1}` : norm(r, ["day","label","date","bid_day"]),
    qib: norm(r, ["qib","QIB","qib_sub","qualified_institutional"]),
    nii: norm(r, ["nii","NII","hni","nii_sub","non_institutional"]),
    retail: norm(r, ["retail","RII","rii","retail_sub"]),
    total: norm(r, ["total","overall","overall_subscription","total_sub"])
  }));
}
async function fetchJson(url) {
  const r = await fetch(url, { headers: { "Accept": "application/json" }, cf: { cacheTtl: 300, cacheEverything: true } });
  if (!r.ok) throw new Error(`Upstream ${r.status}: ${url}`);
  return r.json();
}
async function buildData(env) {
  const index = await fetchJson(INDEX_URL);
  const now = new Date();
  const issues = (index.issues || []).filter(x =>
    x.offer_type === "ipo" && isCurrentOrUpcoming(x, now)
  );
  const mapped = await Promise.all(issues.map(async issue => {
    let subscription = [];
    if (issue.symbol) {
      try {
        const sub = await fetchJson(`${SUB_URL}?symbol=${encodeURIComponent(issue.symbol)}`);
        subscription = flattenSubscription(sub);
      } catch (_) { /* keep IPO card; show subscription as unavailable */ }
    }
    return {
      name: issue.name,
      board: issue.board === "mainboard" ? "Mainboard" : "SME",
      status: statusFor(issue, now),
      openDate: issue.open,
      closeDate: issue.close,
      priceBand: fmtBand(issue.band),
      lotSize: "See offer document",
      issueSize: fmtSize(issue.size),
      gmp: {
        value: "Unavailable",
        percent: "",
        source: "No independently licensed live feed connected",
        updatedAt: null
      },
      subscription,
      source: "ipos.markets (exchange/issuer records)",
      sourceUpdatedAt: index.generated || null
    };
  }));
  return { updatedAt: index.generated || isoNow(), fetchedAt: isoNow(), ipos: mapped };
}
async function getData(env, force = false) {
  const cached = await env.IPO_CACHE.get(CACHE_KEY, "json");
  const cachedAt = cached?.fetchedAt ? Date.parse(cached.fetchedAt) : 0;
  if (!force && cached && Date.now() - cachedAt < TEN_MINUTES) return cached;
  try {
    const fresh = await buildData(env);
    await env.IPO_CACHE.put(CACHE_KEY, JSON.stringify(fresh), { expirationTtl: 86400 });
    return fresh;
  } catch (e) {
    if (cached) return { ...cached, stale: true, warning: "Upstream refresh failed; showing last cached data." };
    throw e;
  }
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/ipos") {
      try {
        const data = await getData(env, false);
        return new Response(JSON.stringify(data), {
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" }
        });
      } catch (e) {
        return new Response(JSON.stringify({ updatedAt: null, ipos: [], error: "IPO feed temporarily unavailable", detail: String(e) }), {
          status: 502, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
        });
      }
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(getData(env, true));
  }
};
