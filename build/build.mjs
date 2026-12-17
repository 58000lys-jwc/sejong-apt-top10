// 수집된 원본(raw/*.json)을 가공해 대시보드용 data.js 생성
// 실행: node build/build.mjs   (먼저 fetch_deals / fetch_stores / fetch_osm / (선택) fetch_kapt 실행)
import fs from 'fs';
const here = p => new URL(p, import.meta.url);
const R = p => JSON.parse(fs.readFileSync(here('./raw/' + p)));
const has = p => fs.existsSync(here('./raw/' + p));

const trade = R('trade.json'), rent = R('rent.json'), stores = R('stores.json'), osm = R('osm.json');
const kapt = has('kapt.json') ? R('kapt.json') : [];
const num = s => +String(s ?? '').replace(/,/g, '') || 0;
const r5 = x => Math.round(x * 1e5) / 1e5;
const inSejong = (la, lo) => la > 36.38 && la < 36.76 && lo > 127.1 && lo < 127.45;
const dist = (a, b, c, d) => { const R = 6371000, t = Math.PI / 180; const x = (d - b) * t * Math.cos((a + c) / 2 * t), y = (c - a) * t; return Math.sqrt(x * x + y * y) * R; };

// ---------- 이름 정규화 ----------
const norm = s => String(s || '').replace(/\(.*?\)/g, '').replace(/아파트|세종시|세종|\s|[·.\-_,]/g, '').toLowerCase();
const normFull = s => String(s || '').replace(/아파트|세종시|세종|\s|[()·.\-_,]/g, '').toLowerCase();
// "세종한림풀에버가락마을12단지" -> ["가락마을12","에버가락마을12",...] (마을명 앞 접두어 대응)
const vills = s => { const m = String(s || '').replace(/\s/g, '').match(/([가-힣]+)마을(\d+)단지/); if (!m) return []; const out = []; for (let n = 2; n <= Math.min(4, m[1].length); n++) out.push(m[1].slice(-n) + '마을' + m[2]); return out; };
const vill = s => vills(s)[0] || null;

// ---------- 단지 + 거래 ----------
const complexes = new Map(); // key -> obj
const deals = [];
function cx(r) {
  const key = r.umdNm + '|' + (r.jibun || r.aptNm);
  let c = complexes.get(key);
  if (!c) { c = { key, names: {}, umd: r.umdNm, jibun: r.jibun, road: '', by: 0, maxFloor: 0, areas: new Set(), aptSeq: '' }; complexes.set(key, c); }
  c.names[r.aptNm] = (c.names[r.aptNm] || 0) + 1;
  if (num(r.buildYear)) c.by = num(r.buildYear);
  if (r.roadnm && !c.road) c.road = r.roadnm;
  if (r.aptSeq) c.aptSeq = r.aptSeq;
  c.maxFloor = Math.max(c.maxFloor, num(r.floor));
  c.areas.add(Math.round(num(r.excluUseAr)));
  return c;
}
const ymd = r => num(r.dealYear) * 10000 + num(r.dealMonth) * 100 + num(r.dealDay);
for (const r of trade) {
  if (r.cdealType === 'O') continue; // 해제거래 제외
  const c = cx(r);
  deals.push({ c, t: 0, d: ymd(r), a: num(r.dealAmount), m: 0, ar: num(r.excluUseAr), f: num(r.floor), g: r.dealingGbn === '직거래' ? 1 : 0 });
}
for (const r of rent) {
  const c = cx(r);
  const m = num(r.monthlyRent);
  deals.push({ c, t: m > 0 ? 2 : 1, d: ymd(r), a: num(r.deposit), m, ar: num(r.excluUseAr), f: num(r.floor), g: r.contractType === '갱신' ? 2 : 0 });
}
for (const c of complexes.values()) c.name = Object.entries(c.names).sort((a, b) => b[1] - a[1])[0][0];

