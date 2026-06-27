import React, { useState, useEffect } from "react";
// アイコンは外部部品なしで動くよう、絵文字の小さなコンポーネントに置き換え
const Ic = (sym) => ({ size, color, className, style }) => (
  <span className={className} style={{ fontSize: (size || 16) * 0.95 + "px", color, lineHeight: 1, ...style }}>{sym}</span>
);
const Plus = Ic("＋");
const Trash2 = Ic("🗑");
const Scissors = Ic("✂️");
const Copy = Ic("📋");
const Save = Ic("💾");
const FolderOpen = Ic("📂");
const Check = Ic("✓");
const ChevronDown = Ic("▾");
const Info = Ic("ℹ️");
const AlertTriangle = Ic("⚠️");

/* ── 表示ヘルパー ───────────────────────────── */
const yen = (n) => "¥" + Math.round(n).toLocaleString("ja-JP");
const pctText = (n) => Math.round(n * 100) + "%";
const round100 = (n) => Math.round(n / 100) * 100;

/* ── カラー ─────────────────────────────────── */
const C = {
  ink: "#1c1917", ink2: "#57534e", ink3: "#a8a29e",
  paper: "#f7f5f2", card: "#ffffff", line: "#e7e3dd",
  brass: "#b07a2b", brassBg: "#fbf3e3",
  ok: "#15803d", okBg: "#dcfce7",
  warn: "#b45309", warnBg: "#fef3c7",
  loss: "#b91c1c", lossBg: "#fee2e2",
  top: "#15803d", go: "#4d7c0f", soft: "#b07a2b", exclude: "#78716c",
};
const VS = {
  top: { fg: C.top, bg: C.okBg }, go: { fg: C.go, bg: "#ecfccb" },
  soft: { fg: C.soft, bg: C.brassBg }, exclude: { fg: C.exclude, bg: "#f0eeea" },
};

/* ── 計算 ───────────────────────────────────── */
function verdict(s) {
  if (s.occupancy >= 0.85)
    return { key: "exclude", label: "除外", sub: "ほぼ満席",
      reason: "満席に近い。新規割引は既存客の値引きに化けるだけ。クーポンは出さず、指名料UPや値上げを検討。" };
  if (s.firstRepeat >= 0.75 && s.occupancy >= 0.6)
    return { key: "exclude", label: "除外 / 指名のみ", sub: "高リピート看板",
      reason: "新規が定着する看板スタイリスト。新規をここに流さず、空き枠は指名のみで守る。" };
  if ((s.tier === "新人" || s.tier === "中堅") && s.occupancy < 0.6)
    return { key: "top", label: "最優先投下", sub: "空き × 将来性",
      reason: "空き枠が多く伸びしろもある本命。フリー指名で新規を集中投下し、after-careでリピート化。" };
  if (s.tier === "新人" || s.tier === "中堅")
    return { key: "go", label: "投下", sub: "育成枠",
      reason: "空きを新規で埋める対象。after-care前提で割引をリピートで回収する。" };
  return { key: "soft", label: "控えめ投下", sub: "ベテラン余力",
    reason: "ベテランだが空きあり。浅めの割引 or 指名のみで様子見。" };
}

