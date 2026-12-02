# 핸드오프 #08 → Codex 리뷰: P5R 수정 + Phase 6 (AI 진영)

- 작성: head, 2026-12-01
- 대상: `claude/engineering-agent`
  - 범위: `0ff3cdf`(Phase 5 리뷰 대상) 이후 ~ **`f7f46f0`** (리뷰할 때의 최신 커밋을 기록할 것)
- 결과 전달: **GitHub 이슈** (`AGENTS.md`의 "Codex 리뷰 결과 전달 방식")
- 이전 리뷰: 이슈 #2, 리포트 `codex/review-phase5` 브랜치 `docs/reviews/2026-12-02-phase5-codex.md`, 프로브 `docs/reviews/probes/phase5-hideout.ts`

---

## 아래를 Codex에 그대로 붙여 넣는다

너는 POKE-WAR 프로젝트(포켓몬 IP를 쓴 비영리 브라우저 4X 전략 팬게임, TypeScript/Vite/React/PixiJS, 서버 없음)의 **코드 리뷰어**다. 대상 코드는 고치지 않는다. **리뷰 리포트와 GitHub 이슈만** 만든다.

### 0. 준비
1. 저장소 `jongha-rdy34/POKE-WAR`에서 브랜치 `claude/engineering-agent`를 체크아웃한다. 리뷰한 SHA를 기록한다.
2. `AGENTS.md`와 `CLAUDE.md`를 읽는다.
3. agent-skills로 리뷰한다.
   - `.claude/skills/using-agent-skills/SKILL.md`를 먼저 읽는다.
   - 아래 스킬을 쓴다.
     - `code-review-and-quality` (주)
     - `performance-optimization`: AI 1턴 예산
     - `security-and-hardening`: 세이브 v12, 퀘스트 검증
     - `test-driven-development`
     - `code-simplification`
   - 리포트 맨 위에 적용한 스킬을 적는다.
4. 기준 문서:
   - `tasks/plan-phase6.md`: 승인됨. 설계 기본값 A1~A10, 편향 제한 A7a~A7d, A4 진형 매핑(중열 근접 = 돌격, 중열 원거리 = 유지)
   - `tasks/plan-phase5.md`: "진행 중 결정 2", 특수 보스 진형
   - `spec/SPEC.md`, `spec/SPEC-battle.md`, `tasks/todo.md` (대상 브랜치)
5. 검증 명령은 반드시 실행한다. 실행할 수 없으면 이슈와 리포트 맨 위에 "검증 미실행"이라고 쓴다.
   - `npm ci`
   - `npm run verify` (Windows라면 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`를 각각 실행)
   - `npm run test:e2e`
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --seeds 10 --seed 1`
   - `npm run sim -- --ai-accuracy`

### 1. 중점
**A. P5R 수정 확인 (이슈 #2 후속)**
- R1: 자기 아지트를 탈환해도 승리 부대가 남는가
- R2: 아지트 기록이 pending/active/cleared로 관리되고, 대체 거점과 재시도가 동작하는가
- R3: 거점당 세력이 1개인가
- R4: 퀘스트 세이브의 증거 검증
- R5: 진압 시 긴장도 −40
- R6: 리그 격자 12×6·3열 배치, NPC `row`와 보스 진형
- N1, N2
- 이전 프로브(`phase5-hideout.ts`)를 다시 실행한다.

**B. Phase 6 AI 정확성과 공정성**
1. **공정성(A9):** AI가 공개 정보(정찰·소식지)만 쓰는지 본다. 상대의 비공개 상태(보유 포켓몬 전체, 미래 난수)를 읽는 경로가 있는지 확인한다. 모의 전투 시드가 게임 RNG를 소비하거나 미래 결과를 새어 보는지도 본다.
2. **결정성:** 동률일 때 고정 키로 정렬하는지 본다. 객체 키 순서나 Set 순회 순서에 의존하는 곳이 없는지 확인한다. 저장 → 불러오기 → 계속 진행한 결과가 연속 진행과 같은지 확인한다.
3. **명령 경계:** AI는 플레이어와 같은 `Command`만 쓴다. 검증을 우회해 상태를 직접 바꾸는 곳이 없는지 본다.
4. **편향 제한:**
   - A7a 영역 하한, 월 상한
   - A7b 연패 억제(로그에서 계산하는 방식이 세이브·불러오기 후에도 일관적인가)
   - A7c 수확 체감과 그 예외
   - A7d 리포트가 실제 행동을 정확히 집계하는지
5. **진형(A4):** 플레이어 추천, AI, NPC가 같은 함수를 쓰는지 본다. 열 넘침, 전원 원거리 같은 엣지 케이스와 사용자가 직접 정한 역할의 고정을 확인한다.
6. **전력 평가:** 예측 공식의 배율이 실제 엔진과 어긋나는 곳이 없는지 본다(예: hold 근접 ×0.25 보정이 과대·과소한 경우). 모의 1회 예산(월 4회)을 지키는지 확인한다.
7. **성능:** AI 1턴 최대(보고값 85~110ms)를 재현한다. 최악 경로(부대 수 최대, 휴전, 봉기 다수)에서 1초 미만을 지키는지 본다.
8. **테스트 품질:** AI 규칙에 변이를 5~10개 넣어 테스트가 잡는지 확인한다. 예: 휴전 중 침공 금지, 연패 임계 상승, 수확 체감, 주둔 조건.

**C. 하지 않을 것**
- 코드 수정과 머지
- 밸런스 판단(호연 독주, 진행 벽, 레벨 곡선은 사용자 결정 사항이다. 측정값 이상만 보고)
- V2 항목(난이도 등)

### 2. 산출물
1. 리포트 `docs/reviews/<실제 날짜>-phase6-codex.md`를 브랜치 `codex/review-phase6`에 올린다. 프로브는 `docs/reviews/probes/`에 둔다.
   - 리포트 내용: 판정과 개수, SHA와 검증 결과, P5R 확인표, 지적(심각도순, 파일:줄, 근거, 재현, 제안), 좋았던 점
2. **GitHub 이슈** `Phase 6 Codex 리뷰 결과 (<SHA 7자리>)`
   - 본문: 판정, 지적별 1~2줄과 코드 링크, 검증 실행 여부, 리포트 링크
3. 마지막에 이슈 링크를 출력한다.