// ---------- 좌표 후보 ----------
const center = e => e.center ? [e.center.lat, e.center.lon] : (e.lat ? [e.lat, e.lon] : null);
const villIdx = new Map(), nameIdx = new Map();
const addIdx = (m, k, ll, src, pri) => { if (!k || !ll || !inSejong(...ll)) return; const o = m.get(k); if (!o || o.pri > pri) m.set(k, { ll, src, pri, n: 1 }); else if (o.pri === pri && o.src === src) { o.ll = [(o.ll[0] * o.n + ll[0]) / (o.n + 1), (o.ll[1] * o.n + ll[1]) / (o.n + 1)]; o.n++; } };
for (const e of osm.elements) {
  const t = e.tags || {}; const ll = center(e); if (!t.name) continue;
  if (t.landuse === 'residential' || (t.building === 'apartments' && !/^\d+동?$/.test(t.name)) || t.place === 'neighbourhood') {
    const pri = t.landuse === 'residential' ? 1 : 2;
    for (const v of vills(t.name)) addIdx(villIdx, v, ll, 'osm', pri);
    addIdx(nameIdx, norm(t.name), ll, 'osm', pri);
    addIdx(nameIdx, normFull(t.name), ll, 'osm', pri);
  }
}
// 상가 건물명(단지 내 상가) 평균좌표
const bldAgg = new Map();
for (const s of stores) {
  if (!s.bldNm || !inSejong(s.lat, s.lon)) continue;
  const k = s.bldNm; const o = bldAgg.get(k) || { la: 0, lo: 0, n: 0 }; o.la += s.lat; o.lo += s.lon; o.n++; bldAgg.set(k, o);
}
for (const [k, o] of bldAgg) { const ll = [o.la / o.n, o.lo / o.n]; for (const v of vills(k)) addIdx(villIdx, v, ll, 'store', 3); addIdx(nameIdx, norm(k), ll, 'store', 3); }
// 지번 -> 좌표 (상가)
const lotIdx = new Map(), dongAgg = new Map();
for (const s of stores) {
  if (!inSejong(s.lat, s.lon)) continue;
  const d = s.ldongNm; const o = dongAgg.get(d) || { la: 0, lo: 0, n: 0 }; o.la += s.lat; o.lo += s.lon; o.n++; dongAgg.set(d, o);
  if (s.plotSctNm === '산') continue;
  for (const k of [`${d}|${s.lnoMnno}-${s.lnoSlno || 0}`, `${d}|${s.lnoMnno}`]) { const v = lotIdx.get(k) || { la: 0, lo: 0, n: 0 }; v.la += s.lat; v.lo += s.lon; v.n++; lotIdx.set(k, v); }
}
// Nominatim 캐시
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
const stat = {};
for (const c of complexes.values()) {
  const names = Object.keys(c.names);
  let hit = null;
  for (const n of names) { for (const v of vills(n)) if (villIdx.has(v)) { hit = villIdx.get(v); break; } if (hit) break; }
  if (!hit) for (const n of names) { for (const k of [norm(n), normFull(n)]) if (k.length >= 2 && nameIdx.has(k)) { hit = nameIdx.get(k); break; } if (hit) break; }
  if (hit) { c.ll = hit.ll; c.geo = hit.src; }
  if (!c.ll && c.jibun) {
    const d = c.umd.split(' ').pop(); const [mn, sl] = c.jibun.split('-');
    const v = lotIdx.get(`${d}|${mn}-${sl || 0}`) || lotIdx.get(`${d}|${mn}`);
    if (v) { c.ll = [v.la / v.n, v.lo / v.n]; c.geo = 'lot'; }
  }
  if (!c.ll) {
    const qs = [];
    if (c.road) qs.push(`${c.road}, 세종특별자치시`);
    qs.push(`${c.name.replace(/\(.*?\)/g, '')}, 세종특별자치시`);
    if (c.jibun) qs.push(`세종특별자치시 ${c.umd} ${c.jibun}`);
    for (const q of qs) { const g = await nominatim(q); if (g && inSejong(g[0], g[1])) { c.ll = [g[0], g[1]]; c.geo = 'nominatim'; break; } }
  }
  if (!c.ll) { const o = dongAgg.get(c.umd.split(' ').pop()) || dongAgg.get(c.umd) || dongAgg.get(c.umd.split(' ')[0]) || [...dongAgg.entries()].find(([k]) => c.umd.includes(k.replace(/(읍|면|동)$/, '')))?.[1]; if (o) { c.ll = [o.la / o.n, o.lo / o.n]; c.geo = 'dong'; } }
  if (!c.ll) { c.ll = [36.48, 127.289]; c.geo = 'none'; }
  stat[c.geo] = (stat[c.geo] || 0) + 1;
}
console.log('좌표 매칭:', stat, '단지수', complexes.size);