function compute(s, g) {
  const price = Math.max(0, s.price);
  const varCost = price * g.varCostRate;
  const margin = price - varCost;
  const floorRate = 1 - g.varCostRate;
  const emptyPerMonth = Math.max(0, s.slotsPerDay * (1 - s.occupancy)) * g.daysPerMonth;

  const N = 12 / g.cycleMonths;
  const p2 = Math.min(0.999, Math.max(0, s.revisit));
  const expRepeat = s.firstRepeat * (1 - Math.pow(p2, N - 1)) / (1 - p2);
  const ltvAllowRate = price > 0 ? (expRepeat * margin) / price : 0;

  const v = verdict(s);
  const excluded = v.key === "exclude";
  let maxRate = Math.min(floorRate * (1 - s.occupancy), ltvAllowRate, floorRate);
  maxRate = Math.max(0, maxRate);
  if (excluded) maxRate = 0;

  const borderPrice = round100(price * (1 - maxRate)); // 死守ライン（これ以上をキープ）
  const maxRateFinal = price > 0 ? (price - borderPrice) / price : 0;
  const lossLine = Math.round(varCost); // 赤字ライン
  const uplift = emptyPerMonth * Math.max(0, borderPrice - varCost);

  /* ── 現実的な割引ラダー（初回 → 2回目 → 3回目）──
     初回 = 経済的上限(maxRateFinal) と HPB現実上限(g.initCap) の小さい方。
     2回目以降は g.stepDown ずつ定価へ寄せる。 */
  const cap = g.initCap ?? 0.2;
  const step = g.stepDown ?? 0.07;
  const r1 = excluded ? 0 : Math.min(maxRateFinal, cap);
  const r2 = excluded ? 0 : Math.max(0, r1 - step);
  const r3 = excluded ? 0 : Math.max(0, r1 - 2 * step);
  const ladder = [r1, r2, r3].map((rt, i) => ({
    visit: i + 1, rate: rt, price: round100(price * (1 - rt)),
  }));

  return { varCost, margin, floorRate, emptyPerMonth, maxRate: maxRateFinal,
    borderPrice, lossLine, uplift, v, ladder,
    lowRepeat: s.firstRepeat < 0.4, excluded };
}

/* ── 入力部品 ───────────────────────────────── */
function NumField({ label, value, onChange, suffix, step = 100, min = 0 }) {
  return (
    <label className="flex flex-col gap-1">
      <span style={{ color: C.ink2 }} className="text-xs font-medium">{label}</span>
      <div className="flex items-center rounded-lg border" style={{ borderColor: C.line, background: "#fff" }}>
        <input type="number" value={value} step={step} min={min}
          onChange={(e) => onChange(Math.max(min, Number(e.target.value)))}
          className="w-full bg-transparent px-3 py-2 text-sm font-semibold outline-none" style={{ color: C.ink }} />
        {suffix && <span className="pr-3 text-xs" style={{ color: C.ink3 }}>{suffix}</span>}
      </div>
    </label>
  );
}
function Slider({ label, value, onChange, hint, max = 100 }) {
  return (
    <label className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between">
        <span style={{ color: C.ink2 }} className="text-xs font-medium leading-tight">{label}</span>
        <span style={{ color: C.brass }} className="text-sm font-bold tabular-nums">{Math.round(value * 100)}%</span>
      </div>
      <input type="range" min={0} max={max} value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)} className="w-full" style={{ accentColor: C.brass }} />
      {hint && <span className="text-[10px]" style={{ color: C.ink3 }}>{hint}</span>}
    </label>
  );
}

/* ── 死守ラインの見える化バー ───────────────── */
function BorderBar({ price, borderPrice, lossLine }) {
  const p = (v) => `${Math.min(100, Math.max(0, (v / price) * 100))}%`;
  return (
    <div className="mt-1">
      <div className="relative h-3 w-full overflow-hidden rounded-full" style={{ background: "#f1ede7" }}>
        <div className="absolute inset-y-0 left-0" style={{ width: p(lossLine), background: "#f3c9c4" }} />
        <div className="absolute inset-y-0" style={{ left: p(lossLine), width: `calc(${p(borderPrice)} - ${p(lossLine)})`, background: "#fde7bd" }} />
        <div className="absolute inset-y-0 right-0" style={{ left: p(borderPrice), background: "#bfe3c7" }} />
        <div className="absolute top-1/2 h-4 w-[3px] -translate-y-1/2" style={{ left: p(borderPrice), background: C.ink }} />
      </div>
      <div className="mt-1 flex justify-between text-[9px]" style={{ color: C.ink3 }}>
        <span>赤字 {yen(lossLine)}</span>
        <span>定価 {yen(price)}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[9px]">
        <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: "#bfe3c7" }} />OK</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: "#fde7bd" }} />出しすぎ</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: "#f3c9c4" }} />赤字</span>
      </div>
    </div>
  );
}

