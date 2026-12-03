# 핸드오프 #09 → Codex 리뷰: Phase 7 (리뷰 수정 + 플레이테스트 규칙 + 저장 + 지도 UI)

- 작성: head, 2026-12-02
- 대상: `claude/engineering-agent`, 범위 `f7f46f0` 이후 ~ **`5939809`** (리뷰할 때의 최신 SHA를 기록)
- 결과는 **GitHub 이슈**로 전달한다(`AGENTS.md`). 이전 리뷰는 이슈 #3이며, 확인이 끝나면 닫는다.

---

## 아래를 Codex에 그대로 붙여 넣는다

너는 POKE-WAR 프로젝트(포켓몬 IP 비영리 브라우저 4X 팬게임, TypeScript/Vite/React/PixiJS, 서버 없음)의 **코드 리뷰어**다. 코드는 고치지 않는다. **리포트와 GitHub 이슈만** 만든다.

### 0. 준비
1. `jongha-rdy34/POKE-WAR`의 `claude/engineering-agent` 브랜치를 체크아웃하고, 리뷰한 SHA를 기록한다. `AGENTS.md`와 `CLAUDE.md`를 읽는다.
2. agent-skills를 쓴다. 먼저 `.claude/skills/using-agent-skills/SKILL.md`를 읽고, 아래 스킬을 적용한다.
   - `code-review-and-quality` (주)
   - `frontend-ui-engineering`
   - `accessibility-engineering`: 지도 키보드 조작, aria, 대비
   - `security-and-hardening`: 세이브 파일 불러오기, IndexedDB
   - `performance-optimization`: 지도 SVG 렌더링, 1턴 처리
   - `test-driven-development`

   리포트 맨 위에 적용한 스킬을 적는다.
3. 기준 문서:
   - `tasks/plan-phase7.md`
   - `spec/SPEC-delta-playtest1.md`
   - `docs/design/07-playtest-1.md` (UI 기준 U1~U9)
   - `tasks/plan-phase6.md` (A9 공정성)
   - `spec/SPEC.md` (persistence, 성공 기준 9)
4. 검증 명령을 실행한다. 실행할 수 없으면 맨 위에 "검증 미실행"을 쓴다.
   - `npm ci`
   - `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` (또는 `npm run verify`)
   - `npm run test:e2e`: 필요하면 `npx playwright install chromium`
   - `npm run sim -- --seed 1 --turns 36 --check-determinism`
   - `npm run sim -- --seeds 10 --seed 1`

### 1. 중점
**A. 이슈 #3 후속 (7R)**
- CR1: AI 침공 예측이 정찰과 같은 공개 모델을 쓰는가. 비공개 HP가 달라도 결과가 같은가. 다른 비공개 정보(보유 목록, 주둔하지 않은 포켓몬)가 새는 다른 경로는 없는가.
- CR2: 명령 단위와 결정 단위의 정의, A7d 집계가 일관적인가.
- CR3: 훈련장 체감 면제가 제거됐는가.
- 확인이 끝나면 **이슈 #3에 결과 코멘트를 달고 닫는다**(사용자 지시).

**B. 7A 규칙**
- 열린 거점 판정: 시작 거점, 체육관 클리어, 인접한 무체육관 거점, 타 지역 점령. 점령·탈환·반란 이탈 때 열림 상태가 올바르게 바뀌는가.
- 야생 레벨: 평균 + 편차, 8% 상단 꼬리, 진화형 치환의 경계 조건(레벨 1, 레벨 100, 진화 조건 없는 종).
- 본대를 부대로 통합:
  - 부대당 월 1회, 같은 체육관은 진영당 월 1회
  - 6마리 선택
  - v13 마이그레이션(본대 → 부대, 로그 정리)
  - 특수 보스 도전 조건
- 상성 압축 매핑(2 / 1.5 / 1 / 0.75 / 0.5 / 0.25), AI 예측식과 일치하는가.

**C. 7B 저장**
- IndexedDB 슬롯 선택과 덮어쓰기 규칙(가장 오래된 슬롯), 저장 실패 처리, 메모리 대체 동작
- 내보내기·불러오기가 `loadGame`(마이그레이션 + 의미 검증)을 통과하는가
- 악성 파일 처리: 대용량, 깊은 중첩, 프로토타입 오염 키, 손상된 JSON
- 이어하기 후 결정성: 저장 → 새로고침 → 이어하기 결과가 연속 진행과 같은가

**D. 7C 지도 UI**
- U1~U9가 반영됐는가: 지도 메인, 부대 이동 하이라이트, 거점 카드 행동, 체육관 카드, 긴장도·안정도 겹침, 건물 카드 즉시 표시, 자원 용도·수지, 조우 격자 카드
- 접근성:
  - 거점 Tab·Enter, aria-label의 정확성
  - 탭 화살표 키
  - 색만으로 구분하지 않는가
  - 대비, 다크 모드
- 반응형: 1280×720, 1920×1080, 1180px 미만에서 한 칸으로 쌓이는가
- `?dev=1`이 아닐 때 **"모의 전투" 버튼이 숨겨지는가.** 스크린샷 `docs/screenshots/phase7/1-map-main.png` 상단에 버튼이 보인다. 개발 플래그로 찍은 것인지 확인한다.
- IP: 지도와 엠블럼이 자체 제작이고, 공식 지도나 트레이너 이미지를 쓰지 않았는가
- 성능: 지도 SVG를 다시 그리는 비용, 거점 30개, 부대 이동 하이라이트 계산

**E. 하지 않을 것**
- 코드 수정
- 밸런스 판단. 진행 속도 저하, 물리 63%, 관장 난이도, 호연은 사용자가 결정한다. 측정값 이상만 보고한다.
- V2 항목

### 2. 산출물
1. 리포트 `docs/reviews/<날짜>-phase7-codex.md`를 브랜치 `codex/review-phase7`에 둔다. 프로브는 `docs/reviews/probes/`에 둔다.
2. **GitHub 이슈** `Phase 7 Codex 리뷰 결과 (<SHA 7자리>)`를 만든다. 내용은 판정, 개수, 지적별 1~2줄과 코드 링크, 검증 실행 여부, 리포트 링크다.
3. 이슈 #3에 7R 확인 결과를 코멘트로 남기고 닫는다.
4. 마지막에 새 이슈 링크를 출력한다.
