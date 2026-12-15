# 로컬 개발

검증 범위는 [개발 상태](DEVELOPMENT_STATUS.md)를 참조한다. Windows x64, Node.js 및 npm, .NET Framework 4.x의 64비트 csc.exe를 사용한다.

1. npm ci 후 npm run build 실행.
2. [GGG export](https://github.com/grindinggear/poe2-skilltree-export)의 data.json과 assets가 있는 폴더를 인자로 npm run import:passives -- "폴더" 실행.
3. [PoB2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2)의 신뢰할 수 있는 소스를 engine/pob2에 풀어 src/HeadlessWrapper.lua와 runtime/lua51.dll이 그 아래에 위치하게 한다. npm run import:pob 실행. 로컬 실행기와 카탈로그를 data/local에 생성한다.
4. npm test는 스키마 검사, npm run test:local은 PoB2 0.26.0 및 GGG 실데이터 통합 검사까지 실행한다. 데이터 버전 변경 시 기준값을 별도로 대조한다.
5. npm run dev 실행 후 http://127.0.0.1:5173/ 접속. API 상태는 http://127.0.0.1:8080/api/v1/health 에서 확인한다. 데이터 교체 후 서버를 재시작한다.

원본 ZIP, 게임 리소스, 추출물, 엔진 바이너리, 캐릭터 정보는 커밋하지 않는다.