/* ── 初回→2回目→3回目 ラダー表示 ─────────────── */
function LadderRow({ ladder, listPrice, g }) {
  return (
    <div className="mt-3">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[10px] font-bold" style={{ color: C.ink2 }}>おすすめクーポン設計</span>
        <span className="text-[10px]" style={{ color: C.ink3 }}>定価 {yen(listPrice)} へ段階的に戻す</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {ladder.map((L, i) => (
          <div key={i} className="rounded-lg border px-2 py-2 text-center"
            style={{ borderColor: i === 0 ? C.brass : C.line, background: i === 0 ? C.brassBg : "#fff" }}>
            <div className="text-[10px] font-semibold" style={{ color: C.ink2 }}>{L.visit}回目</div>
            <div className="mt-0.5 text-base font-extrabold leading-none tabular-nums" style={{ color: L.rate > 0 ? C.brass : C.ink3 }}>
              {L.rate > 0 ? pctText(L.rate) + " OFF" : "定価"}
            </div>
            <div className="mt-1 text-sm font-bold tabular-nums" style={{ color: C.ink }}>{yen(L.price)}</div>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[10px] leading-snug" style={{ color: C.ink3 }}>
        初回は現実上限 {pctText(g.initCap)} を超えない範囲で算出。以降 1回ごとに約 {Math.round(g.stepDown * 100)}pt ずつ定価へ。
      </p>
    </div>
  );
}

/* ── スタイリストカード ─────────────────────── */
function StylistCard({ s, g, menus, onChange, onRemove }) {
  const r = compute(s, g);
  const vs = VS[r.v.key];
  const [showMenu, setShowMenu] = useState(false);
  const tiers = ["新人", "中堅", "ベテラン"];

  return (
    <div className="rounded-2xl border p-4" style={{ borderColor: C.line, background: C.card }}>
      <div className="flex items-start justify-between gap-3">
        <input value={s.name} onChange={(e) => onChange({ ...s, name: e.target.value })}
          className="min-w-0 flex-1 bg-transparent text-base font-bold outline-none" style={{ color: C.ink }} placeholder="スタイリスト名" />
        <button onClick={onRemove} className="shrink-0 rounded-md p-1.5 hover:opacity-70" style={{ color: C.ink3 }} aria-label="削除">
          <Trash2 size={16} />
        </button>
      </div>

      <div className="mt-2 flex gap-1.5">
        {tiers.map((t) => {
          const on = s.tier === t;
          return (
            <button key={t} onClick={() => onChange({ ...s, tier: t })}
              className="rounded-full px-3 py-1 text-xs font-semibold"
              style={{ background: on ? C.ink : "#fff", color: on ? "#fff" : C.ink2, border: `1px solid ${on ? C.ink : C.line}` }}>
              {t}
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <NumField label="客単価" value={s.price} suffix="円" step={100} onChange={(v) => onChange({ ...s, price: v })} />
        <NumField label="1日の予約枠数" value={s.slotsPerDay} suffix="枠" step={1} onChange={(v) => onChange({ ...s, slotsPerDay: v })} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4">
        <Slider label="今の稼働率" value={s.occupancy} onChange={(v) => onChange({ ...s, occupancy: v })} hint="枠が埋まってる割合。空くほど深く割引が出る" />
        <div className="grid grid-cols-2 gap-4">
          <Slider label="新規リピート率（2回目に来る率）" value={s.firstRepeat} onChange={(v) => onChange({ ...s, firstRepeat: v })} hint="after-careで上げる主戦場" />
          <Slider label="再来率（3回目以降の継続率）" value={s.revisit} onChange={(v) => onChange({ ...s, revisit: v })} hint="ファン化の度合い" />
        </div>
      </div>

      {/* 結果：何%まで／いくらまで */}
      <div className="mt-4 rounded-xl p-3" style={{ background: C.paper }}>
        <div className="flex items-center justify-between">
          <span className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: vs.bg, color: vs.fg }}>{r.v.label}</span>
          <span className="text-[11px]" style={{ color: C.ink3 }}>{r.v.sub}</span>
        </div>

        {r.excluded ? (
          <div className="mt-3 rounded-lg border px-3 py-3 text-center" style={{ borderColor: C.line, background: "#fff" }}>
            <div className="text-sm font-bold" style={{ color: C.exclude }}>クーポン非推奨</div>
            <div className="mt-0.5 text-[11px]" style={{ color: C.ink2 }}>新規はここに流さない。初回から定価 {yen(s.price)} のまま。</div>
          </div>
        ) : (
          <>
            {/* 上限ライン（攻めてよい限界） */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-lg border px-3 py-2.5 text-center" style={{ borderColor: C.line, background: "#fff" }}>
                <div className="text-[10px]" style={{ color: C.ink2 }}>攻めてよい上限</div>
                <div className="text-2xl font-extrabold tabular-nums" style={{ color: C.brass }}>{pctText(r.maxRate)}<span className="text-sm"> OFF</span></div>
                <div className="text-[10px]" style={{ color: C.ink3 }}>これ以上は危険</div>
              </div>
              <div className="rounded-lg border px-3 py-2.5 text-center" style={{ borderColor: C.line, background: "#fff" }}>
                <div className="text-[10px]" style={{ color: C.ink2 }}>お会計の死守ライン</div>
                <div className="text-2xl font-extrabold tabular-nums" style={{ color: C.ink }}>{yen(r.borderPrice)}</div>
                <div className="text-[10px]" style={{ color: C.ink3 }}>これ以上をキープ</div>
              </div>
            </div>

            {/* 初回→2回目→3回目 の現実ラダー（今回の主役） */}
            <LadderRow ladder={r.ladder} listPrice={s.price} g={g} />

            <p className="mt-2.5 text-[11px] leading-snug" style={{ color: C.ink2 }}>
              👉 会計が <b>{yen(r.borderPrice)}</b> を下回ったら出しすぎ。<b>{yen(r.lossLine)}</b> を割ったら施術するだけ赤字。
            </p>
            <BorderBar price={s.price} borderPrice={r.borderPrice} lossLine={r.lossLine} />
          </>
        )}

        {r.lowRepeat && (
          <p className="mt-2 flex items-start gap-1 text-[11px] font-semibold" style={{ color: C.loss }}>
            <AlertTriangle size={13} className="mt-0.5 shrink-0" /> 新規リピート率が低い。割引を深くする前に after-care（来店当日のDMフォロー）で2回目につなげる仕組みが先。
          </p>
        )}
        <p className="mt-2 text-[11px] leading-relaxed" style={{ color: C.ink2 }}>{r.v.reason}</p>

        {/* メニュー別 早見表（初回割引を各料金に適用） */}
        {!r.excluded && (
          <>
            <button onClick={() => setShowMenu((v) => !v)} className="mt-2 flex items-center gap-1 text-[11px] font-semibold" style={{ color: C.brass }}>
              <ChevronDown size={13} style={{ transform: showMenu ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
              メニュー別の初回価格（{pctText(r.ladder[0].rate)} OFFを各料金に適用）
            </button>
            {showMenu && (
              <div className="mt-2 overflow-hidden rounded-lg border" style={{ borderColor: C.line }}>
                {menus.map((m, i) => {
                  const bp = round100(m.price * (1 - r.ladder[0].rate));
                  return (
                    <div key={i} className="flex items-center justify-between px-3 py-2 text-xs" style={{ background: i % 2 ? "#fff" : C.paper }}>
                      <span style={{ color: C.ink2 }}>{m.name}（{yen(m.price)}）</span>
                      <span className="font-bold tabular-nums" style={{ color: C.ink }}>初回 {yen(bp)}</span>
                    </div>
                  );
                })}
                <div className="px-3 py-2 text-[10px] leading-snug" style={{ background: C.warnBg, color: C.warn }}>
                  ⚠ カラー・パーマは薬剤代があるので、割引後の会計が「薬剤代＋技術料の最低ライン」を割らないよう注意。心配なら割引率を5〜10%浅めに。
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ── サマリーStat ───────────────────────────── */
function Stat({ label, value, accent }) {
  return (
    <div>
      <div className="text-[11px]" style={{ color: C.ink3 }}>{label}</div>
      <div className="text-2xl font-extrabold tabular-nums" style={{ color: accent || "#fff" }}>{value}</div>
    </div>
  );
}

/* ── メイン ─────────────────────────────────── */
export default function App() {
  const [meta, setMeta] = useState({ salon: "", date: "2026年7月" });
  const [g, setG] = useState({
    daysPerMonth: 26, cycleMonths: 2.5, varCostRate: 0.1,
    seats: 6, seatTurns: 6,        // 全体席数・1席あたり1日回転
    initCap: 0.20, stepDown: 0.07, // 初回割引の現実上限・1回ごとの引き下げ幅
  });
  const [menus, setMenus] = useState([
    { name: "カット", price: 4000 },
    { name: "カット＋カラー", price: 8000 },
    { name: "カット＋パーマ", price: 9000 },
  ]);
  const [stylists, setStylists] = useState([
    { id: 1, name: "田中(店長)", tier: "ベテラン", price: 4500, slotsPerDay: 8, occupancy: 0.9, firstRepeat: 0.45, revisit: 0.8 },
    { id: 2, name: "佐藤", tier: "中堅", price: 4000, slotsPerDay: 8, occupancy: 0.62, firstRepeat: 0.55, revisit: 0.7 },
    { id: 3, name: "鈴木(新人)", tier: "新人", price: 3500, slotsPerDay: 8, occupancy: 0.35, firstRepeat: 0.35, revisit: 0.65 },
  ]);
  const [showSettings, setShowSettings] = useState(false);
  const [showHow, setShowHow] = useState(false);
  const [toast, setToast] = useState("");
  const [saved, setSaved] = useState([]);
  const [showLoad, setShowLoad] = useState(false);

  const update = (id, ns) => setStylists((a) => a.map((x) => (x.id === id ? ns : x)));
  const remove = (id) => setStylists((a) => a.filter((x) => x.id !== id));
  const add = () => setStylists((a) => [...a, { id: Date.now(), name: "", tier: "中堅", price: 4000, slotsPerDay: 8, occupancy: 0.5, firstRepeat: 0.55, revisit: 0.65 }]);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(""), 1800); };

  /* 保存はブラウザのlocalStorageに（Vercel公開後もそのまま使える）*/
  const refreshSaved = () => {
    try {
      const keys = Object.keys(localStorage).filter((k) => k.startsWith("salon:"));
      setSaved(keys);
    } catch { setSaved([]); }
  };
  useEffect(() => { refreshSaved(); }, []);

  const saveSnapshot = () => {
    const key = `salon:${(meta.salon || "無名").replace(/[\s/\\'"]/g, "_")}|${meta.date.replace(/[\s/\\'"]/g, "_")}`;
    try {
      localStorage.setItem(key, JSON.stringify({ meta, g, menus, stylists }));
      flash("保存しました"); refreshSaved();
    } catch { flash("保存できませんでした"); }
  };
  const loadSnapshot = (key) => {
    try {
      const value = localStorage.getItem(key);
      if (value) {
        const d = JSON.parse(value);
        setMeta(d.meta);
        // 旧データに新フィールドが無い場合の補完
        setG({ seats: 6, seatTurns: 6, initCap: 0.20, stepDown: 0.07, ...d.g });
        setMenus(d.menus);
        setStylists(d.stylists.map((x, i) => ({ ...x, id: x.id || Date.now() + i })));
        flash("読み込みました"); setShowLoad(false);
      }
    } catch { flash("読み込めませんでした"); }
  };
  const deleteSnapshot = (key) => {
    try { localStorage.removeItem(key); refreshSaved(); flash("削除しました"); }
    catch { flash("削除できませんでした"); }
  };

  /* スプレッドシート用コピー（TSV） */
  const copyForSheet = () => {
    const head = ["サロン名", "計算日", "全体席数", "スタイリスト", "区分", "客単価", "予約枠/日", "稼働率", "新規リピート率", "再来率",
      "攻め上限", "死守ライン", "赤字ライン",
      "初回率", "初回価格", "2回目率", "2回目価格", "3回目率", "3回目価格",
      "判定", "月の空き枠", "想定増収/月"];
    const rows = stylists.map((s) => {
      const r = compute(s, g);
      const L = r.ladder;
      const pr = (x) => (x.rate > 0 ? Math.round(x.rate * 100) + "%" : "定価");
      return [meta.salon, meta.date, g.seats, s.name, s.tier, s.price, s.slotsPerDay,
        Math.round(s.occupancy * 100) + "%", Math.round(s.firstRepeat * 100) + "%", Math.round(s.revisit * 100) + "%",
        Math.round(r.maxRate * 100) + "%", r.excluded ? "—" : r.borderPrice, r.lossLine,
        pr(L[0]), L[0].price, pr(L[1]), L[1].price, pr(L[2]), L[2].price,
        r.v.label, Math.round(r.emptyPerMonth), r.excluded ? 0 : Math.round(r.uplift)].join("\t");
    });
    const tsv = [head.join("\t"), ...rows].join("\n");
    try {
      navigator.clipboard.writeText(tsv);
      flash("コピー完了！スプシに貼り付け");
    } catch { flash("コピーできませんでした"); }
  };

  const results = stylists.map((s) => compute(s, g));
  const totalEmpty = results.reduce((t, r) => t + r.emptyPerMonth, 0);
  const totalUplift = results.reduce((t, r) => t + (r.excluded ? 0 : r.uplift), 0);
  const targets = stylists.filter((s, i) => results[i].v.key === "top" || results[i].v.key === "go");

  // 席数ベースのキャパシティ
  const seatCap = Math.max(0, g.seats) * Math.max(0, g.seatTurns) * g.daysPerMonth;
  const usedSlots = stylists.reduce((t, s) => t + s.slotsPerDay * s.occupancy, 0) * g.daysPerMonth;
  const seatUtil = seatCap > 0 ? usedSlots / seatCap : 0;

  return (
    <div className="min-h-screen w-full px-4 py-6" style={{ background: C.paper }}>
      <div className="mx-auto max-w-md">
        {/* ヘッダー */}
        <div className="mb-4 flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: C.ink }}>
            <Scissors size={18} color="#fff" />
          </div>
          <div>
            <div className="text-[11px] font-semibold tracking-widest" style={{ color: C.brass }}>STORK CONSULTING</div>
            <h1 className="text-lg font-extrabold leading-tight" style={{ color: C.ink }}>新規クーポン按分エンジン</h1>
          </div>
        </div>

        {/* サロン名・日付 */}
        <div className="mb-3 grid grid-cols-2 gap-3 rounded-xl border p-3" style={{ borderColor: C.line, background: "#fff" }}>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium" style={{ color: C.ink2 }}>サロン名</span>
            <input value={meta.salon} onChange={(e) => setMeta({ ...meta, salon: e.target.value })}
              placeholder="例）Aサロン" className="rounded-lg border px-2.5 py-1.5 text-sm font-semibold outline-none" style={{ borderColor: C.line, color: C.ink }} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium" style={{ color: C.ink2 }}>計算日</span>
            <input value={meta.date} onChange={(e) => setMeta({ ...meta, date: e.target.value })}
              placeholder="例）2026年7月" className="rounded-lg border px-2.5 py-1.5 text-sm font-semibold outline-none" style={{ borderColor: C.line, color: C.ink }} />
          </label>
        </div>

        {/* 考え方 */}
        <button onClick={() => setShowHow((v) => !v)} className="mb-3 flex w-full items-center justify-between rounded-xl border px-3 py-2.5" style={{ borderColor: C.line, background: "#fff" }}>
          <span className="flex items-center gap-2 text-xs font-semibold" style={{ color: C.ink2 }}><Info size={14} /> 結果の見方</span>
          <ChevronDown size={16} color={C.ink3} style={{ transform: showHow ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
        </button>
        {showHow && (
          <div className="mb-4 rounded-xl border p-4 text-xs leading-relaxed" style={{ borderColor: C.line, background: "#fff", color: C.ink2 }}>
            <p className="mb-2"><b style={{ color: C.ink }}>攻めてよい上限</b>：その人に出していい割引の限界。空き具合とリピート率（新規リピート×再来率＝LTV）から算出。</p>
            <p className="mb-2"><b style={{ color: C.ink }}>おすすめ設計（初回→2回目→3回目）</b>：初回は現実上限（既定20%）と上限の小さい方。以降は1回ごとに定価へ戻す。実際にHPBへ登録する数字はここ。</p>
            <p className="mb-2"><b style={{ color: C.ink }}>死守ライン／赤字ライン</b>：会計がこれを下回ったら出しすぎ／施術するだけ損。</p>
            <p><b style={{ color: C.ink }}>除外</b>：満席や高リピートの看板。新規を流さず定価で守る。</p>
          </div>
        )}

        {/* 共通設定 */}
        <button onClick={() => setShowSettings((v) => !v)} className="mb-3 flex w-full items-center justify-between rounded-xl border px-3 py-2.5" style={{ borderColor: C.line, background: "#fff" }}>
          <span className="text-xs font-semibold" style={{ color: C.ink2 }}>共通設定（席数・割引設計・変動費率・メニュー）</span>
          <ChevronDown size={16} color={C.ink3} style={{ transform: showSettings ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
        </button>
        {showSettings && (
          <div className="mb-4 rounded-xl border p-4" style={{ borderColor: C.line, background: "#fff" }}>
            {/* サロン規模 */}
            <div className="mb-1 text-[10px] font-semibold" style={{ color: C.ink2 }}>サロン規模</div>
            <div className="grid grid-cols-3 gap-3">
              <NumField label="全体席数" value={g.seats} suffix="席" step={1} onChange={(v) => setG({ ...g, seats: v })} />
              <NumField label="1席の回転/日" value={g.seatTurns} suffix="回" step={1} onChange={(v) => setG({ ...g, seatTurns: v })} />
              <NumField label="営業日/月" value={g.daysPerMonth} suffix="日" step={1} onChange={(v) => setG({ ...g, daysPerMonth: v })} />
            </div>
            <div className="mt-2 text-[10px]" style={{ color: C.ink3 }}>
              席キャパ {Math.round(seatCap).toLocaleString()}枠/月（席数×回転×営業日）。現状の席稼働は約 {Math.round(seatUtil * 100)}%。
            </div>

            {/* 割引設計 */}
            <div className="mt-4 border-t pt-3" style={{ borderColor: C.line }}>
              <div className="mb-2 text-[10px] font-semibold" style={{ color: C.ink2 }}>割引設計</div>
              <div className="grid grid-cols-2 gap-4">
                <Slider label="初回割引の現実上限" value={g.initCap} max={40} onChange={(v) => setG({ ...g, initCap: v })} hint="HPBの現実ラインは20%前後" />
                <Slider label="1回ごとの引き下げ幅" value={g.stepDown} max={20} onChange={(v) => setG({ ...g, stepDown: v })} hint="大きいほど早く定価に戻る" />
              </div>
            </div>

            {/* 採算 */}
            <div className="mt-4 border-t pt-3" style={{ borderColor: C.line }}>
              <div className="mb-2 text-[10px] font-semibold" style={{ color: C.ink2 }}>採算・周期</div>
              <div className="grid grid-cols-2 gap-3">
                <NumField label="来店周期" value={g.cycleMonths} suffix="月" step={0.5} onChange={(v) => setG({ ...g, cycleMonths: v })} />
                <NumField label="変動費率" value={Math.round(g.varCostRate * 100)} suffix="%" step={1} onChange={(v) => setG({ ...g, varCostRate: v / 100 })} />
              </div>
              <div className="mt-2 text-[10px]" style={{ color: C.ink3 }}>変動費率＝客単価のうち薬剤・消耗品のモノ代。メンズのカット中心なら5〜10%目安。</div>
            </div>

            {/* メニュー */}
            <div className="mt-4 border-t pt-3" style={{ borderColor: C.line }}>
              <div className="mb-2 text-[10px] font-semibold" style={{ color: C.ink2 }}>メニュー料金（初回価格の早見表に使用）</div>
              {menus.map((m, i) => (
                <div key={i} className="mb-2 grid grid-cols-2 gap-2">
                  <input value={m.name} onChange={(e) => setMenus(menus.map((x, j) => j === i ? { ...x, name: e.target.value } : x))}
                    className="rounded-lg border px-2.5 py-1.5 text-xs outline-none" style={{ borderColor: C.line, color: C.ink }} />
                  <div className="flex items-center rounded-lg border" style={{ borderColor: C.line }}>
                    <input type="number" value={m.price} step={100} onChange={(e) => setMenus(menus.map((x, j) => j === i ? { ...x, price: Number(e.target.value) } : x))}
                      className="w-full bg-transparent px-2.5 py-1.5 text-xs font-semibold outline-none" style={{ color: C.ink }} />
                    <span className="pr-2 text-[10px]" style={{ color: C.ink3 }}>円</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* サマリー */}
        <div className="mb-5 rounded-2xl p-4 text-white" style={{ background: C.ink }}>
          <div className="text-[11px] font-semibold" style={{ color: C.brass }}>{meta.salon || "サロン"}　{meta.date}</div>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <Stat label="月の空き枠 合計" value={`${Math.round(totalEmpty)}枠`} />
            <Stat label="新規で埋めた時の増収/月" value={`+${yen(totalUplift)}`} accent="#7ee2a0" />
          </div>
          <div className="mt-3 border-t pt-2.5 text-[11px]" style={{ borderColor: "#3a3531", color: C.ink3 }}>
            <span>全体 {g.seats}席</span>　<span>席キャパ {Math.round(seatCap).toLocaleString()}枠/月</span>　<span>席稼働 約{Math.round(seatUtil * 100)}%</span>
          </div>
          {targets.length > 0 && (
            <div className="mt-2.5 text-[11px]" style={{ color: C.ink3 }}>
              <span>新規の投下先：</span> <span className="font-semibold text-white">{targets.map((s) => s.name || "無名").join("・")}</span>
            </div>
          )}
        </div>

        {/* カード */}
        <div className="flex flex-col gap-4">
          {stylists.map((s) => (
            <StylistCard key={s.id} s={s} g={g} menus={menus} onChange={(ns) => update(s.id, ns)} onRemove={() => remove(s.id)} />
          ))}
        </div>

        <button onClick={add} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed py-3 text-sm font-semibold" style={{ borderColor: C.line, color: C.ink2, background: "#fff" }}>
          <Plus size={16} /> スタイリストを追加
        </button>

        {/* アクション：保存・読込・スプシ書き出し */}
        <div className="mt-5 grid grid-cols-3 gap-2">
          <button onClick={saveSnapshot} className="flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold" style={{ borderColor: C.line, background: "#fff", color: C.ink }}>
            <Save size={14} /> 保存
          </button>
          <button onClick={() => { setShowLoad((v) => !v); refreshSaved(); }} className="flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold" style={{ borderColor: C.line, background: "#fff", color: C.ink }}>
            <FolderOpen size={14} /> 読込
          </button>
          <button onClick={copyForSheet} className="flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-white" style={{ background: C.brass }}>
            <Copy size={14} /> スプシへ
          </button>
        </div>

        {showLoad && (
          <div className="mt-2 rounded-xl border p-2" style={{ borderColor: C.line, background: "#fff" }}>
            {saved.length === 0 ? (
              <div className="px-2 py-3 text-center text-xs" style={{ color: C.ink3 }}>保存済みのデータはまだありません</div>
            ) : (
              saved.map((k) => {
                const label = k.replace("salon:", "").replace("|", "　");
                return (
                  <div key={k} className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs" style={{ color: C.ink }}>
                    <button onClick={() => loadSnapshot(k)} className="flex min-w-0 flex-1 items-center gap-2 text-left hover:opacity-70">
                      <FolderOpen size={13} color={C.ink3} />
                      <span className="truncate font-semibold">{label}</span>
                    </button>
                    <button onClick={() => deleteSnapshot(k)} className="shrink-0 rounded-md p-1 hover:opacity-70" style={{ color: C.ink3 }} aria-label="削除">
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        <p className="mt-4 text-center text-[10px] leading-relaxed" style={{ color: C.ink3 }}>
          「スプシへ」で全スタイリストの初回〜3回目の割引・価格がコピーされ、Googleスプレッドシートや Numbers にそのまま貼れます。サロン名・日付つきなので、貼り重ねれば記録になります。
        </p>
      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white shadow-lg" style={{ background: C.ink }}>
          <Check size={15} color="#7ee2a0" /> {toast}
        </div>
      )}
    </div>
  );
}
