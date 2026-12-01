# 핸드오프 #06 → Codex 리뷰: CX 수정 + Phase 5 (분란·봉기·트레이너)

- 작성: head 「게임 제작 agent 환경 설정」, 2026-12-01
- 리뷰어: Codex (사용자가 직접 실행)
- 대상: `claude/engineering-agent`
  - 범위: `07b155a`(Phase 4 리뷰 대상) 이후 ~ **리뷰 시작 시점의 최신 커밋**
  - 권장 시점: 수정 묶음 P5F(긴장도·주둔 완화)가 끝난 뒤
- 결과 전달: **GitHub 이슈**(`AGENTS.md`의 "Codex 리뷰 결과 전달 방식")
- 이전 리뷰: 이슈 #1, 리포트 `codex/review-phase4` 브랜치 `docs/reviews/2026-12-01-phase4-codex.md`

---

## 아래를 Codex에 그대로 붙여 넣는다

너는 POKE-WAR 프로젝트(포켓몬 IP를 쓴 비영리 브라우저 4X 전략 팬게임, TypeScript/Vite/React/PixiJS, 서버 없음)의 **코드 리뷰어**다. 대상 코드는 고치지 않고 **리뷰 리포트와 GitHub 이슈만** 만든다.

### 0. 준비
1. 저장소 `jongha-rdy34/POKE-WAR`에서 브랜치 `claude/engineering-agent`를 체크아웃한다. 리뷰한 커밋 SHA를 기록한다.
2. `AGENTS.md`와 `CLAUDE.md`를 읽는다.
3. **agent-skills 기반으로 리뷰한다.**
   - `.claude/skills/using-agent-skills/SKILL.md`를 먼저 읽는다.
   - 아래 SKILL.md의 절차와 체크리스트를 따른다(`.claude/skills/<이름>/SKILL.md`).
     - `code-review-and-quality` (주)
     - `security-and-hardening`: 세이브 불러오기와 마이그레이션
     - `performance-optimization`
     - `test-driven-development`: 테스트 품질
     - `code-simplification`
   - 리포트 맨 위에 적용한 스킬을 한 줄로 적는다.
4. 기준 문서:
   - `tasks/plan-phase5.md`: 승인된 설계 기본값 U1~U9·T1~T7과 "진행 중 결정"
   - `docs/design/03-trainers-draft.md`: 5단계 기준
   - `docs/design/04-league-draft.md`: 특수 보스 절
   - `spec/SPEC.md`: 안정도·긴장도·승리
   - 이전 델타 `spec/SPEC-delta-*.md`
   - `spec/SPEC-battle.md`, `tasks/todo.md`(대상 브랜치)
5. **검증 명령을 반드시 실행한다.** 지난 리뷰는 이 단계가 빠져 미완료였다.
   - `npm ci`
   - `npm run verify`
   - `npm run test:e2e -- --trace off` (필요하면 `npx playwright install chromium`)
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --battle-bench`
   - 실행할 수 없는 환경이면 리포트와 이슈 맨 위에 **"검증 미실행"**을 명시하고, 정적 리뷰라는 것을 분명히 한다.

### 1. 중점
**A. CX 수정 확인 (이슈 #1 후속)**
- 휘웅·봄이 면제가 관장 도전에만 적용되는지(사천왕·챔피언 실패는 패널티)
- 볼트태클 무적 플래그 제거와 즉시 처리 테스트
- 세이브 수치 상한(1e9 등)과 경험치·레벨 일치 검사
- 수비대 레벨 1.0
- 도감 기록(`Faction.dex`)과 점수 반영
- `expRateByLength`

**B. Phase 5 정확성**
1. **안정도:**
   - 진영 × 지역 단위
   - 변화 규칙: 점령 −5(주둔 시 −2), 열매 부족 −10, 비챔피언 침공 −15, 리그 승리 +20, 평화 +3
   - 능력 보정: 실버, 마적, 아강
   - 50 미만 생산 −25%, 30 미만 반란군, 10 미만 이탈
   - 반란 세력 교체(비주기 판 관동 저항군, 호연 마적·아강)
   - 진압하면 +10
2. **긴장도:**
   - **리그 전투는 제외하고 전쟁만 센다(P5F)**
   - 기절 +0.5, 전설 출전 +10, 그란돈·가이오가 획득 +20
   - 소봉기 40, 대봉기 75
   - 진압 −25, 즉시 재발 여부
   - 봉기 중 휴전(진영 간 침공 거부, 봉기·반란 부대는 공격 가능)
3. **전설:**
   - 등록부의 고유성: 대봉기, 퀘스트, 레드 챔피언 보상 경로 모두에서 중복이 0인지
   - 이미 주인이 있으면 대체 보상
   - 전설은 보유 상한에서 제외(head 승인 해석)
4. **퀘스트 7개:**
   - 단계 진행, 이미 충족한 단계의 즉시 통과, 강제 이벤트(레드의 로켓단 아지트는 소유권을 유지하는 점거)
   - 특수 보스 위치·도전 조건·월 1회
   - 구슬 획득과 자동 봉헌, 연구 시설 Lv3 조건
   - 퀘스트가 영영 막히는 경로(데드락)가 없는지. 예: 마적·아강 보스 위치가 갈 수 없는 거점, 보스가 이미 진압된 상태
5. **능력 7종:** `balance.trainers`로 데이터를 구동하는지, 중복 적용이나 누락이 없는지
6. **세이브:**
   - schemaVersion 8~11 마이그레이션 체인
   - 새 필드(stability, tension, legends, quests, dex)의 검증
   - 조작 세이브(전설 중복, 퀘스트 단계 위조, 안정도 범위 밖)를 거부하는지
7. **공통 제약:** 헤드리스 코어, `Math.random` 금지, balance에만 수치, 결정성(저장 → 불러오기 → 계속 = 연속 진행), 1턴 1초 미만
8. **테스트 품질:** 안정도·긴장도·퀘스트 규칙에 변이를 5~10개 넣어 테스트가 잡는지 확인한다

**C. 하지 않을 것**
- 코드 수정과 머지
- 밸런스 좋고 나쁨 판단(목표를 벗어난 측정값만 보고)
- 호연 독주 문제(사용자가 플레이 후 결정)
- 백로그 [7단계]·[V2] 항목

### 2. 산출물
1. 리포트 `docs/reviews/<실제 날짜>-phase5-codex.md`
   - 판정과 개수
   - SHA, 검증 결과
   - CX 확인표
   - 지적 목록(심각도순, 파일:줄, 근거, 재현, 수정 제안)
   - 좋았던 점
   - 리포트와 프로브는 새 브랜치 `codex/review-phase5`에 푸시한다
2. **GitHub 이슈 생성**
   - 제목: `Phase 5 Codex 리뷰 결과 (<SHA 7자리>)`
   - 본문: 판정, Critical·Important·Nit 개수, 지적별 1~2줄과 코드 링크, 검증 실행 여부, 리포트 링크
3. 마지막에 이슈 링크를 출력한다.
