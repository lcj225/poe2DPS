# 초기 개발 실행

Node.js 24 LTS 권장. 루트에서 `npm install`, `npm run build`, `npm run dev` 실행. UI: http://127.0.0.1:5173. API: http://127.0.0.1:8080/api/v1/health.

현재는 초기 화면과 API 골격만 제공한다. 계산 API는 엔진 미연동 상태를 명시적으로 반환하며 실제 DPS를 생성하지 않는다. 캐릭터 가져오기, 데이터 변환, 편집, PoB2 실행 및 한국어 게임 데이터는 미구현. 의존성 설치 및 빌드 검증 필요.

## 패시브 프로토타입
GGG ZIP을 로컬에서 풀고 `node scripts/import-passives.mjs "압축을 푼 폴더"` 실행. 로컬 데이터는 커밋하지 않는다. Canvas 기반 임시 렌더러는 직선 연결, 아이콘, 이동, 버튼 확대, 영문 검색 및 자유 선택을 제공한다. 실제 할당 규칙, 한국어, PixiJS, 전직 전용 보기 및 DPS는 미검증/미구현이다.