// ---------- K-apt 단지정보(선택) ----------
const kIdx = new Map();
for (const k of kapt) { for (const v of vills(k.kaptName)) kIdx.set('v:' + v, k); kIdx.set('n:' + norm(k.kaptName), k); }
for (const c of complexes.values()) {
  for (const n of Object.keys(c.names)) { const k = vills(n).map(v => kIdx.get('v:' + v)).find(Boolean) || kIdx.get('n:' + norm(n)); if (k) { c.kapt = k; break; } }
}

// ---------- OSM 단지 부가정보 (최고층·동수) ----------
const bldgs = osm.elements.filter(e => e.tags?.building === 'apartments' && center(e));
for (const c of complexes.values()) {
  if (c.geo === 'dong' || c.geo === 'none') continue;
  let n = 0, lv = 0;
  for (const b of bldgs) { const ll = center(b); if (dist(c.ll[0], c.ll[1], ll[0], ll[1]) < 180) { n++; lv = Math.max(lv, num(b.tags['building:levels'])); } }
  c.osmBldg = n; c.osmLevels = lv;
}

// ---------- 생활인프라 POI ----------
const pois = []; const seen = new Set();
const addP = (cat, name, ll) => { if (!ll || !inSejong(...ll)) return; const k = cat + (name || '') + Math.round(ll[0] * 3000) + Math.round(ll[1] * 3000); if (seen.has(k)) return; seen.add(k); pois.push([cat, name || '', r5(ll[0]), r5(ll[1])]); };
let lastRoute = -1; osm.elements.forEach((e, i) => { if (e.type === 'relation' && e.tags?.route) lastRoute = i; });
const brtNodes = osm.elements.slice(lastRoute + 1).filter(e => e.type === 'node');
const brtSet = new Set(brtNodes.map(e => e.id));
for (const e of brtNodes) addP('brt', e.tags?.name, center(e));
for (const [i, e] of osm.elements.entries()) {
  if (i > lastRoute && lastRoute >= 0 && e.type === 'node') continue;
  const t = e.tags || {}; const ll = center(e); const n = t.name || '';
  if (t.highway === 'bus_stop' || (t.public_transport === 'platform' && t.bus === 'yes')) { if (!brtSet.has(e.id) && !brtNodes.some(b => dist(b.lat, b.lon, ll[0], ll[1]) < 25)) addP('bus', n, ll); continue; }
  if (t.amenity === 'school') { addP(/초등|초둥/.test(n) ? 'sch_e' : /중학/.test(n) ? 'sch_m' : /고등/.test(n) ? 'sch_h' : 'sch_etc', n, ll); continue; }
  const map = { kindergarten: 'kinder', childcare: 'kinder', university: 'univ', college: 'univ', library: 'library', hospital: 'hospital', police: 'police', fire_station: 'fire', post_office: 'post', townhall: 'gov', community_centre: 'gov', bank: 'bank', cinema: 'culture', marketplace: 'mart' };
  if (map[t.amenity]) { addP(map[t.amenity], n, ll); continue; }
  if (/^(supermarket|department_store|mall)$/.test(t.shop)) { addP('mart', n, ll); continue; }
  if (t.leisure === 'park') { addP('park', n, ll); continue; }
  if (/sports_centre|swimming_pool|stadium/.test(t.leisure)) { addP('sports', n, ll); continue; }
  if (t.railway === 'station') { addP('rail', n, ll); continue; }
}
for (const s of stores) {
  const ll = [s.lat, s.lon];
  if (/대형마트|슈퍼마켓|백화점|창고형/.test(s.indsSclsNm)) addP('mart', s.bizesNm + (s.brchNm ? ' ' + s.brchNm : ''), ll);
  else if (s.indsMclsNm === '병원') addP('hospital', s.bizesNm, ll);
  else if (/약국/.test(s.indsSclsNm)) addP('pharmacy', s.bizesNm, ll);
  else if (s.indsMclsNm === '의원') addP('clinic', s.bizesNm, ll);
}
const poiCount = {}; pois.forEach(p => poiCount[p[0]] = (poiCount[p[0]] || 0) + 1); console.log('POI', poiCount);

