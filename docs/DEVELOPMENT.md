# 로컬 개발

검증 범위는 [개발 상태](DEVELOPMENT_STATUS.md)를 참조한다. Windows x64, Node.js 및 npm, .NET Framework 4.x의 64비트 csc.exe를 사용한다.

1. npm ci 후 npm run build 실행.
2. [GGG export](https://github.com/grindinggear/poe2-skilltree-export)의 data.json과 assets가 있는 폴더를 인자로 npm run import:passives -- "폴더" 실행.
3. [PoB2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2)의 신뢰할 수 있는 소스를 engine/pob2에 풀어 src/HeadlessWrapper.lua와 runtime/lua51.dll이 그 아래에 위치하게 한다. npm run import:pob 실행. 로컬 실행기와 카탈로그를 data/local에 생성한다.
4. npm test는 스키마 검사, npm run test:local은 PoB2 0.26.0 및 GGG 실데이터 통합 검사까지 실행한다. 데이터 버전 변경 시 기준값을 별도로 대조한다.
5. npm run dev 실행 후 http://127.0.0.1:5173/ 접속. API 상태는 http://127.0.0.1:8080/api/v1/health 에서 확인한다. 데이터 교체 후 서버를 재시작한다.

원본 ZIP, 게임 리소스, 추출물, 엔진 바이너리, 캐릭터 정보는 커밋하지 않는다.

## 캐릭터 가져오기

1. PoB2에서 본인 캐릭터를 불러온 뒤 내보내기 코드를 복사하거나 빌드 XML을 저장한다. 공유 링크는 지원하지 않는다.
2. http://127.0.0.1:5173/ 에서 **캐릭터 가져오기**를 열고 코드를 붙여넣거나 파일을 선택한다. GGG의 PoE2 캐릭터 상세 JSON도 가능하다. 로그인 쿠키, 비밀번호, 액세스 토큰은 붙여넣지 않는다.
3. **미리보기**에서 레벨, 직업, 패시브·젬·장비 개수와 누락 경고를 확인하고 PoB2 코드와 XML은 **원본 DPS 계산**, GGG JSON은 **빌드 적용**을 누른다. 미리보기 취소나 실패 시 작업 내용이 유지된다. 적용하면 이전 작업과 계산 결과가 교체된다. 원본 수량 계산은 기본 자동, 일반 편집기는 기본 수동이다.
4. 수량과 장비를 확인한 후 수동 계산한다. 원본에 없는 캐릭터 이름은 비워 둔다. PoB2의 저장된 DPS나 계정 설정은 읽어오지 않는다. 일반 편집기는 변환된 데이터와 기본 전투 조건만 반영한다.

### GGG 계정 직접 연결

[GGG 공개 클라이언트 인증](https://www.pathofexile.com/developer/docs/authorization) 및 [계정 캐릭터 조회](https://www.pathofexile.com/developer/docs/reference#account-characters)를 사용한다. [등록 안내](https://www.pathofexile.com/developer/docs/index)에 신규 신청 처리 중단 공지가 있어 기존 등록 정보가 없는 경우 로컬 가져오기를 사용한다.

- 이 앱용 공개 클라이언트에 account:characters 권한과 리디렉션 주소 http://127.0.0.1:8080/api/v1/characters/callback 등록이 필요하다.
- 백엔드 환경 변수 GGG_CLIENT_ID와 GGG_CONTACT 또는 Git 제외 경로 data/local/ggg.json에 문자열 필드 clientId와 contact를 설정하고 서버를 재시작한다. contact는 GGG User-Agent에 사용하는 앱 운영 연락처다. 다른 앱의 ID, 클라이언트 비밀키, 세션 쿠키는 사용하지 않는다.
- **GGG 로그인**으로 공식 사이트에서 동의한 뒤 앱으로 돌아와 **캐릭터 목록 조회 → 선택 캐릭터 조회 → 빌드 적용**을 사용한다. PoE2 본인 계정만 대상이다.
- **연결 해제**는 해당 브라우저의 로컬 세션을 삭제한다. GGG 애플리케이션 권한 철회는 GGG 계정에서 별도로 한다. 토큰 만료 및 서버 재시작 시 다시 로그인한다.

### 원본 빌드에서 소환수 수량 변경

- PoB2 코드 또는 XML을 가져오면 원본의 전직·장비·젬·무기 세트·전투 조건을 불러와 계산한다. 원본 수량은 내보내기 당시 PoB2 저장값이다. 실제 게임에서 유지하는 수량과 다를 수 있다.
- 수량을 직접 입력하거나 − / + 버튼으로 조절한다. 0은 그룹을 끈다. 자동 계산을 해제하면 여러 그룹을 바꾼 뒤 **다시 계산**으로 한 번에 확인할 수 있다. **원본 설정 복원**은 변경을 취소한다.
- 활성 무기 세트의 소환수 공격을 포함하도록 FullDPS 대상을 다시 지정한다. 소환수별 기여도에는 엔진이 출처를 확인한 상태 이상이 반영된다. 정신력 부족, 미지정 망령, 피해 출처 불일치는 합계를 보류한다. 소환 한도와 지속 소환 가능 여부는 게임에서 확인해야 한다.
- **편집기 열기**와 **원본 DPS · 수량 변경**으로 전환한다. 원본 수량 변경과 일반 편집기의 수정은 각각 독립적이다. 새로고침하거나 다른 빌드를 가져오면 이전 설정은 사라진다.

망령 소환 그룹은 **망령 종류**에서 이름·기본 점유·내부 ID로 선택한다. **기본 점유 (효율 적용 전)** 입력란이 비면 PoB2 데이터를 사용한다. 보상 누락 시 **정신력 퀘스트 보상 모두 적용**을 선택한다. **원본 설정 복원**은 망령, 보상, 수량 변경을 모두 취소한다.
