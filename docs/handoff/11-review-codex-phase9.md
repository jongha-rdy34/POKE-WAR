# 핸드오프 #11 → Codex 리뷰: Phase 9 (리뷰 #5 수정 + 세 번째 플레이테스트)

- 작성: head, 2026-12-04
- 대상: `claude/engineering-agent`, 범위 `aacf745` 이후 ~ **`d210d4b`** (리뷰할 때의 최신 SHA를 기록)
- 결과: **GitHub 이슈**(`AGENTS.md`). 이전 리뷰는 이슈 #5이고, 확인 후 닫는다.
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
   - `tasks/plan-phase9.md` (9R, 9A, 9B, 9C)
   - `spec/SPEC-delta-playtest3.md`
   - X1 리포트 `docs/reports/2026-12-04-x1-formation-bench.md`(대상 브랜치)
   - 이슈 #5와 리포트(`codex/review-phase8`)
5. 검증 명령:
   - `npm run verify`
   - `npm run test:e2e`
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --seeds 10 --seed 1`
   - `npm run sim -- --battle-bench`

### 1. 중점
**A. 이슈 #5 후속(9R)을 실행으로 검증한 뒤, 이슈 #5에 코멘트를 남기고 닫는다.**
- 수도 흡수 뒤 반란군·아지트 진영 참조
- 대봉기 도달 가능성(BFS, 해안시티 재현)
- 모달 포커스 트랩과 inert, 포커스 복귀
- 다크 모드 대비
- sim `--seeds 10` 종료 코드 0

**B. 9A**
- 훈련 따라잡기 공식(도달 턴 Lv1 10, Lv3 5, Lv5 3)
- 원거리 배율 0.8
- 난이도 이지·노말·하드: AI에만 배율이 걸리는지, 세이브 저장과 이전, 플레이어에게 새는 경로가 없는지
- AI 방어·역공·탈환: 방어 임계값 0.45, 수도 위기 시 상한 예외, A7d 유지

**C. 9B**
- X1 벤치의 측정 방법이 타당한가: 통제 변수, 시드, 신뢰구간
- X2 결과 해설이 로그와 일치하는가

**D. 9C**
- 동봉한 이미지: `public/assets/`, 출처 기록, 누락·미사용 테스트
- 첫 페이지 트레이너 그림, 공식 타입 아이콘과 대체 표시
- 일괄 방출 선택 영역, 역할 아이콘 버튼의 접근성
- 다크 모드 전체 점검

**E. 하지 않을 것**
- 코드 수정
- 밸런스 판단. 다음은 사용자가 결정한다: X1 결과의 '전원 후방 지배' 대응(X4), 난이도 배율, 방어 임계값, 관장 난이도, 호연, 판 길이
- 지역 지도 소스(사용자 결정 대기)

### 2. 산출물
1. 리포트 `docs/reviews/<날짜>-phase9-codex.md`를 브랜치 `codex/review-phase9`에 둔다. 프로브는 `docs/reviews/probes/`에 둔다.
2. **GitHub 이슈** `Phase 9 Codex 리뷰 결과 (<SHA 7자리>)`를 만든다. 내용은 판정, 개수, 지적별 1~2줄과 코드 링크, **검증 실행 결과**, 리포트 링크다.
3. 이슈 #5에 9R 확인 결과를 코멘트로 남기고 닫는다.
4. 새 이슈 링크를 출력한다.
