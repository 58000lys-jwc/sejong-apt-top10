// (선택) 한국자산관리공사 온비드 부동산 공매물건 수집 → raw/onbid.json (세종시 상가·업무·근린시설만)
// 공공데이터포털에서 「한국자산관리공사_온비드 부동산 물건목록 조회서비스」 활용신청 승인 후:
//   node build/fetch_onbid.mjs && node build/build_sangga.mjs
// ※ 응답 항목명이 바뀌면 build_sangga.mjs 의 pickOnbid()만 맞추면 됩니다.
import fs from 'fs';
const { serviceKey: K } = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url)));
const B = 'https://apis.data.go.kr/B010003/OnbidRlstListSrvc2/getRlstCltrList2';
const all = [];
for (let p = 1; p <= 50; p++) {
  const t = await (await fetch(`${B}?serviceKey=${K}&numOfRows=100&pageNo=${p}&resultType=json`)).text();
  let j; try { j = JSON.parse(t); } catch { console.log('응답 오류', t.slice(0, 200)); process.exit(1); }
  if (j.OpenAPI_ServiceResponse) { console.log('API 오류:', JSON.stringify(j.OpenAPI_ServiceResponse.cmmMsgHeader)); process.exit(1); }
  const body = j.response?.body || j.body || {};
  const raw = body.items?.item ?? body.items ?? [];
  const items = [].concat(raw);
  all.push(...items);
  if (items.length < 100) break;
}
const txt = o => Object.values(o).join(' ');
const sejong = all.filter(o => /세종/.test(txt(o)) && /상가|근린|업무|판매|점포|오피스|사무/.test(txt(o)));
fs.writeFileSync(new URL('./raw/onbid.json', import.meta.url), JSON.stringify(sejong));
console.log('전체', all.length, '세종 상가류', sejong.length);
