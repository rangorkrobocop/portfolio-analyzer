export interface Position {
  sym: string;
  desc: string;
  qty: number | null;
  lastPrice: number | null;
  val: number | null;
  cb: number | null;
  avgCb: number | null;
  gl: number | null;
  glDollar: number | null;
  todayGl: number | null;
  todayGlPct: number | null;
  pctOfAccount: number | null;
}

export type BucketType = 'ltbh' | 'ltbs' | 'spec';

export interface AppState {
  positions: Position[];
  buckets: Record<string, BucketType | null>;
  uploadedAt: string | null;
  uploadFilename: string | null;
}

export const CORE_SYMS = new Set(['SGOV', 'VTI', 'VXUS', 'RSP', 'AVUV', 'RAAX', 'SPAXX']);

export const KNOWN_LTBH = new Set([
  'DNA', 'SOPH', 'QSI', 'NTLA', 'BEAM', 'SWKS', 'OUST', 'CRBU', 'TEM', 'PRQR',
  'JMIA', 'HIMS', 'MXCT', 'CLPT', 'QS', 'AUR', 'PCT', 'SERV', 'HNST', 'HUMA',
  'PRME', 'INFQ', 'IONQ', 'XMTR', 'ALRM', 'FLNC', 'LMND', 'RPID', 'PRVA',
  'WBTN', 'OWLT', 'OM', 'CRSP',
]);

const STORAGE_KEY = 'portfolio-classifier-state';

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch { /* quota exceeded, silently fail */ }
}

export function loadState(): AppState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AppState;
  } catch {
    return null;
  }
}

export function clearState(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function parseCSV(text: string): Position[] | null {
  const lines = text.trim().split(/\r?\n/);
  let headerIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('Symbol') && lines[i].includes('Current Value')) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) return null;

  function parseRow(line: string): string[] {
    const fields: string[] = [];
    let cur = '';
    let inQ = false;
    for (const c of line) {
      if (c === '"') inQ = !inQ;
      else if (c === ',' && !inQ) { fields.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    fields.push(cur.trim());
    return fields;
  }

  const headers = parseRow(lines[headerIdx]).map((h) => h.replace(/^\uFEFF/, '').trim());
  const idx = (h: string) => headers.indexOf(h);
  const iSym = idx('Symbol'), iDesc = idx('Description'), iQty = idx('Quantity');
  const iLast = idx('Last Price'), iVal = idx('Current Value');
  const iCB = idx('Cost Basis Total'), iAvgCB = idx('Average Cost Basis');
  const iGL = idx("Total Gain/Loss Percent"), iGLD = idx("Total Gain/Loss Dollar");
  const iTodayGL = idx("Today's Gain/Loss Dollar"), iTodayGLP = idx("Today's Gain/Loss Percent");
  const iPct = idx('Percent Of Account');

  function pm(s: string | undefined): number | null {
    if (!s) return null;
    const n = parseFloat(s.replace(/[$,+%]/g, ''));
    return isNaN(n) ? null : n;
  }

  const results: Position[] = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('"')) break;
    const f = parseRow(line);
    const sym = (f[iSym] || '').replace(/\*+$/, '').trim();
    if (!sym || CORE_SYMS.has(sym) || sym.toLowerCase().includes('activity') || sym === 'Pending activity') continue;
    const desc = (f[iDesc] || '').trim();
    if (desc.includes('MONEY MARKET') || desc.includes('HELD IN MONEY MARKET')) continue;
    results.push({
      sym, desc,
      qty: pm(f[iQty]),
      lastPrice: pm(f[iLast]),
      val: pm(f[iVal]) !== null ? Math.round(pm(f[iVal])! * 100) / 100 : null,
      cb: pm(f[iCB]) !== null ? Math.round(pm(f[iCB])! * 100) / 100 : null,
      avgCb: pm(f[iAvgCB]) !== null ? Math.round(pm(f[iAvgCB])! * 100) / 100 : null,
      gl: pm(f[iGL]) !== null ? Math.round(pm(f[iGL])! * 100) / 100 : null,
      glDollar: pm(f[iGLD]) !== null ? Math.round(pm(f[iGLD])! * 100) / 100 : null,
      todayGl: pm(f[iTodayGL]) !== null ? Math.round(pm(f[iTodayGL])! * 100) / 100 : null,
      todayGlPct: pm(f[iTodayGLP]) !== null ? Math.round(pm(f[iTodayGLP])! * 100) / 100 : null,
      pctOfAccount: pm(f[iPct]) !== null ? Math.round(pm(f[iPct])! * 100) / 100 : null,
    });
  }
  return results.length > 0 ? results : null;
}
