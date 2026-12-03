# 핸드오프 #10 → Codex 리뷰: Phase 8 (리뷰 #4 수정 + 두 번째 플레이테스트 규칙·UI)

- 작성: head, 2026-12-03
- 대상: `claude/engineering-agent`, 범위 `5939809` 이후 ~ **`aacf745`** (리뷰할 때의 최신 SHA를 기록)
- 결과: **GitHub 이슈**(`AGENTS.md`). 이전 리뷰는 이슈 #4이고, 확인 후 닫는다.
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
   - `tasks/plan-phase8.md` (8R, 8A, 8B만 대상. 8X는 미승인이라 제외)
   - `spec/SPEC-delta-playtest2.md`
   - `docs/design/08-playtest-2.md`
   - 이슈 #4와 리포트(`codex/review-phase7`)
5. 검증 명령:
   - `npm run verify`
   - `npm run test:e2e`
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --seeds 10 --seed 1`
   - `npm run sim -- --battle-bench`

### 1. 중점
**A. 이슈 #4 후속(8R)을 실행으로 검증한 뒤 이슈 #4에 코멘트를 남기고 닫는다.**
- 닫힌 거점의 기존 조우를 다시 검사하는가
- IndexedDB 저장이 complete된 뒤에야 성공을 보고하는가
- 비동기 열기 실패 시 메모리 저장으로 전환되는가
- 가져오기 제한(8MB, 중첩 32단계)
- 다크 모드 대비

**B. 8A 규칙**
- 기술 단일 분류
- 리전폼 진화 필터(모래두지, 찌리리공 외 전수 점검 목록)
- 사천왕 개별 격파와 v14 마이그레이션(`eliteFourBest` → `eliteFourBeaten`)
- 수도 함락 후 지역 흡수: 반란, 봉기, 아지트, 부대, 퀘스트 상태의 정합성
- 봉기 휴전: 상한, 범위, 생성 조건
- 원티드: 출현표에 있는 종만 지정 가능한가, 거점 소유권이 바뀔 때 처리
- 훈련 슬롯: 출전 불가, 배정·해제와 부대 편성의 경합, 세이브 검증

**C. 8B UI**
- 드래그 편성과 키보드 대안
- 일괄 방출 확인
- 이벤트 모달: 포커스 트랩, Esc 처리, 큐, 불러온 게임에서의 동작
- 전투 준비 추천 편성(`pickTeam`)
- 지도 부대 스프라이트
- 반응형 390×844

**D. 외부 이미지**
- `content/assets-sources.json`의 URL을 실제로 열어 보고 404 목록을 만든다(Showdown 트레이너 41개, Bulbagarden 지도 3개).
- 로드 실패 시 대체 표시
- `referrerPolicy`, 혼합 콘텐츠, URL 주입 경로(세이브에서 URL을 받는 경로가 없는가)

**E. 하지 않을 것:** 코드 수정, 밸런스 판단(훈련 효과, 물리 63.5%, 관장 난이도, 호연, 판 길이는 사용자가 결정), 8X

### 2. 산출물
1. 리포트 `docs/reviews/<날짜>-phase8-codex.md`를 브랜치 `codex/review-phase8`에 둔다. 프로브는 `docs/reviews/probes/`에 둔다.
2. **GitHub 이슈** `Phase 8 Codex 리뷰 결과 (<SHA 7자리>)`를 만든다. 내용은 판정, 개수, 지적별 1~2줄과 코드 링크, **검증 실행 결과**, 이미지 404 목록, 리포트 링크다.
3. 이슈 #4에 8R 확인 결과를 코멘트로 남기고 닫는다.
4. 새 이슈 링크를 출력한다.
