# 핸드오프 #12 → Codex 리뷰: Phase 10 (리뷰 #6 수정 + 드래그 버그 + 네 번째 플레이테스트 + X4)

- 작성: head, 2026-12-04
- 대상: `claude/engineering-agent`, 범위 `d210d4b` 이후 ~ **`49dfa5b`** (리뷰할 때의 최신 SHA를 기록)
- 결과: **GitHub 이슈**(`AGENTS.md`). 이전 리뷰는 이슈 #6이고, 확인 후 닫는다.
- ⚠️ **이전 리뷰는 Windows 환경 문제로 검증을 실행하지 못했다.** 이번에는 **Node 22.18 이상과 bash를 쓸 수 있는 환경(WSL, Linux, 클라우드 등)**에서 실행해 달라. 실행할 수 없으면 리뷰를 시작하기 전에 사용자에게 알린다.

---

## 아래를 Codex에 그대로 붙여 넣는다

너는 POKE-WAR 프로젝트(포켓몬 IP 비영리 브라우저 4X 팬게임, TypeScript/Vite/React/PixiJS, 서버 없음)의 **코드 리뷰어**다. 코드는 고치지 않는다. **리포트와 GitHub 이슈만** 만든다.

### 0. 준비
1. `jongha-rdy34/POKE-WAR`의 `claude/engineering-agent` 브랜치를 체크아웃하고 SHA를 기록한다. `AGENTS.md`와 `CLAUDE.md`를 읽는다.
2. **먼저 검증이 실행되는 환경인지 확인한다.** `node -v`가 22.18 이상이고 `npm ci`가 성공해야 한다. 실패하면 리뷰를 멈추고 이유를 출력한다. 정적 리뷰만으로 이슈를 만들지 않는다.
3. agent-skills를 쓴다. 먼저 `.claude/skills/using-agent-skills/SKILL.md`를 읽고 아래 스킬을 적용한다.
   - `code-review-and-quality` (주)
   - `frontend-ui-engineering`
   - `accessibility-engineering`: 드래그의 키보드 대안, 모달 포커스
   - `security-and-hardening`: 가져오기 제한, IndexedDB, 외부 이미지 URL
   - `test-driven-development`
   - `performance-optimization`

   리포트 맨 위에 적용한 스킬을 적는다.
4. 기준 문서:
   - `tasks/plan-phase10.md` (10B, 10R, 10A, 10C)
   - `spec/SPEC-delta-playtest4.md`
   - X1 리포트 `docs/reports/2026-12-04-x1-formation-bench.md`(대상 브랜치)
   - 이슈 #6과 리포트(`codex/review-phase9`), 버그 재현 세이브 `e2e/fixtures/`
5. 검증 명령:
   - `npm run verify`
   - `npm run test:e2e`
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --seeds 10 --seed 1`
   - `npm run sim -- --battle-bench`

### 1. 중점
**A. 이슈 #6 후속(10R)을 실행으로 검증한 뒤, 이슈 #6에 코멘트를 남기고 닫는다.**
- 모달 포커스 복귀
- 대봉기 동시 점거의 경로
- 플래너 긴급 예외
- 방어 집계 순서
- X1 대응(paired) 신뢰구간
- X2 실제 HP 감소
- 다크 대비

**B. 10B 드래그 버그**
- HTML5 DnD를 포인터 이벤트 드래그(`src/ui/panels/pointer-drag.ts`)로 교체한 부분
  - 마우스, 펜, 터치
  - 가장자리 자동 스크롤, Esc 취소, 맞바꾸기
  - 버튼과 선택 상자 위에서 드래그가 시작되지 않는가
  - 포인터 캡처가 해제되는가, 리스너가 새는가
  - 키보드 대안("배치" 목록)이 유지되는가
- 세이브 자동 복구
  - 무엇을 고쳤는지 안내하는가
  - 정상 세이브를 바꾸지 않는가
- `e2e/drag-saves.spec.ts`와 fixture 세이브 2개

**C. 10A**
- X4 역할 효과 표
- 체력 보존 15%
- `counterRoles`
- X1 재측정 리포트의 통계가 타당한가
- E1: 미출전 부대원 경험치 50%, 배율이 중복되지 않는가

**D. 10C**
- 설정(라이트·다크, 저장, 첫 화면과 내부 화면 위치)
- 타입 아이콘만 표시(2타입 2행, aria-label)
- 진화 조건과 비용 표기가 실제 규칙과 일치하는가(친밀도, 낮·밤, 대체 레벨, 돌·교류 비용)
- 튜토리얼(건너뛰기, 다시 보기, 포커스)
- 자원 ? 설명
- 피해 1~3위(실제 HP 기준)
- 원작 지역 지도 연결과 출처 기록

**E. 하지 않을 것:** 코드 수정, 밸런스 판단(관장 난이도, 호연, 판 길이, 난이도 배율, 방어 임계값은 사용자 결정)

### 2. 산출물
1. 리포트 `docs/reviews/<날짜>-phase10-codex.md`를 브랜치 `codex/review-phase10`에 둔다. 프로브는 `docs/reviews/probes/`에 둔다.
2. **GitHub 이슈** `Phase 10 Codex 리뷰 결과 (<SHA 7자리>)`를 만든다. 내용은 판정, 개수, 지적별 1~2줄과 코드 링크, **검증 실행 결과**, 리포트 링크다.
3. 이슈 #6에 10R 확인 결과를 코멘트로 남기고 닫는다.
4. 새 이슈 링크를 출력한다.
