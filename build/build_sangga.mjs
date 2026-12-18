// 상가 대시보드용 sangga/data.js 생성
// 선행: fetch_commercial.mjs, fetch_bld.mjs, fetch_stores.mjs (선택: fetch_onbid.mjs)
// 실행: node build/build_sangga.mjs
import fs from 'fs';
const here = p => new URL(p, import.meta.url);
const R = p => JSON.parse(fs.readFileSync(here('./raw/' + p)));
const has = p => fs.existsSync(here('./raw/' + p));
const nrg = R('nrg_trade.json'), offi = R('offi_rent.json'), stores = R('stores.json');
const bld = has('bld.json') ? R('bld.json') : {};
const onbid = has('onbid.json') ? R('onbid.json') : [];
const rone = has('rone.json') ? R('rone.json') : null; // 한국부동산원 상업용부동산 임대동향 (fetch_rone.mjs)
const num = s => +String(s ?? '').replace(/,/g, '') || 0;
const r5 = x => Math.round(x * 1e5) / 1e5;
const inSejong = (la, lo) => la > 36.38 && la < 36.76 && lo > 127.1 && lo < 127.45;
const ymd = r => num(r.dealYear) * 10000 + num(r.dealMonth) * 100 + num(r.dealDay);

// ---------- 상가 위치 인덱스 ----------
const lotIdx = new Map(), dongAgg = new Map(), bldNmIdx = new Map(), tenants = new Map();
for (const s of stores) {
  if (!inSejong(s.lat, s.lon)) continue;
  const d = s.ldongNm;
  const o = dongAgg.get(d) || { la: 0, lo: 0, n: 0 }; o.la += s.lat; o.lo += s.lon; o.n++; dongAgg.set(d, o);
  if (s.bldNm) { const b = bldNmIdx.get(s.bldNm) || { la: 0, lo: 0, n: 0 }; b.la += s.lat; b.lo += s.lon; b.n++; bldNmIdx.set(s.bldNm, b); }
  if (s.plotSctNm === '산') continue;
  for (const k of [`${d}|${s.lnoMnno}-${s.lnoSlno || 0}`, `${d}|${s.lnoMnno}`]) {
    const v = lotIdx.get(k) || { la: 0, lo: 0, n: 0, names: {} }; v.la += s.lat; v.lo += s.lon; v.n++; if (s.bldNm) v.names[s.bldNm] = (v.names[s.bldNm] || 0) + 1; lotIdx.set(k, v);
  }
  const tk = `${d}|${s.lnoMnno}${s.lnoSlno ? '-' + s.lnoSlno : ''}`;
  (tenants.get(tk) || tenants.set(tk, []).get(tk)).push([s.bizesNm + (s.brchNm ? ' ' + s.brchNm : ''), s.indsLclsNm, s.indsMclsNm, s.indsSclsNm, s.flrNo || '']);
}
const gcPath = here('./raw/geocache.json');
const geocache = fs.existsSync(gcPath) ? JSON.parse(fs.readFileSync(gcPath)) : {};
async function nominatim(q) {
  if (q in geocache) return geocache[q];
  await new Promise(r => setTimeout(r, 1100));
  try {
    const u = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kr&viewbox=127.1,36.76,127.45,36.38&bounded=1&q=${encodeURIComponent(q)}`;
    const j = await (await fetch(u, { headers: { 'User-Agent': 'sejong-apt-dashboard-build/1.0' } })).json();
    geocache[q] = j[0] ? [+j[0].lat, +j[0].lon, j[0].class] : null;
  } catch { geocache[q] = null; }
  fs.writeFileSync(gcPath, JSON.stringify(geocache));
  return geocache[q];
}

// ---------- 건물 + 거래 ----------
const B = new Map(); const deals = [];
const USE = []; const ui = u => { let i = USE.indexOf(u || '기타'); if (i < 0) { i = USE.length; USE.push(u || '기타'); } return i; };
function getB(umd, jibun, masked) {
  const key = masked ? `${umd}|일반:${jibun}` : `${umd}|${jibun}`;
  let b = B.get(key);
  if (!b) { b = { key, umd, jibun, masked, names: {}, uses: {}, landUse: {}, types: {}, by: 0 }; B.set(key, b); }
  return b;
}
for (const r of nrg) {
  if (r.cdealType === 'O') continue; // 해제거래 제외
  const masked = /\*/.test(r.jibun);
  const b = getB(r.umdNm, r.jibun, masked);
  b.uses[r.buildingUse] = (b.uses[r.buildingUse] || 0) + 1;
  if (r.landUse) b.landUse[r.landUse] = (b.landUse[r.landUse] || 0) + 1;
  b.types[r.buildingType] = (b.types[r.buildingType] || 0) + 1;
  if (num(r.buildYear)) b.by = num(r.buildYear);
  deals.push({ b, t: 0, d: ymd(r), a: num(r.dealAmount), m: 0, ar: num(r.buildingAr), pa: num(r.plottageAr), f: r.floor || '', fl: (r.shareDealingType === '지분' ? 1 : 0) | (r.dealingGbn === '직거래' ? 2 : 0), u: ui(r.buildingUse), bt: r.buildingType === '집합' ? 0 : 1 });
}
for (const r of offi) {
  if (!r.jibun) continue;
  const b = getB(r.umdNm, r.jibun, false);
  if (r.offiNm) b.names[r.offiNm] = (b.names[r.offiNm] || 0) + 3;
  b.offi = true; if (num(r.buildYear)) b.by = b.by || num(r.buildYear);
  const m = num(r.monthlyRent);
  deals.push({ b, t: m > 0 ? 2 : 1, d: ymd(r), a: num(r.deposit), m, ar: num(r.excluUseAr), pa: 0, f: r.floor || '', fl: r.contractType === '갱신' ? 4 : 0, u: ui('오피스텔'), bt: 0 });
}

// ---------- 건축물대장 요약 ----------
function regSummary(items) {
  if (!items || !items.length) return null;
  const main = items.filter(i => i.mainAtchGbCd === '0' || i.mainAtchGbCdNm === '주건축물');
  const L = main.length ? main : items;
  const s = (f) => L.reduce((a, i) => a + num(i[f]), 0), mx = f => Math.max(...L.map(i => num(i[f])));
  const nm = L.map(i => (i.bldNm || '').trim()).filter(Boolean);
  const purp = {}; L.forEach(i => { if (i.mainPurpsCdNm) purp[i.mainPurpsCdNm] = (purp[i.mainPurpsCdNm] || 0) + num(i.totArea || 1); });
  const days = L.map(i => i.useAprDay).filter(x => x && x.trim()).sort();
  return {
    nm: nm.sort((a, b) => a.length - b.length)[0] || '', addr: (L[0].newPlatPlc || '').trim(), plat: (L[0].platPlc || '').trim(),
    dongs: L.length, platArea: num(L[0].platArea), archArea: s('archArea'), totArea: s('totArea'), bcRat: num(L[0].bcRat), vlRat: num(L[0].vlRat),
    grnd: mx('grndFlrCnt'), ugrnd: mx('ugrndFlrCnt'), heit: mx('heit'),
    park: s('indrAutoUtcnt') + s('oudrAutoUtcnt') + s('indrMechUtcnt') + s('oudrMechUtcnt'), parkIn: s('indrAutoUtcnt') + s('indrMechUtcnt'),
    elev: s('rideUseElvtCnt') + s('emgenUseElvtCnt'), ho: s('hoCnt'), hh: s('hhldCnt'),
    purp: Object.entries(purp).sort((a, b) => b[1] - a[1]).map(x => x[0]).join(', '), etc: [...new Set(L.map(i => (i.etcPurps || '').trim()).filter(Boolean))].join(', ').slice(0, 160),
    strct: L[0].strctCdNm || '', apr: days[0] || '', pms: (L[0].pmsDay || '').trim(), kik: L[0].pmsnoKikCdNm || '', engr: (L.find(i => (i.engrGrade || '').trim())?.engrGrade || '').trim(),
    seismic: L[0].rserthqkDsgnApplyYn === '1' ? '적용' : (L[0].rserthqkDsgnApplyYn === '0' ? '미적용' : '')
  };
}

// ---------- 위치·이름 확정 ----------
const stat = {};
for (const b of B.values()) {
  b.reg = b.masked ? null : regSummary(bld[b.key]);
  const d = b.umd.split(' ').pop();
  const [mn, sl] = String(b.jibun).split('-');
  const lot = b.masked ? null : (lotIdx.get(`${d}|${mn}-${sl || 0}`) || lotIdx.get(`${d}|${mn}`));
  const lotName = lot && Object.entries(lot.names).sort((x, y) => y[1] - x[1])[0]?.[0];
  const offiName = Object.entries(b.names).sort((x, y) => y[1] - x[1])[0]?.[0];
  b.name = (b.reg?.nm && !/^\d+동?$/.test(b.reg.nm) ? b.reg.nm : '') || lotName || offiName || (b.masked ? `${b.umd} 일반건물(${b.jibun}번지)` : `${b.umd} ${b.jibun}번지 상가`);
  if (/(마을|단지|아파트)\s*\d*\s*$/.test(b.name) && !/상가/.test(b.name)) b.name += ' 단지내상가';
  if (lot) { b.ll = [lot.la / lot.n, lot.lo / lot.n]; b.geo = 'lot'; }
  if (!b.ll && b.reg?.nm && bldNmIdx.has(b.reg.nm)) { const o = bldNmIdx.get(b.reg.nm); b.ll = [o.la / o.n, o.lo / o.n]; b.geo = 'bldnm'; }
  if (!b.ll && !b.masked) {
    for (const q of [b.reg?.addr, `세종특별자치시 ${b.umd} ${b.jibun}`].filter(Boolean)) { const g = await nominatim(q.replace(/\s*\(.*\)$/, '')); if (g && inSejong(g[0], g[1])) { b.ll = [g[0], g[1]]; b.geo = 'nominatim'; break; } }
  }
  if (!b.ll) { const o = dongAgg.get(d) || dongAgg.get(b.umd.split(' ')[0]); if (o) { b.ll = [o.la / o.n, o.lo / o.n]; b.geo = 'dong'; } else { b.ll = [36.48, 127.289]; b.geo = 'none'; } }
  stat[b.geo] = (stat[b.geo] || 0) + 1;
  b.ten = b.masked ? [] : (tenants.get(`${d}|${b.jibun}`) || []);
}
console.log('건물', B.size, '좌표', stat);

// ---------- 공매(온비드) ----------
const pick = (o, ...ks) => { for (const k of ks) for (const kk of Object.keys(o)) if (kk.toLowerCase() === k.toLowerCase() && o[kk] !== '' && o[kk] != null) return o[kk]; return ''; };
const onb = onbid.map(o => ({
  nm: pick(o, 'cltrNm', 'onbidCltrNm', 'cltrNmTxt'), addr: pick(o, 'ldnmAdrs', 'nmrdAdrs', 'cltrAdrs', 'addr', 'lctnAdrs'),
  use: pick(o, 'ctgrFullNm', 'prptDivNm', 'usgNm', 'cltrUsgNm'), apsl: num(pick(o, 'apslAsesAvgAmt', 'apslEvlAmt', 'apslAmt')), min: num(pick(o, 'minBidPrc', 'lowstBidPrc', 'minBidAmt')),
  start: pick(o, 'pbctBegnDtm', 'bidBgngDt', 'bidStrtDtm'), end: pick(o, 'pbctClsDtm', 'bidEndDt', 'bidClsDtm'), fail: num(pick(o, 'usbdNft', 'usscbdCnt', 'flbdCnt')),
  no: pick(o, 'cltrMnmtNo', 'cltrNo', 'pbctNo'), stat: pick(o, 'pbctCltrStatNm', 'cltrStatNm', 'pbctStatNm')
}));

// ---------- 출력 ----------
const list = [...B.values()]; list.forEach((b, i) => b.id = i);
const top = o => Object.entries(o).sort((x, y) => y[1] - x[1]).map(x => x[0]);
const out = {
  generated: new Date().toISOString(), uses: USE,
  buildings: list.map(b => ({ id: b.id, n: b.name, u: b.umd, j: b.jibun, mk: b.masked ? 1 : 0, by: b.by, ll: [r5(b.ll[0]), r5(b.ll[1])], geo: b.geo, use: top(b.uses), lu: top(b.landUse), ty: top(b.types), offi: b.offi ? 1 : 0, reg: b.reg, ten: b.ten })),
  deals: deals.map(d => [d.b.id, d.t, d.d, d.a, d.m, Math.round(d.ar * 100) / 100, Math.round(d.pa * 100) / 100, d.f, d.fl, d.u, d.bt]),
  onbid: onb,
  rent: rone ? { fetched: rone.fetched, tables: rone.tables } : null
};
fs.mkdirSync(here('../sangga/'), { recursive: true });
const js = 'window.SDATA=' + JSON.stringify(out) + ';';
fs.writeFileSync(here('../sangga/data.js'), js);
console.log('sangga/data.js', (js.length / 1024).toFixed(0), 'KB', '거래', deals.length, '공매', onb.length);
