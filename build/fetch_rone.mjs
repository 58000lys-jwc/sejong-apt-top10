// 한국부동산원 R-ONE 상업용부동산 임대동향조사 → raw/rone.json
// 세종 상권의 상가(중대형·소규모·집합) 임대료·공실률·임대가격지수 등을 분기별로 받아옵니다.
// 필요: R-ONE 인증키 (https://www.reb.or.kr/r-one → 로그인 → Open API → 인증키 신청)
//       build/config.json 에 "roneKey": "발급받은키" 추가
// 실행: node build/fetch_rone.mjs [시작연도=2021]
import fs from 'fs';
const here = p => new URL(p, import.meta.url);
const cfg = JSON.parse(fs.readFileSync(here('./config.json')));
const KEY = cfg.roneKey;
if (!KEY) { console.error('build/config.json 에 roneKey(R-ONE 인증키)를 넣어 주세요.'); process.exit(1); }
const START = process.argv[2] || '2021';
const BASE = 'https://www.reb.or.kr/r-one/openapi/';
async function call(op, params) {
  const u = BASE + op + '?' + new URLSearchParams({ KEY, Type: 'json', ...params });
  for (let i = 0; i < 3; i++) {
    try {
      const j = await (await fetch(u)).json();
      if (j.RESULT && j.RESULT.CODE !== 'INFO-000') { if (j.RESULT.CODE === 'INFO-200') return { total: 0, rows: [] }; throw new Error(j.RESULT.CODE + ' ' + j.RESULT.MESSAGE); }
      const arr = j[op.replace('.do', '')];
      return { total: arr[0].head[0].list_total_count, rows: arr[1].row };
    } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 1500)); }
  }
}
async function all(op, params) {
  const out = []; let p = 1;
  for (;;) { const { total, rows } = await call(op, { ...params, pIndex: p, pSize: 1000 }); out.push(...rows); if (out.length >= total || !rows.length) break; p++; }
  return out;
}

// 1) 통계표 목록에서 상가 임대동향 표 찾기
const tbls = await all('SttsApiTbl.do', {});
const want = tbls.filter(t => /상가|오피스/.test(t.STATBL_NM) && /(임대료|공실률|임대가격지수|전환율|투자수익률|소득수익률|자본수익률|권리금)/.test(t.STATBL_NM) && t.DTACYCLE_CD !== 'YY');
console.log('통계표', tbls.length, '→ 상가·오피스 임대동향', want.length);

// 2) 각 표의 세종·전국 행만 저장
const out = [];
for (const t of want) {
  let rows;
  try { rows = await all('SttsApiTblData.do', { STATBL_ID: t.STATBL_ID, DTACYCLE_CD: t.DTACYCLE_CD, START_WRTTIME: START + (t.DTACYCLE_CD === 'QY' ? '1' : t.DTACYCLE_CD === 'MM' ? '01' : '') }); }
  catch (e) { console.warn(' 건너뜀', t.STATBL_NM, e.message); continue; }
  const keep = rows.filter(r => /세종/.test(r.CLS_FULLNM || r.CLS_NM) || (r.CLS_NM === '전국'));
  if (!keep.some(r => /세종/.test(r.CLS_FULLNM || r.CLS_NM))) continue;
  const series = {};
  for (const r of keep) {
    const k = `${r.CLS_FULLNM || r.CLS_NM}|${r.ITM_NM}`;
    (series[k] ||= { cls: r.CLS_NM, full: r.CLS_FULLNM || r.CLS_NM, itm: r.ITM_NM, ui: r.UI_NM || '', pts: [] }).pts.push([r.WRTTIME_IDTFR_ID, r.WRTTIME_DESC, +r.DTA_VAL]);
  }
  for (const s of Object.values(series)) s.pts.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  out.push({ id: t.STATBL_ID, nm: t.STATBL_NM, cyc: t.DTACYCLE_CD, series: Object.values(series) });
  console.log(' ✔', t.STATBL_NM, Object.keys(series).length, '계열');
}
fs.writeFileSync(here('./raw/rone.json'), JSON.stringify({ fetched: new Date().toISOString(), tables: out }));
console.log('raw/rone.json 저장 ·', out.length, '개 표');
