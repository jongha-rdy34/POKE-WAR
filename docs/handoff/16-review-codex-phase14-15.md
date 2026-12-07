# 핸드오프 #16 → Codex 리뷰: Phase 14·15 (리뷰 #10 수정, 소리 조정, 신오, 신오 트레이너)

- 작성: head, 2026-12-07
- 대상: `claude/engineering-agent`, 범위 `b892e2c` 이후 ~ **최신**(리뷰할 때의 SHA를 기록. 아르세우스 위력 80과 시련 위치 변경이 들어간 커밋 이후)
- 결과: **GitHub 이슈**(`AGENTS.md`). 이전 리뷰는 이슈 #10이다.
- 실행 환경: 지난번처럼 **Linux 또는 WSL**에서 E2E까지 실행한다.

---

## 아래를 Codex에 그대로 붙여 넣는다

너는 POKE-WAR 프로젝트(포켓몬 IP 비영리 브라우저 4X 팬게임, TypeScript/Vite/React/PixiJS, 서버 없음)의 **코드 리뷰어**다. 코드는 고치지 않는다. **리포트와 GitHub 이슈만** 만든다.

### 0. 준비
1. `jongha-rdy34/POKE-WAR`의 `claude/engineering-agent` 브랜치를 체크아웃하고 SHA를 기록한다. `AGENTS.md`와 `CLAUDE.md`를 읽는다.
2. Linux나 WSL에서 `node -v`가 22.18 이상이고 `npm ci`와 `npx playwright test --list`가 성공해야 한다. 실패하면 멈추고 이유를 출력한다.
3. agent-skills를 쓴다. 먼저 `.claude/skills/using-agent-skills/SKILL.md`를 읽고 아래 스킬을 적용한다.
   - `code-review-and-quality` (주)
   - `test-driven-development`
   - `security-and-hardening`: 세이브 검증(다시보기, 퀘스트·보상 상태, 3지역 세이브 제한)
   - `accessibility-engineering`: 보상 선택 창, 소리 설정
   - `performance-optimization`: 4진영 AI 턴, 오디오 로드

   리포트 맨 위에 적용한 스킬을 적는다.
4. 기준 문서:
   - `tasks/plan-phase14.md`, `tasks/plan-phase15.md`
   - `spec/SPEC-delta-playtest8.md` (S1~S3, R10, 신오 결정)
   - `spec/SPEC-delta-sinnoh-trainers.md` (T1~T5, 결정)
   - 이슈 #10과 리포트(`codex/review-phase13`)
   - 대상 브랜치의 리포트: `docs/reports/2026-12-07-phase14-sinnoh.md`, `docs/reports/2026-12-07-phase15-sinnoh-trainers.md`
5. 검증 명령:
   - `npm run verify`
   - `npm run test:e2e`
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --seeds 10 --seed 1`
   - `npm run sim -- --battle-bench`
   - 전설 A/B 벤치(아르세우스·레쿠쟈)

### 1. 중점
**A. 14R(이슈 #10 후속)을 실행으로 검증하고 #10을 닫는다.**
- 다시보기 의미 검증과 손상 안내(조작 세이브 8종)
- 결과 요약과 불일치 안내
- 선물 레벨과 아기 3종 제외
- 사탕 선택기 포커스와 Esc
- 낭독 큐, 가격 헬퍼, voyage 검사, 경위 그래프 표

**B. 소리(14S)**
- 준비 창부터 이어지는 BGM
- 상황별 매핑과 대체 순서(`content/audio-map.json`)
- 전설이 여러 마리일 때 곡 선택
- "전설 울음소리는 한 번만"(전투 단위, 기본 켜짐)
- 첫 입력 전 재생 금지
- 출처 기록

**C. 신오(14N)**
- 4진영에서 AI, 승리, 점수, 봉기, 멸망·흡수가 맞게 동작하는가
- 해로만 연결, 수도 직결 금지
- 3지역 세이브 제한(`src/content/restrict.ts`)이 새 콘텐츠를 새어 넣지 않는가
- 원작 야생이면 넣는 아기 규칙(버전 기준)
- 신오 지도 출처

**D. 신오 트레이너(15)**
- 선택 받은 자: 단계마다 한 번, 달 시작 판정, 선택 창, AI 우선순위, 세이브·불러오기 중간 상태
- 창조신의 시련:
  - 신오 비수도 거점에만 나타나는가
  - 단 한 번인가
  - 6마리 제한
  - 쓰러뜨린 수별 보상과 고유성(남의 전설 제외, 3000₽ 대체)
- 신오의 수호자: 태홍 → 기라티나 연전, HP가 이어지는가, 재도전
- 8세대 6종 custom-species(보상 전용, 출현표·도감 누락 처리)
- 아르세우스: 상성 무시 1배(고스트 포함), 위력 80, 회복 20%
- 레쿠쟈: 최후방 돌진, 1.5초 무적(피해·정지·도발·디버프)
- 임시 디아루가 퀘스트 제거, 대봉기 후보 정리

**E. 하지 않을 것:** 코드 수정, 밸런스 판단, 곡 선택 판단

### 2. 산출물
1. 리포트 `docs/reviews/<날짜>-phase14-15-codex.md`를 브랜치 `codex/review-phase14-15`에 둔다. 프로브는 `docs/reviews/probes/`에 둔다.
2. **GitHub 이슈** `Phase 14·15 Codex 리뷰 결과 (<SHA 7자리>)`를 만든다. 내용은 판정, 개수, 지적별 1~2줄과 코드 링크, 검증 실행 결과, 리포트 링크다.
3. #10에 14R 확인 결과를 코멘트로 남기고 닫는다.
4. 새 이슈 링크를 출력한다.
