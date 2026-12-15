# poe2DPS 설계 v0.5

상태: 설계 초안. 실행 검증 미완료이며 구현 코드는 포함하지 않는다.

## 목적
실제 PoE2 캐릭터의 패시브, 스킬 젬, 보조 젬, 장비를 가져와 조회 및 수정하고 스킬별 및 전체 DPS를 계산한다. 소환수부터 지원하고 전체 직업으로 확장한다.

## 기술 및 운영
- 확정: 로컬 웹, Node.js + TypeScript + Fastify, React + TypeScript, npm workspaces, JSON 파일 + 메모리 및 Repository 인터페이스, 한국어/영어, PoB2 우선 활용 및 필요한 계산 자체 구현.
- 추천(미확정): Node.js 24 LTS, Vite, i18next, OpenAPI 및 공통 런타임 스키마 라이브러리.
- 개발 포트: UI 5173, API 8080 (제안). 배포 시 Fastify에서 정적 UI 제공. 기본 바인딩은 loopback.
- 모듈러 모놀리스. PoB2 Lua 실행은 Node.js child_process 기반 별도 프로세스 어댑터로 검증한다. LuaJIT 및 네이티브 의존성은 실제 실행 검증 후 확정한다.

## MVP 요구사항
| ID | 기능 |
|---|---|
| F-001 | 로컬 웹 UI |
| F-002 | 계정/캐릭터 식별자 입력 |
| F-003 | 가능한 캐릭터 조회 방식 지원 (권한 및 API 검증 필요) |
| F-004 | 직업, 전직, 레벨, 기본 스펙 표시 |
| F-005~008 | 패시브, 스킬 젬, 보조 젬, 장비 조회 |
| F-009~012 | 패시브 검색/목록 및 그래픽 트리 기반 할당·해제, 젬 및 보조 젬 수정, 장비 텍스트 붙여넣기 및 직접 편집 |
| F-013 | 캐릭터 스펙 계산 |
| F-014 | PoB2 계산 지원 범위 내 모든 소환수 및 스킬별 DPS |
| F-015 | 동시에 기여 가능한 소환수 DPS 합산 |
| F-016~017 | 자동 및 수동 재계산 |
| F-018 | 한국어/영어 전환 |
| F-019 | 공격 관련 상세 능력치 조회 |
| F-020 | 소환수 관련 상세 능력치 조회 |
| F-021 | 능력치별 획득 출처 조회 |
| F-022 | 증가·감소·증폭·감폭 구분 |
| F-023 | 캐릭터 공통 및 스킬별 능력치 구분 |
| F-024 | 능력치 검색 및 분류 필터 |
| F-025 | 조건부 옵션 구분 표시 |
| F-026 | 공식 이미지 기반 그래픽 패시브 트리 및 전직 트리 |
| F-027 | 노드 클릭, 확대/축소, 이동, 검색 및 할당 상태 동기화 |
| F-028 | 출처별 게임 데이터 수집 및 한영 ID 매핑 |

## 제외 및 향후 계획
DB 도입(MySQL/MariaDB 및 Node.js용 데이터 접근 계층 검토), 원본/가상 빌드 분리 관리, 변경 전후 비교, 사용자 지정 전투 조건, 세부 DPS 분류 및 가동률 모델, 패치별 데이터 및 엔진 버전 관리, 빌드 저장/불러오기, 다중 빌드 비교, 전체 직업 지원. 초기에는 편집 가능한 단일 작업 빌드만 메모리에 유지하며 새로고침/종료 시 유실 가능. 계산 조건은 엔진 기본값을 사용하고 결과에 표시한다. 기본 합산은 이론값이며 실제 전투 DPS를 보장하지 않는다. 미지원 계산은 0이 아닌 미지원으로 표시한다.

## 구조
```
backend/    Node.js + TypeScript + Fastify
frontend/   React TypeScript
shared/     공통 TypeScript 모델, 타입 및 런타임 검증 스키마
engine/     PoB2 실행 어댑터 및 자체 계산 확장
data/       로컬 참조 JSON 및 허용된 이미지 리소스
docs/       설계 및 검증 기록
```
Backend 모듈: character, importer, gamedata, build, calculation, localization.
데이터 흐름: 식별자 입력 -> ImportProvider -> 정규화 Build DTO -> UI 편집 -> CalculationRequest -> PoB2Adapter -> CalculationResult -> UI.
PoB2 원본은 별도 의존성으로 관리하고 라이선스 검증 후 배포한다.

