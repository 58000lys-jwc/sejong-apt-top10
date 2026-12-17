// (선택) 국토교통부 공동주택 단지목록·기본정보·상세정보 수집 → raw/kapt.json
// 공공데이터포털에서 아래 2개 API 활용신청이 승인되어야 동작합니다.
//   - 국토교통부_공동주택 단지 목록제공 서비스 (AptListService4)
//   - 국토교통부_공동주택 기본 정보제공 서비스 (AptBasisInfoServiceV5)
// 승인 후: node build/fetch_kapt.mjs && node build/build.mjs
import fs from 'fs';
const { serviceKey: K } = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url)));
const B = 'https://apis.data.go.kr/1613000';
async function j(url) {
  const t = await (await fetch(url)).text();
  try { return JSON.parse(t); } catch { throw new Error(t.slice(0, 300)); }
}
const items = r => { const it = r?.response?.body?.items; return Array.isArray(it) ? it : (it?.item ? [].concat(it.item) : []); };
const list = [];
for (let p = 1; p < 20; p++) {
  const r = await j(`${B}/AptListService4/getSigunguAptList4?serviceKey=${K}&sigunguCode=36110&numOfRows=500&pageNo=${p}&_type=json`).catch(e => { console.log('단지목록 실패:', e.message); process.exit(1); });
  if (r?.OpenAPI_ServiceResponse) { console.log('단지목록 API 오류:', JSON.stringify(r.OpenAPI_ServiceResponse)); process.exit(1); }
  const it = items(r); list.push(...it); if (it.length < 500) break;
}
console.log('단지목록', list.length);
const out = [];
for (const a of list) {
  const code = a.kaptCode; const o = { ...a };
  for (const op of ['getAphusBassInfoV5', 'getAphusDtlInfoV5']) {
    try { const r = await j(`${B}/AptBasisInfoServiceV5/${op}?serviceKey=${K}&kaptCode=${code}&_type=json`); Object.assign(o, r?.response?.body?.item || {}); } catch (e) { console.log(op, code, e.message.slice(0, 80)); }
  }
  out.push(o); if (out.length % 20 === 0) console.log(out.length);
}
fs.writeFileSync(new URL('./raw/kapt.json', import.meta.url), JSON.stringify(out));
console.log('kapt.json 저장', out.length);
