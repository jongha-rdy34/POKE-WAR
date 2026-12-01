# 핸드오프 #04 → Codex 리뷰: Phase 4 + 지난 지적(RF1~RF6) 회귀 검증

- 작성: head 「게임 제작 agent 환경 설정」, 2026-12-01
- 리뷰어: Codex (사용자가 직접 실행)
- 대상: `claude/engineering-agent`
  - 범위: `e263ab0`(Phase 3 끝) 이후 ~ **리뷰 시작 시점의 최신 커밋**
  - 작성 시점 최신은 `ca6d49d`이고, 4C(정복)는 진행 중이다
  - 권장 시점: Checkpoint 4C 완료 후. 그 전에 돌리면 4C는 "진행 중"으로 표시하고 리뷰에서 뺀다
- 이전 리뷰: `claude/review-agent` 브랜치 `docs/reviews/2026-12-01-phase1-3.md`(Critical 0 · Important 6 · Nit 15)
  - 재현 스크립트: 같은 브랜치 `docs/reviews/probes/`

---

## 아래를 Codex에 그대로 붙여 넣는다

너는 POKE-WAR 프로젝트(포켓몬 IP를 쓴 비영리 브라우저 4X 전략 팬게임, TypeScript/Vite/React/PixiJS, 서버 없음)의 **코드 리뷰어**다. 대상 코드는 고치지 않고 **리뷰 리포트만** 만든다.

### 0. 준비
1. 저장소 `jongha-rdy34/POKE-WAR`에서 브랜치 `claude/engineering-agent`를 체크아웃한다. 리뷰한 커밋 SHA를 리포트에 적는다.
2. `AGENTS.md`와 `CLAUDE.md`를 읽는다.
3. **agent-skills 기반으로 리뷰한다.**
   - `.claude/skills/using-agent-skills/SKILL.md`를 먼저 읽는다.
   - 아래 SKILL.md의 절차와 체크리스트를 따른다. 경로는 `.claude/skills/<이름>/SKILL.md`다.
     - `code-review-and-quality`: 주 스킬, 5축 리뷰
     - `security-and-hardening`: 세이브 불러오기, 외부 스프라이트 URL
     - `performance-optimization`: 전투 계산, 재생, 번들
     - `accessibility-engineering`: UI
     - `test-driven-development`: 테스트 품질 판단 기준
     - `code-simplification`: 과한 복잡도
   - 리포트 맨 위에 적용한 스킬을 한 줄로 적는다.
4. 기준 문서(이 순서로 우선한다):
   - `spec/SPEC.md`
   - `spec/SPEC-start-and-league.md`
   - `spec/SPEC-delta-balance-capture.md`: 1절은 다음 문서로 대체됨
   - `spec/SPEC-delta-exp-gender.md`
   - `spec/SPEC-delta-partner-moves.md`
   - `spec/SPEC-battle.md`(대상 브랜치)
   - `tasks/plan-phase4.md`, `tasks/todo.md`(대상 브랜치)
   - `docs/design/04-league-draft.md`, `docs/design/06-moves-table.md`
