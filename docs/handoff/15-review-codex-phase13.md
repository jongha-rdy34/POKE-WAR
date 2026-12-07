# 핸드오프 #15 → Codex 리뷰: Phase 13 (일곱 번째 플레이테스트 + 리뷰 #9 수정)

- 작성: head, 2026-12-06
- 대상: `claude/engineering-agent`, 범위 `7dcd374` 이후 ~ **`b892e2c`** (리뷰할 때의 최신 SHA를 기록)
- 결과: **GitHub 이슈**(`AGENTS.md`). 이전 리뷰는 이슈 #9이고, #6·#7도 열려 있다.
- ⚠️ **세 번 연속으로 Windows에서 `spawn EPERM` 때문에 E2E를 실행하지 못했다.** 이번에는 반드시 WSL이나 Linux에서 실행한다. 그럴 수 없으면 리뷰를 시작하기 전에 사용자에게 알린다.
  - 참고로 개발 세션이 Linux Chromium에서 `layout.spec` 10건과 `drag-saves.spec` 7건을 실행해 모두 통과했다고 보고했다.

---

## 아래를 Codex에 그대로 붙여 넣는다

너는 POKE-WAR 프로젝트(포켓몬 IP 비영리 브라우저 4X 팬게임, TypeScript/Vite/React/PixiJS, 서버 없음)의 **코드 리뷰어**다. 코드는 고치지 않는다. **리포트와 GitHub 이슈만** 만든다.

### 0. 준비
1. `jongha-rdy34/POKE-WAR`의 `claude/engineering-agent` 브랜치를 체크아웃하고 SHA를 기록한다. `AGENTS.md`와 `CLAUDE.md`를 읽는다.
2. **WSL이나 Linux에서** `node -v`가 22.18 이상이고 `npm ci`와 `npx playwright test --list`가 성공해야 한다. 실패하면 멈추고 이유를 출력한다.
3. agent-skills를 쓴다. 먼저 `.claude/skills/using-agent-skills/SKILL.md`를 읽고 아래 스킬을 적용한다.
   - `code-review-and-quality` (주)
   - `test-driven-development`
   - `frontend-ui-engineering`
   - `accessibility-engineering`: 화면 낭독기 알림, 사탕 수량 선택, 경위 화면 그래프의 텍스트 대안, 소리 설정
   - `security-and-hardening`: 세이브에 저장한 전투 재현 데이터의 검증, 오디오 경로
   - `performance-optimization`: 세이브 용량, 오디오 지연 로드

   리포트 맨 위에 적용한 스킬을 적는다.
4. 기준 문서:
   - `spec/SPEC-delta-playtest7.md` (C1~C7 + "C1 추가 결정")
   - `tasks/plan-phase13.md`
   - `docs/design/11-playtest7-review.md`
   - 이슈 #9와 리포트(`codex/review-phase12`)
   - 대상 브랜치의 리포트: `docs/reports/2026-12-06-c1-encounter-tables.md`, `docs/reports/2026-12-06-c5-audio.md`
5. 검증 명령:
   - `npm run verify`
   - `npm run test:e2e`
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --seeds 10 --seed 1`
   - `npm run sim -- --battle-bench`

### 1. 중점
**A. 13R(이슈 #9 후속)을 실행으로 검증하고 #9를 닫는다.**
- 후퇴 중 전설 기술
- 도발과 전설 표적(RNG 소비 포함)
- 해설 집계(상태 교체, 막은 피해 계산, 여러 시전자 회복)
- 컷인 중 4배속
- 화면 낭독기 알림(aria-live, 4배속 폭주 방지)
- 첫 목표 판정

**B. #6·#7을 E2E로 실행해 확인하고 닫는다.** `e2e/layout.spec.ts`, `e2e/drag-saves.spec.ts`

**C. 규칙·데이터(13A)**
- C7: 수도 직결 금지를 로더가 막는가(지역 안과 지역 사이 모두). 옛 세이브에서 삭제된 경로로 이동 중인 부대. 봉기 레벨 소수 복구(`repairLevels`)
- C2: 원티드 ×5. 무작위 조우는 원티드 종에서만 뽑고, 지정이 없으면 기존대로. AI도 같은 규칙인가
- C3: 돌 대체 비용 1500−200×Lv. 호연은 거점 비용 −10%/Lv. AI·UI·문구가 같은 헬퍼를 쓰는가
- C1: 매핑 보강, `gift-encounters.json`(1%, 원작 레벨, 원티드 가능), 빈티나·니로우·델빌. 스타팅과 아기 포켓몬이 야생에 없어야 한다

**D. UI(13B)**
- C4 이상한 사탕 N개: N번 적용과 같은 상태, 사이 진화, 상한과 보유 수 검증, 키보드 조작
- C6 경위 화면과 다시보기
  - 결정적 재시뮬레이션이 원래 승패·로그와 일치하는가
  - 세이브에 넣은 전투 설정과 RNG를 불러올 때 검증하는가(조작된 세이브)
  - 옛 세이브 안내
  - 용량 증가

**E. 소리(13C)**
- 첫 사용자 입력 전 자동 재생 금지
- BGM·효과음 설정 저장(실패해도 동작)
- 4배속과 건너뛰기에서 울음소리 정지
- 리그 연전에서 BGM이 이어지는가
- 오디오 지연 로드와 실패 처리
- 출처 기록이 파일마다 있는가

**F. 하지 않을 것:** 코드 수정, 밸런스 판단, BGM 곡 선택 판단(사용자가 플레이로 정함)

### 2. 산출물
1. 리포트 `docs/reviews/<날짜>-phase13-codex.md`를 브랜치 `codex/review-phase13`에 둔다. 프로브는 `docs/reviews/probes/`에 둔다.
2. **GitHub 이슈** `Phase 13 Codex 리뷰 결과 (<SHA 7자리>)`를 만든다. 내용은 판정, 개수, 지적별 1~2줄과 코드 링크, **검증 실행 결과(E2E 포함)**, 리포트 링크다.
3. #9에 13R 확인 결과를, #6·#7에 E2E 실행 결과를 코멘트로 남기고 닫는다.
4. 새 이슈 링크를 출력한다.