// ---------- 상가(상권) 압축 ----------
const dict = { L: [], M: [], S: [] }; const di = (k, v) => { let i = dict[k].indexOf(v); if (i < 0) { i = dict[k].length; dict[k].push(v); } return i; };
const storeRows = stores.filter(s => inSejong(s.lat, s.lon)).map(s => [s.bizesNm + (s.brchNm ? ' ' + s.brchNm : ''), di('L', s.indsLclsNm), di('M', s.indsMclsNm), di('S', s.indsSclsNm), r5(s.lat), r5(s.lon), s.flrNo || '']);

// ---------- 출력 ----------
const list = [...complexes.values()];
list.forEach((c, i) => c.id = i);
const pickK = k => k ? {
  kaptCode: k.kaptCode, kaptName: k.kaptName, kaptdaCnt: k.kaptdaCnt, kaptDongCnt: k.kaptDongCnt, kaptUsedate: k.kaptUsedate, kaptBcompany: k.kaptBcompany, kaptAcompany: k.kaptAcompany,
  codeHeatNm: k.codeHeatNm, codeHallNm: k.codeHallNm, codeMgrNm: k.codeMgrNm, codeSaleNm: k.codeSaleNm, kaptTel: k.kaptTel, kaptTopFloor: k.kaptTopFloor, kaptBaseFloor: k.kaptBaseFloor, kaptTarea: k.kaptTarea,
  kaptdPcnt: k.kaptdPcnt, kaptdPcntu: k.kaptdPcntu, kaptdEcnt: k.kaptdEcnt, kaptdCccnt: k.kaptdCccnt, welfareFacility: k.welfareFacility, convenientFacility: k.convenientFacility, educationFacility: k.educationFacility,
  kaptdWtimebus: k.kaptdWtimebus, groundElChargerCnt: k.groundElChargerCnt, undergroundElChargerCnt: k.undergroundElChargerCnt, doroJuso: k.doroJuso, mgmtFee: k.mgmtFee
} : null;
const out = {
  generated: new Date().toISOString(),
  complexes: list.map(c => ({ id: c.id, n: c.name, alt: Object.keys(c.names).filter(x => x !== c.name), u: c.umd, j: c.jibun, r: c.road, by: c.by, mf: c.maxFloor, ar: [...c.areas].filter(Boolean).sort((a, b) => a - b), ll: [r5(c.ll[0]), r5(c.ll[1])], geo: c.geo, ob: c.osmBldg || 0, ol: c.osmLevels || 0, k: pickK(c.kapt) })),
  deals: deals.map(d => [d.c.id, d.t, d.d, d.a, d.m, Math.round(d.ar * 100) / 100, d.f, d.g]),
  pois, stores: { L: dict.L, M: dict.M, S: dict.S, rows: storeRows }
};
const js = 'window.DATA=' + JSON.stringify(out) + ';';
fs.writeFileSync(here('../data.js'), js);
console.log('data.js', (js.length / 1024 / 1024).toFixed(2), 'MB', 'deals', deals.length, 'stores', storeRows.length);
