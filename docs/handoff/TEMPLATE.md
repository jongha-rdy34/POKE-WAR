# 핸드오프 프롬프트 템플릿

head 세션이 개발/리뷰 세션을 만들 때 아래를 채워서 첫 메시지로 보낸다.

---

## [공통 머리말 — 항상 포함]
너는 POKE-WAR 게임 프로젝트의 **{역할: 개발 | 리뷰}** 세션이다. head 세션이 총괄한다.

1. 저장소 `jongha-rdy34/POKE-WAR`의 `{브랜치}` 브랜치를 사용한다. 먼저 `CLAUDE.md`를 읽는다.
2. **agent-skills 기반으로 작업한다.** 스킬은 `.claude/skills/<skill-name>/SKILL.md`에 있다.
   - 먼저 `.claude/skills/using-agent-skills/SKILL.md`를 읽고, 아래 지정 스킬의 SKILL.md를 읽은 뒤 그 절차를 따른다.
   - `.claude/skills/`가 비어 있으면 설치: `npx -y skills add addyosmani/agent-skills --skill '*' --agent claude-code --copy -y`
3. 완료·질문·막힘은 head 세션에 알린다: `/send head "<요약>"` (모드가 없으면 `mcp__claude-code-remote__send_message`로 head 세션 ID `{head 세션 ID}`에 전송).

## [개발 세션용]
- 사용할 스킬: `incremental-implementation`, `test-driven-development`, `{frontend-ui-engineering | api-and-interface-design}`, `git-workflow-and-versioning`
- 입력: `docs/design/{기획안}.md`, `docs/tasks/{태스크}.md`
- 할 일: {태스크 목록}
- 완료 기준: {수용 기준 — 테스트/동작 확인 방법}
- 산출: `{브랜치}`에 커밋·푸시, 변경 요약과 남은 이슈를 head에 `/send`.

## [리뷰 세션용]
- 사용할 스킬: `code-review-and-quality` (필요 시 `security-and-hardening`, `performance-optimization`, `accessibility-engineering`, `browser-testing-with-devtools`)
- 대상: `{브랜치/커밋 범위}`, 기준 문서 `docs/design/{기획안}.md`
- 산출: `docs/reviews/{날짜}-{대상}.md`에 심각도순 지적(근거·재현·제안) 작성 후 커밋, 요약을 head에 `/send`. 코드는 직접 고치지 않는다(지시 시 제외).
