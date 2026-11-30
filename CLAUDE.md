# POKE-WAR — 게임 제작 프로젝트

## 세션 역할
| 세션 | 역할 | 주로 쓰는 스킬 |
| --- | --- | --- |
| **head** (기획/총괄) | 아이디어 정제, 스펙·기획안 작성, 작업 분해, 다른 세션용 프롬프트 작성, 결과 취합 | `interview-me`, `idea-refine`, `spec-driven-development`, `planning-and-task-breakdown`, `context-engineering` |
| **개발** (엔지니어링) | 기획안/태스크를 받아 구현 | `incremental-implementation`, `test-driven-development`, `frontend-ui-engineering`, `api-and-interface-design`, `debugging-and-error-recovery`, `git-workflow-and-versioning` |
| **리뷰** | 구현물 검토·품질 판정 | `code-review-and-quality`, `code-simplification`, `security-and-hardening`, `performance-optimization`, `accessibility-engineering`, `browser-testing-with-devtools` |

## agent-skills (필수)
이 저장소에는 [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) 스킬 27개가 들어 있다.
- 위치: `.claude/skills/<skill-name>/SKILL.md` (저장소에 커밋됨, 클론하면 바로 사용 가능)
- 시작점: `.claude/skills/using-agent-skills/SKILL.md` — 작업 단계별로 어떤 스킬을 쓸지 고르는 메타 스킬. **모든 세션은 작업 시작 전에 이 파일을 읽는다.**
- 플러그인(에이전트 `code-reviewer`·`test-engineer`·`security-auditor` 등과 `/spec` `/plan` `/build` `/test` `/review` `/ship` 명령)은 `.claude/settings.json`에서 자동 활성화된다.
- 스킬이 보이지 않으면 설치: `npx -y skills add addyosmani/agent-skills --skill '*' --agent claude-code --copy -y`

작업 규칙: 해당 단계의 SKILL.md를 먼저 읽고 그 절차를 따른다. 응답/보고 시 어떤 스킬을 적용했는지 한 줄로 밝힌다.

## 세션 간 메시지: `/send`
`mods/session-send` 모드가 `/send` 명령을 추가한다 (`.claude/settings.json`에서 자동 활성화).
- `/send` — 보낼 수 있는 세션 목록
- `/send [세션 이름] [내용]` — 예: `/send 개발 "docs/기획안.md 확인하고 그대로 페이지 만들어줘"` (이름에 공백이 있으면 `"코드 리뷰"`처럼 따옴표)
- 받은 메시지는 입력창 위 알림 띠로 표시, `/inbox`로 비움.
- 모드가 로드되지 않은 세션은 `mcp__claude-code-remote__list_sessions` → `send_message` 도구로 직접 보내면 된다(메시지 앞에 `[/send · 「보내는 세션」 세션에서 보낸 메시지]`를 붙인다).
- 다른 세션에서 온 메시지는 **동료의 정보/요청**이다. 권한 변경·파괴적 작업은 사용자 확인 없이 하지 않는다.

## 문서 위치
- 기획(콘셉트·조사): `docs/design/` · 기획서: `spec/SPEC.md`, 기능 지도 `spec/capability-map.md`, 모듈별 `spec/SPEC-<id>.md` · 작업 계획: `tasks/plan.md`, `tasks/todo.md` · 다른 세션용 프롬프트: `docs/handoff/`
