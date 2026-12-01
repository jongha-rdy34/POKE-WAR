# 핸드오프 #05 → ENGINEERING AGENT: Phase 5 (분란·봉기 + 트레이너)

- 보낸 곳: head 「게임 제작 agent 환경 설정」 (`session_01Jz5RDYkYtsVLomyCWd6Wmc`)
- 받는 곳: 「ENGINEERING AGENT」 (`session_01Jz5RDcmb22z8kLRRsj9uQR`), 작업 브랜치 `claude/engineering-agent`
- 날짜: 2026-12-01

## 0. 시작 전에
- 기준 브랜치 최신을 merge한다.
- 다음 문서를 읽는다.
  - `tasks/plan-phase5.md`: **승인됨.** 설계 기본값 U1~U9와 T1~T7을 그대로 쓴다
  - `docs/design/03-trainers-draft.md`: **5단계 기준으로 채택됨**
  - `spec/SPEC.md`: 안정도·긴장도 행
  - `docs/design/04-league-draft.md`
- 사용할 agent-skills: `incremental-implementation`, `test-driven-development`, `api-and-interface-design`, `frontend-ui-engineering`, `git-workflow-and-versioning`. 경로는 `.claude/skills/<이름>/SKILL.md`다.
- 작업 목록은 `tasks/todo.md`에 "Phase 5" 절로 옮겨 적는다.

## 1. 순서와 체크포인트
- **5A** (U-1 ~ U-4) → 보고하고 계속 진행
  - 보고 항목: sim 반란 빈도, 점령지 유지 가능성
- **5B** (B-1 ~ B-4) → 보고하고 계속 진행
  - 보고 항목: 봉기 발생 월과 횟수, 3년 안에 대봉기가 난 판의 비율
- **5C** (R-1 ~ R-6) → 보고하고 **멈춘다**
  - 특수 보스 엔트리 초안(T2)은 `docs/design/04-league-draft.md`에 "특수 보스" 절로 추가한다
  - 포켓몬명은 PokeAPI ko와 대조한다
  - 사용자 확인용 목록을 보고에 넣는다

## 2. 유의 사항
- 능력, 퀘스트, 반란 세력, 봉기 전설 후보는 모두 **콘텐츠 데이터로 구동**한다. 트레이너 문서가 바뀌어도 데이터만 고치면 되게 만든다.
- 새 수치는 모두 balance에 둔다. 초기값과 근거를 체크포인트 보고에 넣는다.
- 세이브 schemaVersion은 Phase 5 안에서 올리고, 이전 세이브를 옮기는 처리와 검증을 함께 넣는다.
- 호연 독주 밸런스는 건드리지 않는다. 사용자가 플레이한 뒤 정한다.
- 리뷰는 사용자 지시가 있을 때만 Codex로 한다(GitHub 이슈로 결과를 받음).
- 경계(Ask first / Never)는 `docs/handoff/01-engineering-phase1.md`와 같다.

## 3. 보고
`/send` 또는 `mcp__claude-code-remote__send_message`로 `session_01Jz5RDYkYtsVLomyCWd6Wmc`에 보낸다.
