# Capability Map: POKE-WAR MVP (V1)

- 근거: `docs/design/01-concept.md`의 확정 사항, `spec/SPEC.md`
- 상태: **확정 (2026-12-01)**
- 모듈 id는 한 번 정하면 바꾸지 않는다. 모듈마다 상세 기획서는 `spec/SPEC-<id>.md`에 둔다.

| Module id | 책임 | 의존 |
| --- | --- | --- |
| `content` | 콘텐츠 팩 스키마·로더·검증. 포켓몬 종 데이터, 지역, 거점, 트레이너, 밸런스 수치 JSON, PokeAPI에서 팩을 만드는 빌드 스크립트 | — |
| `sim-core` | 게임 상태 모델, 시드 RNG, 명령(Command) 처리, 월 턴 파이프라인, 이벤트 로그, 직렬화 | `content` |
| `economy` | 자원 3+1종, 거점 생산, 수도 건물(레벨 1~5, 배지 해금), 유지비(열매) | `sim-core` |
| `roster` | 포켓몬 개체(레벨, 경험치, 체력 지속, 진화), 포획(월 3회 조우, 랜덤 확정 이벤트), 보유 상한, 훈련 | `sim-core`, `economy` |
| `battle` | 격자 전장 + 고정 틱 자동 전투 엔진(전쟁 10:10, 리그 6:6). 이동·사거리·쿨타임·범위기, 진형·역할·작전, 타입 상성, 지휘관 보정. 연출용 틱 로그 생성. 결정적 | `sim-core`, `roster` |
| `league` | 지역 리그(관장 8 → 사천왕 → 챔피언), 도전·실패 패널티, 침공 자격 | `battle` |
| `conquest` | 부대 이동(육로/해로), 침공, 거점 점령, 수도, 승패 판정 | `battle`, `league` |
| `unrest` | 지역 안정도, 반란군 생성, 세계 긴장도, 단계형 포켓몬 봉기 | `conquest`, `economy` |
| `trainers` | 트레이너(영웅) 능력·퀘스트 트리거와 보상, 특수 보스 NPC 이벤트, 전설 포켓몬 획득(세계에 하나) | `league`, `conquest`, `roster` |
| `ai` | AI 진영의 월별 의사결정(유틸리티 점수: 내정, 포획, 리그, 침공) | `economy`, `roster`, `league`, `conquest`, `unrest`, `trainers` |
| `persistence` | IndexedDB 저장, 세이브 JSON 내보내기·불러오기, 스키마 버전 | `sim-core` |
| `ui-shell` | React 관리 화면: 지도(단순 노드 그래프), 거점, 편성, 도감, 리그, 턴 진행, 이벤트 알림 | 위 코어 모듈 전부(읽기 + 명령 발행) |
| `battle-view` | PixiJS 전투 연출: 격자 위 스프라이트 이동, 사거리별 기술 이펙트(근접·투사체·범위), 배속·건너뛰기. `battle`이 만든 틱 로그를 재생만 한다 | `battle`(로그 형식), `content`(스프라이트 URL) |

## 의존 방향
`content` → `sim-core` → `economy` → `roster` → `battle` → `league` → `conquest` → `unrest` → `trainers` → `ai`

`persistence`, `ui-shell`, `battle-view`는 코어를 소비하기만 한다. 코어는 UI를 모른다.

## 빌드 순서 (세로 슬라이스)
1. `content` + `sim-core`: 빈 맵에서 턴이 넘어가고, 저장하고 불러온 상태가 같다
2. `economy` → `roster`: 자원이 쌓이고, 포켓몬을 포획하고, 레벨이 오른다
3. `battle` + `battle-view`: 부대 대 부대 전투가 계산되고 연출된다 (초기 플레이 가능한 데모)
4. `league` → `conquest`: 배지를 따고, 사천왕을 거쳐 다른 지역을 침공한다
5. `unrest` → `trainers`: 분란, 봉기, 영웅 능력, 퀘스트
6. `ai`: AI 진영이 같은 규칙으로 플레이한다
7. `persistence` 정식화, `ui-shell` 다듬기
8. **신오 지역 추가**(콘텐츠 + 연결 그래프) → AI 3진영으로 V1 완성

## 병렬 가능 지점
- `battle-view`는 `battle`의 라운드 로그 형식이 확정되면 `battle`과 병렬로 진행할 수 있다
- `content` 빌드 스크립트(PokeAPI)는 `sim-core`와 병렬로 진행할 수 있다
- 트레이너 콘텐츠(`docs/design/03-trainers-draft.md`)는 언제든 병렬로 진행할 수 있다
