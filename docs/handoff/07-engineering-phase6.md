# 핸드오프 #07 → ENGINEERING AGENT: Phase 6 (AI 진영)

- 보낸 곳: head 「게임 제작 agent 환경 설정」 (`session_01Jz5RDYkYtsVLomyCWd6Wmc`)
- 받는 곳: 「ENGINEERING AGENT」 (`session_01Jz5RDcmb22z8kLRRsj9uQR`), 작업 브랜치 `claude/engineering-agent`
- 시작 조건: **P5R 수정 묶음을 완료하고 요약을 보고한 뒤**
- 날짜: 2026-12-01

## 0. 시작 전에
- 기준 브랜치 최신을 merge한다.
- `tasks/plan-phase6.md`를 읽는다. **승인됨**이고, 설계 기본값 A1~A10에 **A7a~A7d 편향 제한**이 붙어 있다.
- agent-skills를 따른다. 경로는 `.claude/skills/<이름>/SKILL.md`다.
  - `incremental-implementation`
  - `test-driven-development`
  - `api-and-interface-design`
  - `performance-optimization`: 1턴 예산
  - `git-workflow-and-versioning`
- 작업 목록은 `tasks/todo.md`에 "Phase 6" 절로 옮겨 적는다.

## 1. 핵심 조건
- **사용자 조건: 성향은 기울기일 뿐이고 한쪽에만 쏠리면 안 된다.**
  - 실버가 승률 60%짜리 전투를 계속 걸어 연패하면 안 된다.
  - 악역이 연구 시설 하나에만 계속 투자하면 안 된다.
  - 이 조건은 영역 하한, 연패 억제, 수확 체감으로 구현하고 sim으로 검증한다(A7a~A7d).
- 진형은 사용자 규칙을 따른다. 전열은 근거리이면서 내구가 높고 2마리 이상, 중열은 기동대 또는 원거리 보조, 후열은 메인 원거리 딜러다. 같은 함수를 플레이어 자동 배치 추천에도 쓴다.
- AI는 공개 정보만 쓰고, 결정적이어야 하며, 1턴 처리는 1초 미만이어야 한다.
- 난이도(V2)와 호연 밸런스 조정은 하지 않는다.

## 2. 체크포인트
- **6A** (AI-1~AI-3) → 보고하고 계속 진행
- **6B** (AI-4~AI-9) → 보고하고 **멈춘다**. 보고에는 plan-phase6 "검증 기준"에 있는 측정값과 A7d 리포트를 모두 넣는다.

## 3. 보고
`/send` 또는 `mcp__claude-code-remote__send_message`로 `session_01Jz5RDYkYtsVLomyCWd6Wmc`에 보낸다.