## 데이터 모델 (초안)
- frontend/backend 공통 모델과 API 계약은 shared 패키지에서 관리한다. 외부 JSON 및 엔진 응답은 런타임 스키마로 검증한다.
- Character: accountIdentifier, characterIdentifier, realm, classId, ascendancyId, level
- Build: character, passiveNodeIds, skillGroups, equipment
- SkillGroup: skillId, level, quality, supports[], minionId, minionCount
- Equipment: slot, baseId, itemText, modifiers[]
- CalculationResult: characterStats, skillResults[], totalDps, warnings[], calculationStatus
- SkillResult: skillId, minionId, perMinionDps, minionCount, contributionDps, status
- 게임 참조 데이터: items.json, gems.json, passives.json, minions.json, translations-ko.json, translations-en.json. 실제 스키마는 데이터 검증 후 확정.
- 캐릭터 및 빌드는 파일에도 영구 저장하지 않고 메모리에 유지한다. OAuth 토큰은 로그/저장소에 기록하지 않는다.
- 게임 데이터 내부 ID로 연결하며 표시 언어는 계산과 분리한다.

## 데이터 접근 설계
- 초기에는 DB 연결, ORM 및 마이그레이션 의존성을 사용하지 않는다.
- GameDataRepository 인터페이스와 JsonGameDataRepository 구현체를 분리한다. 시작 시 JSON을 검증하고 메모리 인덱스에 적재한다. 누락/손상 데이터는 명시적 오류로 처리한다.
- PoB2 원본 Lua 계산 데이터는 그대로 사용하며 UI 검색/표시에 필요한 데이터만 JSON으로 추출한다.
- 향후 DB 구현체를 추가할 수 있도록 서비스는 저장 매체에 의존하지 않는다. DB 자동 fallback은 MVP에 포함하지 않는다.
- 프로그램 설정은 JSON 또는 YAML로 관리한다.

