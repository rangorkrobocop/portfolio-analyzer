"use client";

import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import {
  KNOWN_LTBH,
  parseCSV,
  saveState,
  loadState,
  clearState,
  type Position,
  type BucketType,
  type AppState,
} from "./data";

/* ═══════ HELPERS ═══════ */
function fmt(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return "$" + Math.round(v).toLocaleString("en-US");
}
function fmtCompact(v: number): string {
  if (v >= 1_000_000) return "$" + (v / 1_000_000).toFixed(1) + "M";
  if (v >= 1_000) return "$" + (v / 1_000).toFixed(1) + "K";
  return "$" + Math.round(v).toLocaleString("en-US");
}
function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

/* ═══════ ICONS ═══════ */
const UploadIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </svg>
);
const DownloadIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
    <polyline points="7 16 12 21 17 16" />
    <line x1="12" y1="21" x2="12" y2="9" />
  </svg>
);
const UploadBigIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </svg>
);
const TrashIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
  </svg>
);

type FilterType = "all" | "ltbh" | "ltbs" | "spec" | "unset" | "new";
type SortType = "value-desc" | "value-asc" | "gl-desc" | "gl-asc" | "alpha" | "cb-desc";

/* ═══════ MAIN COMPONENT ═══════ */
export default function Home() {
  /* ── Core state ── */
  const [positions, setPositions] = useState<Position[]>([]);
  const [buckets, setBuckets] = useState<Record<string, BucketType | null>>({});
  const [uploadedAt, setUploadedAt] = useState<string | null>(null);
  const [uploadFilename, setUploadFilename] = useState<string | null>(null);
  const [newSymbols, setNewSymbols] = useState<Set<string>>(new Set());
  const [hydrated, setHydrated] = useState(false);

  /* ── UI state ── */
  const [activeFilter, setActiveFilter] = useState<FilterType>("all");
  const [searchQ, setSearchQ] = useState("");
  const [sortBy, setSortBy] = useState<SortType>("value-desc");
  const [dragOver, setDragOver] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: string; key: number } | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const stateFileRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── Hydrate from localStorage ── */
  useEffect(() => {
    const saved = loadState();
    if (saved && saved.positions.length > 0) {
      setPositions(saved.positions);
      setBuckets(saved.buckets);
      setUploadedAt(saved.uploadedAt);
      setUploadFilename(saved.uploadFilename);
    }
    setHydrated(true);
  }, []);

  /* ── Persist to localStorage ── */
  useEffect(() => {
    if (!hydrated) return;
    if (positions.length > 0) {
      saveState({ positions, buckets, uploadedAt, uploadFilename });
    }
  }, [positions, buckets, uploadedAt, uploadFilename, hydrated]);

  /* ── Toast ── */
  const showToast = useCallback((msg: string, type = "") => {
    setToast({ msg, type, key: Date.now() });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  /* ═══════ CSV PROCESSING ═══════ */
  const processCSV = useCallback(
    (text: string, filename: string) => {
      const parsed = parseCSV(text);
      if (!parsed) {
        showToast("Could not parse CSV — check the format", "red");
        return;
      }

      const existingSyms = new Set(positions.map((p) => p.sym));
      const incomingSyms = new Set(parsed.map((p) => p.sym));
      const added = parsed.filter((p) => !existingSyms.has(p.sym)).map((p) => p.sym);
      const removed = [...existingSyms].filter((s) => !incomingSyms.has(s));

      setNewSymbols((prev) => {
        const next = new Set(prev);
        added.forEach((s) => next.add(s));
        // clear new flags for symbols that were previously new and are still present
        return next;
      });

      setBuckets((prev) => {
        const next = { ...prev };
        removed.forEach((s) => delete next[s]);
        parsed.forEach((p) => {
          if (!(p.sym in next)) {
            next[p.sym] = KNOWN_LTBH.has(p.sym) ? "ltbh" : null;
          }
        });
        return next;
      });

      setPositions(parsed);
      setUploadedAt(new Date().toISOString());
      setUploadFilename(filename);

      const parts = [`${parsed.length} positions loaded`];
      if (added.length) parts.push(`+${added.length} new`);
      if (removed.length) parts.push(`−${removed.length} removed`);
      showToast(parts.join(" · "), "green");
    },
    [positions, showToast]
  );

  const handleFile = useCallback(
    (file: File) => {
      if (!file.name.endsWith(".csv")) {
        showToast("Please upload a .csv file", "red");
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => processCSV(e.target?.result as string, file.name);
      reader.readAsText(file);
    },
    [processCSV, showToast]
  );

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
      e.target.value = "";
    },
    [handleFile]
  );

  /* ── Drag & drop ── */
  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);
  const onDragLeave = useCallback(() => setDragOver(false), []);
  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  /* ═══════ STATE IMPORT / EXPORT ═══════ */
  const handleStateFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const data = JSON.parse(ev.target?.result as string);
          if (!data.ltbh && !data.ltbs && !data.spec) throw new Error();
          const newState: Record<string, BucketType | null> = {};
          (["ltbh", "ltbs", "spec"] as BucketType[]).forEach((b) =>
            (data[b] || []).forEach((s: string) => { newState[s] = b; })
          );
          (data.unassigned || []).forEach((s: string) => { newState[s] = null; });
          setBuckets((prev) => {
            const next = { ...prev };
            positions.forEach((p) => {
              if (p.sym in newState) next[p.sym] = newState[p.sym];
            });
            return next;
          });
          showToast(`Bucket state loaded`, "green");
        } catch {
          showToast("Invalid state file", "red");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    },
    [positions, showToast]
  );

  const exportState = useCallback(() => {
    const result: Record<string, string[]> & { _meta?: { exportedAt: string; total: number } } = {
      ltbh: [], ltbs: [], spec: [], unassigned: [],
    };
    positions.forEach((p) => {
      const b = buckets[p.sym];
      (b ? result[b] : result.unassigned).push(p.sym);
    });
    result._meta = { exportedAt: new Date().toISOString(), total: positions.length };
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `portfolio_state_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast("State exported", "green");
  }, [positions, buckets, showToast]);

  const handleReset = useCallback(() => {
    if (!confirm("Clear all data? This removes positions and bucket assignments.")) return;
    setPositions([]);
    setBuckets({});
    setUploadedAt(null);
    setUploadFilename(null);
    setNewSymbols(new Set());
    setActiveFilter("all");
    setSearchQ("");
    clearState();
    showToast("Data cleared", "red");
  }, [showToast]);

  /* ═══════ BUCKET ACTIONS ═══════ */
  const setBucket = useCallback((sym: string, bucket: BucketType) => {
    setBuckets((prev) => ({
      ...prev,
      [sym]: prev[sym] === bucket ? null : bucket,
    }));
  }, []);

  /* ═══════ COMPUTED ═══════ */
  const counts = useMemo(() => {
    const c = { ltbh: 0, ltbs: 0, spec: 0, unset: 0 };
    positions.forEach((p) => {
      const b = buckets[p.sym];
      if (b) c[b]++;
      else c.unset++;
    });
    return c;
  }, [positions, buckets]);

  const values = useMemo(() => {
    const v = { ltbh: 0, ltbs: 0, spec: 0, total: 0, todayTotal: 0 };
    const over = { ltbs: 0, spec: 0 };
    positions.forEach((p) => {
      v.total += p.val || 0;
      v.todayTotal += p.todayGl || 0;
      const b = buckets[p.sym];
      if (!b) return;
      v[b] += p.val || 0;
      if (b === "ltbs" && p.cb && p.cb > 500) over.ltbs++;
      if (b === "spec" && p.cb && p.cb > 250) over.spec++;
    });
    return { v, over };
  }, [positions, buckets]);

  const filtered = useMemo(() => {
    const q = searchQ.toLowerCase();
    let result = positions.filter((p) => {
      const b = buckets[p.sym] || "unset";
      const isNew = newSymbols.has(p.sym);
      const mf =
        activeFilter === "all" ||
        (activeFilter === "new" && isNew) ||
        (activeFilter === "unset" && !buckets[p.sym]) ||
        activeFilter === b;
      const ms =
        !q ||
        p.sym.toLowerCase().includes(q) ||
        (p.desc || "").toLowerCase().includes(q);
      return mf && ms;
    });

    // Sort
    result = [...result].sort((a, b) => {
      switch (sortBy) {
        case "value-desc": return (b.val ?? 0) - (a.val ?? 0);
        case "value-asc": return (a.val ?? 0) - (b.val ?? 0);
        case "gl-desc": return (b.gl ?? 0) - (a.gl ?? 0);
        case "gl-asc": return (a.gl ?? 0) - (b.gl ?? 0);
        case "cb-desc": return (b.cb ?? 0) - (a.cb ?? 0);
        case "alpha": return a.sym.localeCompare(b.sym);
        default: return 0;
      }
    });

    return result;
  }, [positions, buckets, activeFilter, searchQ, newSymbols, sortBy]);

  const filters: { label: string; value: FilterType }[] = [
    { label: "All", value: "all" },
    { label: "LTBH", value: "ltbh" },
    { label: "LTBS", value: "ltbs" },
    { label: "SPEC", value: "spec" },
    { label: "Unset", value: "unset" },
    { label: "New ✦", value: "new" },
  ];

  /* ═══════ PREVENT FLASH ═══════ */
  if (!hydrated) return null;

  const hasData = positions.length > 0;

  /* ═══════════════════════════════════════════════
     ONBOARDING SCREEN (no data)
     ═══════════════════════════════════════════════ */
  if (!hasData) {
    return (
      <>
        {toast && (
          <div key={toast.key} className={`toast show ${toast.type}`}>{toast.msg}</div>
        )}
        <div className="onboarding">
          <div className="onboarding-logo">
            Portfolio Classifier <em>— v2</em>
          </div>
          <div className="onboarding-sub">
            Upload your Fidelity portfolio CSV to classify positions into buckets
          </div>

          <div
            className={`dropzone ${dragOver ? "drag-over" : ""}`}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onClick={() => fileRef.current?.click()}
          >
            <div className="dropzone-icon">
              <UploadBigIcon />
            </div>
            <div className="dropzone-text">
              Drop your <strong>Fidelity CSV</strong> here
              <br />
              or click to browse
            </div>
            <div className="dropzone-hint">
              Fidelity → Positions → Download (CSV)
            </div>
          </div>

          <div className="onboarding-footer">
            <button
              className="onboarding-btn accent"
              onClick={() => stateFileRef.current?.click()}
            >
              <UploadIcon /> Import saved state
            </button>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".csv"
            style={{ display: "none" }}
            onChange={handleFileInput}
          />
          <input
            ref={stateFileRef}
            type="file"
            accept=".json"
            style={{ display: "none" }}
            onChange={handleStateFile}
          />
        </div>
      </>
    );
  }

  /* ═══════════════════════════════════════════════
     APP SHELL (data loaded)
     ═══════════════════════════════════════════════ */
  return (
    <div className="app-container">
      {/* Toast */}
      {toast && (
        <div key={toast.key} className={`toast show ${toast.type}`}>{toast.msg}</div>
      )}

      {/* ── Navbar ── */}
      <nav className="navbar">
        <div className="nav-brand">
          Portfolio Classifier
        </div>

        <div className="nav-meta">
          {uploadFilename && (
            <>
              <span className="nav-meta-item">
                <strong>{uploadFilename}</strong>
              </span>
              <span className="nav-dot" />
            </>
          )}
          {uploadedAt && (
            <span className="nav-meta-item">
              uploaded {timeAgo(uploadedAt)}
            </span>
          )}
          <span className="nav-dot" />
          <span className="nav-meta-item">
            <strong>{positions.length}</strong> positions
          </span>
        </div>

        <div className="nav-actions">
          <button className="nav-btn purple" onClick={() => fileRef.current?.click()}>
            <UploadIcon /> Update CSV
          </button>
          <button className="nav-btn" onClick={() => stateFileRef.current?.click()}>
            <UploadIcon /> Import state
          </button>
          <button className="nav-btn green" onClick={exportState}>
            <DownloadIcon /> Export
          </button>
          <button className="nav-btn danger" onClick={handleReset}>
            <TrashIcon />
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".csv"
          style={{ display: "none" }}
          onChange={handleFileInput}
        />
        <input
          ref={stateFileRef}
          type="file"
          accept=".json"
          style={{ display: "none" }}
          onChange={handleStateFile}
        />
      </nav>

      {/* ── Stats strip ── */}
      <div className="stats-strip">
        <div className="stat-group">
          <div className="stat-card">
            <span className="stat-label">Total value</span>
            <span className="stat-val">{fmtCompact(values.v.total)}</span>
            <span className={`stat-sub ${values.v.todayTotal >= 0 ? "" : ""}`} style={{ color: values.v.todayTotal >= 0 ? "var(--pos)" : "var(--neg)" }}>
              {values.v.todayTotal >= 0 ? "+" : ""}{fmt(values.v.todayTotal)} today
            </span>
          </div>
        </div>

        <div className="stat-group">
          <div className="bucket-pills">
            <div className="bpill ltbh">
              <span className="bpill-label">LTBH</span>
              <span className="bpill-count">{counts.ltbh}<small> / 50</small></span>
              <div className="bpill-prog">
                <div className="bpill-prog-fill" style={{ background: "var(--ltbh)", width: `${Math.min(100, (counts.ltbh / 50) * 100)}%` }} />
              </div>
            </div>
            <div className="bpill ltbs">
              <span className="bpill-label">LTBS</span>
              <span className="bpill-count">{counts.ltbs}<small> / 50</small></span>
              <div className="bpill-prog">
                <div className="bpill-prog-fill" style={{ background: "var(--ltbs)", width: `${Math.min(100, (counts.ltbs / 50) * 100)}%` }} />
              </div>
            </div>
            <div className="bpill spec">
              <span className="bpill-label">SPEC</span>
              <span className="bpill-count">{counts.spec}<small> / 100</small></span>
              <div className="bpill-prog">
                <div className="bpill-prog-fill" style={{ background: "var(--spec)", width: `${Math.min(100, (counts.spec / 100) * 100)}%` }} />
              </div>
            </div>
            <div className="pill-unset">
              <strong>{counts.unset}</strong> unset
            </div>
          </div>
        </div>

        <div className="stat-group">
          <div className="stat-card">
            <span className="stat-label">LTBH value</span>
            <span className="stat-val ltbh">{fmtCompact(values.v.ltbh)}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">LTBS value</span>
            <span className="stat-val ltbs">{fmtCompact(values.v.ltbs)}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">SPEC value</span>
            <span className="stat-val spec">{fmtCompact(values.v.spec)}</span>
          </div>
        </div>
      </div>

      {/* ── Toolbar ── */}
      <div className="toolbar">
        <div className="filter-group">
          {filters.map((f) => (
            <button
              key={f.value}
              className={`filter-btn ${activeFilter === f.value ? "active" : ""}`}
              data-filter={f.value}
              onClick={() => setActiveFilter(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="search-wrap">
          <span className="search-icon">⌕</span>
          <input
            type="text"
            placeholder="search…"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
          />
        </div>

        <select
          className="sort-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortType)}
        >
          <option value="value-desc">Value ↓</option>
          <option value="value-asc">Value ↑</option>
          <option value="gl-desc">G/L % ↓</option>
          <option value="gl-asc">G/L % ↑</option>
          <option value="cb-desc">Cost basis ↓</option>
          <option value="alpha">A → Z</option>
        </select>

        <div className="toolbar-right">
          <span style={{ fontSize: "0.55rem", color: "var(--muted2)" }}>
            {filtered.length} of {positions.length}
          </span>
        </div>
      </div>

      {/* ── Drag overlay for re-upload ── */}
      {dragOver && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 100,
            background: "rgba(11,12,14,0.85)",
            display: "flex", alignItems: "center", justifyContent: "center",
            backdropFilter: "blur(8px)",
          }}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <div className="dropzone drag-over" style={{ pointerEvents: "none" }}>
            <div className="dropzone-icon"><UploadBigIcon /></div>
            <div className="dropzone-text">Drop updated CSV to refresh positions</div>
          </div>
        </div>
      )}

      {/* ── Card Grid ── */}
      <div
        className="grid-container"
        onDragOver={onDragOver}
      >
        {filtered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">⊘</div>
            <div className="empty-state-text">no positions match</div>
          </div>
        ) : (
          filtered.map((p, i) => {
            const b = buckets[p.sym];
            const isNew = newSymbols.has(p.sym);
            const glClass = p.gl === null ? "" : p.gl >= 0 ? "pos" : "neg";
            const glStr = p.gl === null ? "—" : (p.gl >= 0 ? "+" : "") + p.gl.toFixed(1) + "%";
            const todayStr = p.todayGl === null ? "" : (p.todayGl >= 0 ? "+" : "") + fmt(p.todayGl);

            const showLtbsCap = b === "ltbs" && p.cb && p.cb > 500;
            const showSpecCap = b === "spec" && p.cb && p.cb > 250;

            return (
              <div
                key={p.sym}
                className={`card ${b ?? ""}`}
                style={{ animationDelay: `${Math.min(i * 15, 300)}ms` }}
              >
                <div className="card-header">
                  <span className="sym">{p.sym}</span>
                  <div className="badges">
                    {isNew && <span className="badge badge-new">NEW</span>}
                    {b && <span className={`badge badge-bucket badge-${b}`}>{b.toUpperCase()}</span>}
                  </div>
                </div>
                {p.desc && <div className="card-desc" title={p.desc}>{p.desc}</div>}
                <div className="card-nums">
                  <div className="num-item">
                    <span className="num-label">Value</span>
                    <span className="num-val">{fmt(p.val)}</span>
                  </div>
                  <div className="num-item">
                    <span className="num-label">Cost basis</span>
                    <span className="num-val">{fmt(p.cb)}</span>
                  </div>
                  <div className="num-item">
                    <span className="num-label">Total G/L</span>
                    <span className={`num-val ${glClass}`}>{glStr}</span>
                  </div>
                  <div className="num-item">
                    <span className="num-label">Today</span>
                    <span className={`num-val ${p.todayGl === null ? "" : p.todayGl >= 0 ? "pos" : "neg"}`}>
                      {todayStr || "—"}
                    </span>
                  </div>
                </div>
                <div className="bucket-btns">
                  <button className="bucket-btn ltbh-btn" onClick={() => setBucket(p.sym, "ltbh")}>LTBH</button>
                  <button className="bucket-btn ltbs-btn" onClick={() => setBucket(p.sym, "ltbs")}>LTBS</button>
                  <button className="bucket-btn spec-btn" onClick={() => setBucket(p.sym, "spec")}>SPEC</button>
                  {b && <button className="bucket-btn clear-btn" onClick={() => setBucket(p.sym, b)}>✕</button>}
                </div>
                {showLtbsCap && <div className="cap-warn ltbs-warn">⚠ CB {fmt(p.cb)} exceeds $500 cap</div>}
                {showSpecCap && <div className="cap-warn spec-warn">⚠ CB {fmt(p.cb)} exceeds $250 cap</div>}
              </div>
            );
          })
        )}
      </div>

      {/* ── Summary bar ── */}
      <div className="summary-bar">
        <div className="sum-item">
          <span className="sum-label">LTBH</span>
          <span className="sum-val ltbh">{fmtCompact(values.v.ltbh)}</span>
        </div>
        <div className="sum-item">
          <span className="sum-label">LTBS</span>
          <span className="sum-val ltbs">{fmtCompact(values.v.ltbs)}</span>
        </div>
        <div className="sum-item">
          <span className="sum-label">SPEC</span>
          <span className="sum-val spec">{fmtCompact(values.v.spec)}</span>
        </div>
        <div className="sum-item">
          <span className="sum-label">LTBS CB cap</span>
          <span className={`sum-val ${values.over.ltbs > 0 ? "warn" : "ok"}`}>
            {values.over.ltbs > 0 ? `${values.over.ltbs} over $500` : "✓ ok"}
          </span>
        </div>
        <div className="sum-item">
          <span className="sum-label">SPEC CB cap</span>
          <span className={`sum-val ${values.over.spec > 0 ? "warn" : "ok"}`}>
            {values.over.spec > 0 ? `${values.over.spec} over $250` : "✓ ok"}
          </span>
        </div>
      </div>
    </div>
  );
}
