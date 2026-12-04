# 핸드오프 #13 → Codex 리뷰: Phase 11 (리뷰 #7 수정 + 다섯 번째 플레이테스트)

- 작성: head, 2026-12-04
- 대상: `claude/engineering-agent`, 범위 `49dfa5b` 이후 ~ **`a9f9729`** (리뷰할 때의 최신 SHA를 기록)
- 결과: **GitHub 이슈**(`AGENTS.md`). 이전 리뷰는 이슈 #7(그리고 열려 있는 #6)이고, 확인 후 닫는다.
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
   - `tasks/plan-phase11.md` (11R, 11A, 11B, 11C, 11D)
   - `spec/SPEC-delta-playtest5.md`
   - X1 리포트 `docs/reports/2026-12-04-x1-formation-bench.md`(대상 브랜치)
   - 이슈 #7과 리포트(`codex/review-phase10`)
5. 검증 명령:
   - `npm run verify`
   - `npm run test:e2e`
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --seeds 10 --seed 1`
   - `npm run sim -- --battle-bench`

### 1. 중점
**A. 이슈 #7 후속(11R)을 실행으로 검증하고 이슈 #7을 닫는다. 이슈 #6도 확인 후 닫는다.**
- pointerId 제한
- 가져오기 복구 안내 유지
- 튜토리얼 닫기 후 포커스 복귀
- 작전 문구를 balance 값에서 만드는지
- CRLF 대비 테스트
- 실제 브라우저 모달 포커스

**B. 11A 첫 화면**
- 타이틀(아무 키나 클릭, 줄임 모션, 설정 "시작할 때 타이틀 화면")
- 지역 카드(움직이는 GIF 동봉, 출처 기록, 대체 표시)
- 트레이너 카드 애니메이션
- 선택 후 좌우 배치와 "다시 고르기"
- 키보드만으로 첫 화면부터 게임 시작까지 갈 수 있는가

**C. 11B 내부 화면**
- 튜토리얼 스포트라이트: 포커스, 스크롤 고정 해제, 창 크기 변경
- 훈련 문구가 balance 값을 쓰는가
- 조우 타입 1행
- 부대 레벨순 정렬과 일괄 이동: 규칙 위반 이동 거절, 훈련·부대 경합
- 수도 카운트다운과 승리·패배 팝업: 큐, 포커스, 불러온 게임에서 다시 뜨지 않는가

**D. 11C 전투 화면**
- 다크 모드 역할 선택 대비
- 역할 효과 설명이 balance 값과 같은가
- 피해량 막대(실제 HP 기준, 합계 0일 때 처리)
- 진형 칸 포인터 드래그와 클릭 선택의 공존

**E. 11D:** 퀘스트 초전설 Lv70(`quests.questRewardLevel`)

**F. 하지 않을 것:** 코드 수정, 밸런스 판단, Phase 12(전설 전용 기술, 미구현)

### 2. 산출물
1. 리포트 `docs/reviews/<날짜>-phase11-codex.md`를 브랜치 `codex/review-phase11`에 둔다. 프로브는 `docs/reviews/probes/`에 둔다.
2. **GitHub 이슈** `Phase 11 Codex 리뷰 결과 (<SHA 7자리>)`를 만든다. 내용은 판정, 개수, 지적별 1~2줄과 코드 링크, **검증 실행 결과**, 리포트 링크다.
3. 이슈 #7에 11R 확인 결과를 코멘트로 남기고 닫는다. 이슈 #6은 실제 브라우저 모달 포커스 E2E(`e2e/layout.spec.ts`)를 확인한 뒤 닫는다.
4. 새 이슈 링크를 출력한다.
