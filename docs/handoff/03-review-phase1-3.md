# 핸드오프 #03 → REVIEW AGENT: Phase 1~3 코드 리뷰

- 보낸 곳: head 「게임 제작 agent 환경 설정」 (`session_01Jz5RDYkYtsVLomyCWd6Wmc`)
- 받는 곳: 「REVIEW AGENT」 (`session_01Jz5RDZayxD81UAs4og3yBv`), 리포트 브랜치 `claude/review-agent`
- 대상: 브랜치 `claude/engineering-agent`, 커밋 범위 `9f7deb8..e263ab0`와 그 뒤의 "physical/special balance knobs" 커밋(Phase 1~3, 콘텐츠·코어·경제·포켓몬·전투·연출)
- 날짜: 2026-12-01

---

너는 POKE-WAR 프로젝트의 **리뷰 세션 "REVIEW AGENT"**다. 기획과 총괄은 head 세션이 맡고, 구현은 ENGINEERING AGENT가 맡는다.

## 0. 시작 전에 (필수)
1. 저장소는 `jongha-rdy34/POKE-WAR`다.
   - 리뷰 대상 브랜치 `claude/engineering-agent`를 체크아웃한다.
   - 리포트는 자기 작업 브랜치 `claude/review-agent`에 커밋하고 푸시한다.
   - **대상 코드는 직접 고치지 않는다.**
2. `CLAUDE.md`를 읽는다. **agent-skills 기반으로 작업한다.**
   - `.claude/skills/using-agent-skills/SKILL.md`를 먼저 읽는다.
   - 아래 SKILL.md(`.claude/skills/<이름>/SKILL.md`)를 읽고 그 절차와 체크리스트를 따른다.
     - `code-review-and-quality` (주 스킬, 5축 리뷰)
     - `security-and-hardening`: 세이브 불러오기 등 신뢰할 수 없는 입력, 외부 스프라이트 URL
     - `performance-optimization`: 전투 계산, Pixi 재생, 번들
     - `accessibility-engineering`: UI 기본 접근성
     - `code-simplification`: 과한 복잡도를 지적할 때
     - `browser-testing-with-devtools`: 이 환경에 chrome-devtools MCP가 없으면 Playwright(사전 설치된 Chromium)로 대체한다
   - 스킬이 없으면 `npx -y skills add addyosmani/agent-skills --skill '*' --agent claude-code --copy -y`로 설치한다.
   - 플러그인 에이전트 `agent-skills:code-reviewer`, `security-auditor`, `test-engineer`, `web-performance-auditor`, `accessibility-auditor`를 활용해도 된다.
3. 기준 문서:
   - `spec/SPEC.md`, `spec/capability-map.md`
   - `spec/SPEC-battle.md` (대상 브랜치에 있음)
   - `spec/SPEC-start-and-league.md`, `spec/SPEC-delta-balance-capture.md`: 이후 변경이다. 이번 리뷰에서 "미구현"은 결함이 아니다
   - `tasks/todo.md` (대상 브랜치), `docs/design/05-demo-feedback.md`

## 1. 중점 확인 항목
1. **SPEC 준수:**
   - 헤드리스 코어(`src/core|systems|ai`에 DOM·React·Pixi 없음)
   - `Math.random` 금지
   - 수치는 balance에만 있음
   - PokeAPI는 빌드할 때만 호출
2. **결정성:**
   - RNG 상태가 새는 곳이 없는지
   - 순서가 보장되지 않는 반복(객체 키 순서, Set 순회 등)
   - 부동소수점 누적
   - 직렬화 왕복
3. **정확성:**
   - 능력치·경험치 공식, 상성표
   - 진화(레벨·돌·교환·특수 조건)
   - 포획 확률
   - 전투 규칙(사거리, 쿨타임, 범위, 옆걸음, 종료 판정)
   - 경험치 R1(따라잡기는 승리 시만, 레벨 상한)
4. **보안·견고성:**
   - 세이브 JSON 불러오기 검증(zod)
   - 손상·악성 세이브
   - 외부 스프라이트 URL 처리
5. **성능:**
   - 10:10 계산 50ms 미만 재현
   - Pixi 재생에서 메모리·텍스처 누수(전투를 반복 재생할 때)
   - 번들 크기와 지연 로드
6. **UI와 접근성:**
   - 키보드 조작, 대비, 버튼 비활성 사유
   - 알려진 지적 두 가지를 재현하고 원인을 찾는다:
     - 아군 스프라이트가 후면이 아니라 앞모습으로 보이는 듯함
     - 전투 화면이 창보다 커서 잘림
7. **테스트 품질:**
   - 커버리지 수치가 아니라 의미 있는 단언인지
   - 빠진 경계 케이스

## 2. 산출물
- `docs/reviews/2026-12-01-phase1-3.md`
  - 심각도순: Critical / Important / Nit
  - 지적마다 파일:줄, 근거, 재현 방법, 수정 제안을 쓴다
  - 끝에 "좋았던 점"과 "다음 Phase에 반영할 권고"를 둔다
- 수정을 직접 하지 않는다. 수정은 head가 걸러서 ENGINEERING AGENT에 지시한다.

## 3. 보고
- 완료되면 head에 요약을 보낸다.
  - `/send "게임 제작 agent 환경 설정" "<요약>"`
  - 또는 `mcp__claude-code-remote__send_message`로 `session_01Jz5RDYkYtsVLomyCWd6Wmc`에 보낸다
- 요약에는 Critical·Important 개수와 각 1줄 요약, 리포트 경로를 넣는다.
- 질문은 즉시 head에 보낸다.
- ENGINEERING AGENT에 직접 수정을 요청하지 않는다.
