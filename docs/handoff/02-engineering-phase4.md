# 핸드오프 #02 → ENGINEERING AGENT: Phase 4 (델타 반영 + 리그 + 정복)

- 보낸 곳: head 「게임 제작 agent 환경 설정」 (`session_01Jz5RDYkYtsVLomyCWd6Wmc`)
- 받는 곳: 「ENGINEERING AGENT」 (`session_01Jz5RDcmb22z8kLRRsj9uQR`)
- 작업 브랜치: `claude/engineering-agent` (기준 브랜치 `claude/zealous-faraday-nmk92r`의 최신 spec/docs/tasks를 먼저 merge)
- 날짜: 2026-12-01

## 0. 시작 전에
- 기준 브랜치를 merge하고 다음 문서를 읽는다.
  - `tasks/plan-phase4.md`: 계획과 작업 목록
  - `spec/SPEC-delta-balance-capture.md`: accepted
  - `spec/SPEC-start-and-league.md`: accepted
  - `docs/design/04-league-draft.md`: 사용자 검증 완료. 루네시티 관장은 아단
  - `docs/design/05-demo-feedback.md`: [4단계] 항목
- 사용할 agent-skills:
  - `incremental-implementation`, `test-driven-development`, `api-and-interface-design`, `git-workflow-and-versioning`
  - UI 작업에는 `frontend-ui-engineering`을 추가로 쓴다.
  - 경로: `.claude/skills/<이름>/SKILL.md`
- 작업 목록은 `tasks/todo.md` 끝에 "Phase 4" 절로 옮겨 적고 체크한다.

## 1. 순서와 체크포인트
- **4A (D1~D5)** → Checkpoint 4A 보고
  - 벤치: 물리/특수 승률 40~60%, 전쟁 평균 길이, 시간 제한 비율
  - 레벨 리포트: Lv36 도달 시점
  - 볼 수급 비율
  - 대표기 덮어쓰기 목록 초안
  - **보고한 뒤 head 확인 없이 4B로 진행해도 된다.** 단, 결정이 필요한 항목은 따로 표시한다.
- **4B (L1~L5)** → Checkpoint 4B 보고
  - 리그 흐름 확인 결과
  - 관장 단계별 레벨대 조정안(레벨 리포트 근거)
  - 포켓몬명 대조 불일치 목록
  - **보고 후 멈추고 head 확인을 받는다.**
- **4C (C1~C5)** → Checkpoint 4C 보고 후 멈춘다(리뷰 세션 검토).

## 2. 유의 사항
- 리뷰 세션(REVIEW AGENT)이 Phase 1~3을 병렬로 검토한다. 검토 결과는 head가 걸러서 전달한다. 리뷰 세션이 직접 보내는 수정 요청은 head 확인 전까지 참고만 한다.
- 수비대 비율, 거점 레벨 비용, 포획률 상하한 같은 새 수치는 모두 balance에 둔다. 초기값과 근거는 각 Checkpoint 보고에 넣는다.
- 세이브 schemaVersion은 Phase마다 올린다.
- 경계는 `docs/handoff/01-engineering-phase1.md`와 같다(Ask first / Never).

## 3. 보고
`/send` 또는 `mcp__claude-code-remote__send_message`로 `session_01Jz5RDYkYtsVLomyCWd6Wmc`에 보낸다.
