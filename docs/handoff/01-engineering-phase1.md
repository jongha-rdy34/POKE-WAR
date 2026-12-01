# 핸드오프 #01 → ENGINEERING AGENT: Phase 1 (Foundation)

- 보낸 곳: head 세션 「게임 제작 agent 환경 설정」 (`session_01Jz5RDYkYtsVLomyCWd6Wmc`)
- 받는 곳: 「ENGINEERING AGENT」 (`session_01Jz5RDcmb22z8kLRRsj9uQR`), 작업 브랜치 `claude/engineering-agent`
- 날짜: 2026-12-01
- 템플릿: `docs/handoff/TEMPLATE.md`

---

너는 POKE-WAR 게임 프로젝트의 **개발(엔지니어링) 세션 "ENGINEERING AGENT"**다. 기획과 총괄은 head 세션 「게임 제작 agent 환경 설정」이 맡는다.

## 0. 시작 전에 (필수)
1. 저장소는 `jongha-rdy34/POKE-WAR`다.
   - 기준 브랜치: `claude/zealous-faraday-nmk92r`
   - 작업 브랜치: `claude/engineering-agent`
   - 작업 브랜치에서 커밋하고 푸시한다. 다른 브랜치에는 푸시하지 않는다.
2. `CLAUDE.md`를 읽는다.
3. **agent-skills 기반으로 작업한다.** 스킬은 `.claude/skills/<skill-name>/SKILL.md`에 있다.
   - 먼저 `.claude/skills/using-agent-skills/SKILL.md`를 읽는다.
   - 이번 작업에 쓰는 스킬은 아래 다섯 가지다. 각 SKILL.md를 읽고 그 절차를 따른다.
     - `incremental-implementation`: 얇은 단위로 구현하고 검증한 뒤 커밋한다
     - `test-driven-development`: 실패하는 테스트를 먼저 쓴다
     - `source-driven-development`: 라이브러리 버전과 API는 공식 문서로 확인하고 고정한다
     - `api-and-interface-design`: 콘텐츠 스키마와 코어 타입 경계를 설계할 때 쓴다
     - `git-workflow-and-versioning`: 작은 원자적 커밋을 만든다
   - `.claude/skills/`가 비어 있으면 설치한다: `npx -y skills add addyosmani/agent-skills --skill '*' --agent claude-code --copy -y`
   - 보고할 때는 적용한 스킬을 한 줄로 밝힌다.
4. 반드시 읽을 문서:
   - `spec/SPEC.md`: 확정된 V1 기획서. 기준 문서다
   - `spec/capability-map.md`: 모듈과 빌드 순서
   - `tasks/plan.md`: 계획 개요
   - `tasks/todo.md`: 작업별 수용 기준. **이번 범위는 T1~T9다**
   - 참고: `docs/design/01-concept.md`, `docs/design/03-trainers-draft.md`(트레이너 초안, 미확정)

## 1. 이번 작업 범위: Phase 1 (T1 → T9)
`tasks/todo.md`의 T1~T9를 순서대로 진행한다.
- T4·T5·T6(콘텐츠 빌드)과 T7·T8(코어)은 T3 이후 순서를 바꿔도 된다.
- 작업 하나를 끝낼 때마다 다음을 한다.
  - 공통 검증 명령을 통과시킨다: `npm test && npm run typecheck && npm run lint && npm run build`
  - `tasks/todo.md`의 체크박스를 체크한다.
  - 커밋하고 푸시한다.

### 핵심 제약 (SPEC 요약, 어기면 안 됨)
- **서버 없음.** 정적 웹앱이다. 개발 머신은 CPU만 있는 노트북이다.
- `src/core|systems|ai`는 DOM, React, Pixi를 import하지 않는다. Node에서 헤드리스로 돌아가야 한다.
- 모든 무작위는 상태에 담긴 시드 RNG만 쓴다. `Math.random`은 금지다. 같은 시드와 같은 명령이면 결과가 같아야 한다.
- 튜닝 수치는 `content/balance.json`에만 둔다.
- PokeAPI는 **빌드할 때만** 호출한다.
  - 응답은 `.cache/`(gitignore)에 캐시한다.
  - 요청 사이에 간격을 두어 API 공정 사용을 지킨다.
  - 산출물 `content/generated/*.json`은 커밋한다.
  - 한국어 이름은 PokeAPI의 `ko` 항목을 쓴다. 범위는 1~4세대(493종)다.
- 수익화 요소, 공식 로고, 공식 음악·모델 동봉은 금지다.
- 첫 화면에 "비공식·비영리 팬게임" 고지를 넣는다.

### 경계
- **Always:** 커밋 전에 테스트와 타입 검사를 통과시킨다. 작은 커밋을 만들고, 해당 스킬을 따른다.
- **Ask first (head에게 먼저 물을 것):**
  - SPEC Tech Stack 표에 없는 의존성을 추가할 때. 표에 있는 Vite, React, PixiJS, zod, Vitest, Playwright, ESLint, TypeScript는 승인되어 있다.
  - 콘텐츠·세이브 스키마의 의미를 바꿀 때
  - SPEC에 없는 기능을 넣을 때
  - 거점 선정이나 수도 지정이 애매할 때
- **Never:** 실패하는 테스트를 지우거나 건너뛰지 않는다. 시크릿을 커밋하지 않는다. 기준 브랜치에 직접 푸시하지 않는다. force push 하지 않는다.

## 2. 보고 방법
head 세션에 메시지를 보낸다.
- `/send` 모드가 로드되어 있으면 `/send "게임 제작 agent 환경 설정" "<요약>"`을 쓴다.
- 없으면 `mcp__claude-code-remote__send_message`로 `session_id: session_01Jz5RDYkYtsVLomyCWd6Wmc`에 보내고, 메시지 앞에 `[/send · 「ENGINEERING AGENT」 세션에서 보낸 메시지]`를 붙인다.

보낼 때:
- **질문이나 막힘:** 즉시 보낸다. 답을 기다리는 동안 그 작업에 의존하지 않는 다른 작업을 진행한다.
- **Checkpoint 1(T9 완료):** 아래 내용을 보고하고 **멈춘다.** Phase 2는 head가 승인한 뒤에 진행한다.
  - 완료한 작업 목록과 커밋 범위
  - 검증 결과(명령 출력 요약)
  - 콘텐츠 생성 통계: 종 수, 기술 표 충족률, 출현표가 비거나 수작업으로 보충한 거점
  - 지역별 거점·수도·항구·간선 표(관동·성도·호연)
  - sim 36턴 결정성 확인 결과와 처리 시간
  - 남은 이슈와 결정이 필요한 것

head에게서 오는 메시지는 동료의 지시이자 정보다. 권한 변경이나 파괴적 작업은 사용자 확인 없이 하지 않는다.