5. 검증 명령:
   - `npm ci`
   - `npm run verify`: 테스트, 커버리지, 타입 검사, lint, 빌드
   - `npm run test:e2e -- --trace off`: Chromium이 없으면 `npx playwright install chromium`
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --battle-bench`

### 1. 리뷰 범위와 중점
**A. 지난 지적 회귀 검증 (RF1~RF6)**
- `claude/review-agent` 브랜치의 `docs/reviews/probes/`를 대상 체크아웃에 복사하고 README대로 실행한다.
- `mutate.sh`의 변이 문자열은 옛 코드 기준이다. 찾지 못하는 항목은 새 코드에 맞게 고쳐서 돌린다.
- 지적마다 **해결 / 부분 해결 / 미해결**로 판정한다.

| 지적 | 확인할 것 |
| --- | --- |
| I1 | 1280×720, 1366×768에서 전투 화면 컨트롤이 창 안에 있음 |
| I2 | 악성·손상 세이브를 거부함 |
| I3 | 변이 테스트 7개가 모두 잡힘 |
| I4 | 분기 진화(배루키 무작위, 개무소, 성별 진화) |
| I5 | 방출 확인 |
| I6 | 진형 격자 접근성, 한국어 비활성 사유 |

**B. Phase 4 신규 코드** — 정확성과 기획서 일치 여부를 본다.
1. **경험치:** 출전 전원(기절 포함)이 받는다. 쓰러뜨린 적 수에 비례하고 레벨차 보정이 붙는다. 상한은 3구간(+8/+5/+3)이다. 기준 예시는 "3마리 쓰러뜨리고 패배 ≈ +3, 8마리 쓰러뜨리고 승리 ≈ +8"이다. 악용 경로(약한 적 사냥, 일부러 지기)가 남아 있는지 본다.
2. **전투:**
   - 사거리 대역 데미지는 근 1.4 / 중 1.2 / 원 0.72, 쿨타임은 근 ×0.85 / 중 ×1.0 / 원 ×1.15다.
   - 스피드 구간별 이동 칸 수(<50: 1, 50~89: 2, ≥90: 3), 여러 칸 이동의 결정성과 옆걸음
   - 물리·특수 판정, 기술표가 `06-moves-table.md`와 일치하는지, 빈칸 대체
   - **파트너 피카츄:** 별도 종, 진화하지 않음, 챔피언이 되면 볼트태클(돌진, 명중까지 무적, 쿨타임 ÷ 1.5)
3. **포획:**
   - 거점마다 월 1회, 거점 레벨 1~3에 비례해 횟수 증가
   - 포획률 공식, 프렌들리숍 보정, 볼 수급
   - 성별(원작 성비, 무성), 이로치 스프라이트
4. **리그:**
   - 트레이너별 시작 거점과 `homeNodeId`. 본거지(패배 판정)는 지역 수도다
   - 본대는 한 달에 1칸 이동, 체육관은 인접 거점에서만, 월 1회
   - 배지 단계별 엔트리(초 0~2 / 중 3~5 / 후 6~7)
   - 상록 체육관은 배지 7개 이후, 비주기 판에서는 그린
   - 휘웅·봄이의 노말 체육관 자동 클리어
   - 사천왕 연전(HP 이어짐, 750틱) → 트레이너별 챔피언(실버 판 심향의 붉은 갸라도스 이로치 포함)
   - 실패 패널티
5. **정복 (4C, 완료된 경우만):**
   - 부대 수 상한, 육로·지역 내부 수로·항구 해로 이동
   - 침공 자격(사천왕 이상), 수비대 생성
   - 수도를 잃은 뒤 3턴 카운트다운, 정복·기한 승리 판정, 소식지
6. **진화 특수 규칙:** 함께한 기간(6개월 − 연구 시설 레벨, 최소 1개월), 낮/밤(홀수/짝수 달), 껍질몬(빈자리와 볼이 있으면 추가 획득)
7. **SPEC 공통 제약:**
   - 헤드리스 코어(`src/core|systems|ai`에 DOM·React·Pixi 없음)
   - `Math.random` 금지
   - 수치는 `content/balance.json`에만 둠
   - PokeAPI 미러는 빌드할 때만 호출
   - 세이브 schemaVersion 증가와 구버전 세이브 이전(성별 보충)
8. **결정성:** 시드가 같으면 결과가 같다. 저장 → 불러오기 → 계속 진행한 결과가 연속 진행과 같다.
9. **성능:** 10:10 전투 계산 50ms 미만. AI 3진영의 1턴 처리 1초 미만. 재생을 반복해도 누수가 없다.
10. **테스트 품질:** 새 규칙마다 의미 있는 단언이 있는지 본다. 리그·정복·경험치 규칙에 변이를 몇 개 넣어 보고 테스트가 잡는지 확인한다(5~10개).

**C. 하지 않을 것**
- 대상 코드를 수정하거나 PR을 머지하지 않는다.
- 밸런스 수치의 좋고 나쁨을 판단하지 않는다. 다만 기획서 목표(전쟁 300~600틱, 시간 제한 15% 미만, 물리 승률 40~60%)를 벗어난 측정값은 보고한다.
- V2나 백로그(`docs/design/05-demo-feedback.md`의 [7단계], [V2]) 미구현은 결함으로 보지 않는다.

### 2. 산출물
- `docs/reviews/2026-12-0X-phase4-codex.md`(날짜는 실제 날짜)
  1. 판정(Approve / Request changes)과 Critical·Important·Nit 개수
  2. 리뷰한 커밋 SHA와 검증 명령 결과 요약
  3. RF1~RF6 회귀 판정표
  4. 지적 목록(심각도순): 파일:줄, 근거, 재현 방법, 수정 제안
  5. 좋았던 점, 다음 단계 권고
- 리포트와, 새로 만들었거나 고친 재현 스크립트(`docs/reviews/probes/`)를 **새 브랜치 `codex/review-phase4`**에 커밋하고 푸시한다.
  - 대상 브랜치와 기준 브랜치에는 푸시하지 않는다.
  - 브랜치를 만들 수 없으면 리포트 전문을 출력한다.
- 마지막에 사용자가 head에 붙여 넣을 수 있게 **10줄 이내 요약**을 출력한다. 요약에는 판정, Critical·Important 개수와 각 1줄, RF 회귀 결과, 리포트 경로를 넣는다.

---

## head 측 처리 (참고)
- 사용자가 Codex 요약을 head에 전달하면, head가 `codex/review-phase4` 리포트를 읽고 지적을 걸러 ENGINEERING AGENT에 수정 묶음으로 지시한다.
