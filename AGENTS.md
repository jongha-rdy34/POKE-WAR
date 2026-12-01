# AGENTS.md — POKE-WAR

Codex 등 Claude Code가 아닌 에이전트를 위한 안내다. 프로젝트 규칙의 원본은 **`CLAUDE.md`**이므로 먼저 읽는다.

- **agent-skills:** `.claude/skills/<skill-name>/SKILL.md`에 있는 평범한 마크다운 문서다. 어떤 에이전트든 읽고 따를 수 있다.
  - 시작점은 `.claude/skills/using-agent-skills/SKILL.md`다.
  - 해당 단계의 SKILL.md 절차를 따르고, 보고할 때 적용한 스킬을 한 줄로 밝힌다.
- **세션 역할:**
  - head(기획/총괄)는 Claude Code 세션이다.
  - 개발은 ENGINEERING AGENT가 맡고, 작업 브랜치는 `claude/engineering-agent`다.
  - 리뷰는 사용자가 지시할 때만 진행하며, 지시서는 `docs/handoff/`에 있다.
- **기준 문서:**
  - 기획서: `spec/SPEC.md`(V1 확정)
  - 기능 지도: `spec/capability-map.md`
  - 델타 기획서: `spec/SPEC-*.md`
  - 계획: `tasks/`
  - 설계 메모: `docs/design/`
- **연락 방식:** Claude Code 세션 사이의 메시지 기능(`/send`)은 Claude Code 전용이다. 다른 에이전트는 **저장소 파일(리포트)**로 결과를 남기고, 사용자가 head에 전달한다.

## Codex 리뷰 결과 전달 방식 (2026-12-01부터)
- 리뷰 결과는 **GitHub 이슈**로 올린다. 제목은 `<단계> Codex 리뷰 결과 (<SHA 7자리>)`, 본문은 판정·지적 요약·리포트 링크로 쓴다.
- 리포트 파일은 `codex/review-*` 브랜치의 `docs/reviews/`에 둔다.
- head는 이슈를 읽고 지적을 걸러 ENGINEERING AGENT에 지시한다.
