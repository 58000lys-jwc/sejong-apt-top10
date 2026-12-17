# 세종시 아파트 TOP10 대시보드

## 보기
```
node build/serve.mjs
```
브라우저에서 http://localhost:5173 접속 (index.html 파일을 직접 열어도 동작합니다).

## 데이터 새로 받기 (최신 실거래가 반영)
```
node build/fetch_deals.mjs     # 매매·전월세 실거래가 (최근 12개월)
node build/fetch_stores.mjs    # 상가(상권) 정보
node build/fetch_osm.mjs       # 버스·BRT·학교·마트 등 (OpenStreetMap)
node build/build.mjs           # data.js 생성
```

## 세대수·주차대수·관리비·커뮤니티 표시하기
공공데이터포털에서 아래 2개 API를 같은 키로 활용신청한 뒤 실행하세요.
- 국토교통부_공동주택 단지 목록제공 서비스
- 국토교통부_공동주택 기본 정보제공 서비스
```
node build/fetch_kapt.mjs
node build/build.mjs
```

API 키: `build/config.example.json`을 `build/config.json`으로 복사한 뒤 본인 키를 넣으세요. (config.json은 깃허브에 올라가지 않습니다) 화면(data.js)에는 키가 들어가지 않습니다.
