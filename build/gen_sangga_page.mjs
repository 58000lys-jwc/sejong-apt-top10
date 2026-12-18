// sangga/index.html 생성: 아파트 대시보드(index.html)의 스타일을 공유하고 링크를 채움
// 실행: node build/gen_sangga_page.mjs
import fs from 'fs';
const here = p => new URL(p, import.meta.url);
const apt = fs.readFileSync(here('../index.html'), 'utf8');
const style = apt.match(/<style>[\s\S]*?<\/style>/)[0];
const N = encodeURIComponent('세종국제공인중개사사무소');
let t = fs.readFileSync(here('./sangga_template.html'), 'utf8');
t = t.replace('/*__STYLE__*/', style)
  .replaceAll('__KP__', 'https://place.map.kakao.com/655634787')
  .replaceAll('__KTO__', `https://map.kakao.com/link/to/${N},36.48042,127.26192`)
  .replaceAll('__NV__', 'https://naver.me/xS1NrQVr');
fs.writeFileSync(here('../sangga/index.html'), t);
console.log('sangga/index.html', t.length);
