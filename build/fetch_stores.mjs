// 소상공인시장진흥공단 상가(상권)정보 - 세종시 전체 상가 수집
import fs from 'fs';
const { serviceKey } = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url)));
const all = [];
for (let p = 1; p < 40; p++) {
  const u = `https://apis.data.go.kr/B553077/api/open/sdsc2/storeListInDong?serviceKey=${serviceKey}&divId=signguCd&key=36110&type=json&numOfRows=1000&pageNo=${p}`;
  let j;
  for (let t = 0; t < 4; t++) { try { j = await (await fetch(u)).json(); break; } catch (e) { await new Promise(r => setTimeout(r, 2000)); } }
  const items = j?.body?.items || [];
  all.push(...items);
  console.log('page', p, items.length, 'total', all.length);
  if (items.length < 1000) break;
}
fs.writeFileSync(new URL('./raw/stores.json', import.meta.url), JSON.stringify(all));