## 데이터 출처 및 수집 설계
| 데이터 | 우선 출처 |
|---|---|
| 실제 캐릭터 | GGG 공식 API (권한 및 카카오 지원 검증 필요) |
| 패시브 좌표/연결/이미지 | [GGG 공식 트리 export](https://github.com/grindinggear/poe2-skilltree-export) |
| 장비/옵션/젬 | 게임 파일 추출 및 PoB2 참조 데이터 |
| 한국어/영어 명칭과 설명 | 게임 언어 파일 추출 및 내부 ID 매핑 |
| 몬스터/소환수 | PoB2 및 게임 파일 추출 |
| DPS | PoB2 우선, 필요한 미지원 계산 자체 구현 |
| 교차 검증 | PoE2DB (참고용, 런타임 의존성 없음) |

- 게임 파일 추출 후보: [pathofexile-dat](https://github.com/SnosMe/pathofexile-dat), [dat-schema](https://github.com/poe-tool-dev/dat-schema), [LibGGPK2](https://github.com/aianlinb/LibGGPK2). 실제 호환성과 사용 조건은 PoC에서 확인한다.
- 공식 export의 JSON, 노드 좌표/연결, 이미지 아틀라스 및 프레임 매핑을 검증하고 로컬 참조 데이터로 변환한다. PassiveNode 모델 후보: id, x, y, neighbors, nodeType, iconKey, classId, ascendancyId, localizedText, stats.
- 수집/변환과 런타임 조회를 분리한다. 로컬 JSON 및 이미지로 트리 조회와 편집이 가능하도록 하며 노드 조작 시 외부 호출하지 않는다.
- 원본 출처와 데이터 호환성 확인 정보를 기록하고 누락/불일치 시 경고한다. 자동 패치별 버전 관리 기능은 여전히 향후 범위다.
- 공식 리소스 및 게임 파일 추출물의 사용/재배포 조건 확인 전에는 원본 이미지나 추출물을 공개 저장소에 커밋하지 않는다. 필요하면 사용자 로컬에서 확보한다.
- PoE2DB의 내부 수집 방식은 확인되지 않았으며 이를 전제로 설계하지 않는다. 사이트 스크래핑을 필수 기능으로 두지 않는다.
- 그래픽 렌더러는 React + PixiJS를 우선 후보로 검증한다. 실패 시 Canvas/SVG 또는 목록 보기로 대체한다.

## 편집 및 소환수 지원 상세
- 패시브: 할당 목록, 전체 검색, 한영 검색, 할당/해제, 노드 ID와 연결 정보 유지. 연결 및 할당 가능 여부 검증은 게임 규칙 데이터 확보 후 구현한다. 그래픽 트리와 목록은 동일한 작업 빌드 상태를 공유한다. 직업 시작점, 전직, 연결 경로, 포인트 및 특수 할당 규칙을 검증하며 미지원 규칙은 명시한다.
- 장비: 게임 복사 텍스트 파싱 및 기본 장비 선택/옵션 추가·삭제·수치 수정 모두 지원. 두 방식은 동일 Equipment 모델로 변환하며 파싱 불가 옵션은 경고한다.
- 소환수: PoB2가 계산을 지원하는 모든 소환수를 MVP 대상으로 한다. 이름, 수량, 사용 스킬, 정신력 점유량, 개체당 DPS, 전체 기여 DPS를 지원 가능한 범위에서 표시한다. 실제 지원 목록은 PoC에서 확인한다.

## 상세 능력치 및 출처
- 기본/자원/방어/공격/주문/피해 유형/치명타/소환수/기타 분류. 데이터에 따라 동적으로 항목 표시.
- 근접, 투사체, 물리/원소/카오스 피해, 공격/시전 속도, 소환수 피해/속도/생명력/점유 효율 등 지원 가능한 수치를 조회한다.
- StatDetail: statId, category, value, unit, scope, skillId(선택), status, contributions[].
- StatContribution: sourceType, sourceId, sourceLabel, value, modifierType, condition, applicability. 출처는 패시브, 전직, 장비, 스킬 젬, 보조 젬 등을 구분한다.
- 동일 적용 범위의 증가/감소는 합산하고 증폭/감폭은 각각 곱연산으로 구분한다. 서로 다른 적용 범위나 조건을 무조건 합산하지 않는다.
- 조건부 옵션은 조건 및 적용 여부(적용/미적용/불명)를 표시한다. 사용자 지정 전투 조건 편집은 여전히 향후 범위.
- PoB2 계산 결과와 상세 내역을 우선 활용하며 추출 가능 범위는 PoC에서 확인한다. 미지원/출처 불명은 명시하고 추정값을 확정값으로 표시하지 않는다.
- CalculationResult에 statDetails를 추가하는 방향으로 설계한다.

## REST API 초안
| Method | Path | 역할 |
|---|---|---|
| POST | /api/v1/characters/import | 식별자 및 조회 방식으로 캐릭터 가져오기 |
| GET | /api/v1/game-data/passives | 패시브 조회 |
| GET | /api/v1/game-data/gems | 젬 조회 |
| GET | /api/v1/game-data/items | 장비 조회 |
| GET | /api/v1/game-data/minions | 소환수 조회 |
| POST | /api/v1/calculations | 전체 작업 빌드 전달 및 스펙/DPS 계산 |
| GET | /api/v1/health | 로컬 서비스 상태 |
외부 GGG API 경로는 검증 전 확정하지 않는다. 자동 계산은 입력 안정화 후 요청(예: 500ms), 오래된 응답 무시. 수동 계산은 동일 API 사용.

## 화면
캐릭터 불러오기, 종합 스펙, 패시브, 스킬/보조 젬, 장비, DPS 결과, 언어 선택, 자동/수동 계산 전환. 입력 오류, API 제한, 엔진 미지원 및 계산 실패를 구분한다.

## 기술 검증 및 개발 순서
1. GGG API 인증, 카카오 계정 및 타인 공개 캐릭터 조회 범위 확인. 미지원 시 PoB2 빌드 가져오기 및 수동 입력 검토.
2. PoB2 headless 실행, Lua 의존성, 라이선스 및 소환수 계산 결과 추출 검증. Node.js child_process 호출 및 JSON 반환 검증. stdout 응답과 stderr 로그 분리, 타임아웃 및 종료 코드 처리, 셸 없이 인자 전달 검증.
3. 공식 트리 export 구조/이미지 사용 조건, 게임 파일 추출 및 한영 ID 매핑, PoB2 노드 ID 호환성 검증. 그래픽 렌더링 및 할당 규칙 PoC.
4. 프로젝트 기본 구조 및 JSON Repository 구성.
5. 캐릭터 가져오기 및 편집 UI(그래픽 트리 및 목록 동기화 포함).
6. 소환수 계산 연동, 자동/수동 계산, 오류 처리.
7. 테스트: 동일 빌드의 PoB2 결과와 비교, 미지원 스킬 및 합산 검증.
8. 향후 기능 확장.

## 미확정 사항
캐릭터 API 및 PoB2 실행 가능성은 아직 실증하지 않았다. 구체적인 프레임워크 버전, PoB2 실행 방식, 가져오기 지원 범위는 PoC 후 확정한다. 전체 DPS는 중복 기여를 피하고 합산 가능 여부가 불명확하면 경고를 표시한다.

## 변경 이력
- v0.1: 초기 요구사항 및 아키텍처.
- v0.2: DB 없는 JSON/메모리 방식 및 Repository 확장 구조 확정. 목록 기반 패시브 편집, 두 가지 장비 입력 방식, PoB2 지원 소환수 전체를 MVP 대상으로 확정.

- v0.3: 상세 공격/소환수 능력치, 출처, 계산 유형, 적용 범위, 검색 및 조건 표시를 MVP에 추가.

- v0.4: 데이터 출처 분리, 로컬 리소스 수집 설계 및 그래픽 패시브 트리 MVP 편입.

- v0.5: 사용자 승인에 따라 Java/Spring Boot 대신 Node.js/TypeScript/Fastify 및 npm workspaces 채택. 공통 모델과 프로세스 연동 설계 추가.
