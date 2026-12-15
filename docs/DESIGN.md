# poe2DPS 설계 v0.1

상태: 초안. 기술 검증 전이며 구현 코드는 포함하지 않는다.

## 목적
실제 PoE2 캐릭터의 패시브, 스킬 젬, 보조 젬, 장비를 가져와 조회 및 수정하고 스킬별 및 전체 DPS를 계산한다. 소환수부터 지원하고 전체 직업으로 확장한다.

## 기술 및 운영
- 확정: 로컬 웹, Java, Spring Boot, React + TypeScript, MySQL 또는 MariaDB, 한국어/영어, PoB2 우선 활용 및 필요한 계산 자체 구현.
- 추천(미확정): Java 21, Gradle, Vite, Spring Data JPA, Flyway, i18next, OpenAPI.
- 개발 포트: UI 5173, API 8080 (제안). 배포 시 Spring Boot에서 정적 UI 제공. 기본 바인딩은 loopback.
- 모듈러 모놀리스. PoB2 Lua 실행은 별도 프로세스 어댑터로 검증한다.

## MVP 요구사항
| ID | 기능 |
|---|---|
| F-001 | 로컬 웹 UI |
| F-002 | 계정/캐릭터 식별자 입력 |
| F-003 | 가능한 캐릭터 조회 방식 지원 (권한 및 API 검증 필요) |
| F-004 | 직업, 전직, 레벨, 기본 스펙 표시 |
| F-005~008 | 패시브, 스킬 젬, 보조 젬, 장비 조회 |
| F-009~012 | 패시브, 젬, 보조 젬, 장비 및 옵션 수정 |
| F-013 | 캐릭터 스펙 계산 |
| F-014 | 소환수 및 스킬별 DPS |
| F-015 | 동시에 기여 가능한 소환수 DPS 합산 |
| F-016~017 | 자동 및 수동 재계산 |
| F-018 | 한국어/영어 전환 |

## 제외 및 향후 계획
원본/가상 빌드 분리 관리, 변경 전후 비교, 사용자 지정 전투 조건, 세부 DPS 분류 및 가동률 모델, 패치별 데이터 및 엔진 버전 관리, 빌드 저장/불러오기, 다중 빌드 비교, 전체 직업 지원. 초기에는 편집 가능한 단일 작업 빌드만 메모리에 유지하며 새로고침/종료 시 유실 가능. 계산 조건은 엔진 기본값을 사용하고 결과에 표시한다. 기본 합산은 이론값이며 실제 전투 DPS를 보장하지 않는다. 미지원 계산은 0이 아닌 미지원으로 표시한다.

## 구조
```
backend/    Spring Boot
frontend/   React TypeScript
engine/     PoB2 실행 어댑터 및 자체 계산 확장
docs/       설계 및 검증 기록
```
Backend 모듈: character, importer, gamedata, build, calculation, localization.
데이터 흐름: 식별자 입력 -> ImportProvider -> 정규화 Build DTO -> UI 편집 -> CalculationRequest -> PoB2Adapter -> CalculationResult -> UI.
PoB2 원본은 별도 의존성으로 관리하고 라이선스 검증 후 배포한다.

## 데이터 모델 (초안)
- Character: accountIdentifier, characterIdentifier, realm, classId, ascendancyId, level
- Build: character, passiveNodeIds, skillGroups, equipment
- SkillGroup: skillId, level, quality, supports[], minionId, minionCount
- Equipment: slot, baseId, itemText, modifiers[]
- CalculationResult: characterStats, skillResults[], totalDps, warnings[], calculationStatus
- SkillResult: skillId, minionId, perMinionDps, minionCount, contributionDps, status
- DB: game_item, game_gem, game_passive, game_minion, game_translation (게임 참조 데이터만; 실제 스키마는 데이터 검증 후 확정).
- 캐릭터 및 빌드는 DB에 저장하지 않는다. OAuth 토큰은 로그/저장소에 기록하지 않는다.
- 게임 데이터 내부 ID로 연결하며 표시 언어는 계산과 분리한다.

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
2. PoB2 headless 실행, Lua 의존성, 라이선스 및 소환수 계산 결과 추출 검증. Java 프로세스 호출 및 JSON 반환 검증.
3. 게임 데이터 추출 및 한영 ID 매핑 검증.
4. 프로젝트 기본 구조 및 DB 구성.
5. 캐릭터 가져오기 및 편집 UI.
6. 소환수 계산 연동, 자동/수동 계산, 오류 처리.
7. 테스트: 동일 빌드의 PoB2 결과와 비교, 미지원 스킬 및 합산 검증.
8. 향후 기능 확장.

## 미확정 사항
캐릭터 API 및 PoB2 실행 가능성은 아직 실증하지 않았다. DB 제품, 구체적인 프레임워크 버전, PoB2 실행 방식, 가져오기 지원 범위는 PoC 후 확정한다. 전체 DPS는 중복 기여를 피하고 합산 가능 여부가 불명확하면 경고를 표시한다.
