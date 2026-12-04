적용 스킬 — using-agent-skills · code-review-and-quality · frontend-ui-engineering · accessibility-engineering · security-and-hardening · test-driven-development · performance-optimization

# Phase 9 Codex 리뷰 · 2026-12-04

**Request changes · Critical 0 · Important 7 · Nit 0**

대상 `claude/engineering-agent` @ `d210d4b35a7fc137680c09e0317cecce8cf5d238`. GitHub 브랜치와 로컬의 SHA를 대조하고 해당 커밋의 리뷰 사본에서 검증했다. 범위는 9R·9A·9B·9C다. [계획](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/tasks/plan-phase9.md) · [명세](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/spec/SPEC-delta-playtest3.md) · [X1 리포트](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/docs/reports/2026-12-04-x1-formation-bench.md) · [이슈 #5](https://github.com/jongha-rdy34/POKE-WAR/issues/5) · [Phase 8 리뷰](https://github.com/jongha-rdy34/POKE-WAR/blob/codex/review-phase8/docs/reviews/2026-12-04-phase8-codex.md)

## 지적

### 1. Important · 9R · 이벤트 모달이 마지막 확인 뒤 원래 포커스를 잃는다

확인 버튼으로 포커스한 뒤 `document.activeElement`를 저장해 복귀 대상으로 확인 버튼 자신을 잡습니다. 실제 컴포넌트의 effect 순서를 실행한 프로브에서 Tab과 Shift+Tab이 제어되고 Esc가 콜백에 닿았지만, 닫은 뒤 포커스가 body에 남았습니다. 배경이 `inert`가 되기 전에 호출부에서 복귀 대상을 보관하고 마지막 확인과 Esc 모두를 테스트해야 합니다. [모달](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/modals/EventModal.tsx#L14-L37) · [inert 호출부](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/App.tsx#L35-L48) · [기존 E2E](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/e2e/layout.spec.ts#L57-L66)

### 2. Important · 9R · 대봉기 동시 점거가 먼저 채택한 거점의 경로를 끊을 수 있다

거점을 추가할 때 새 후보만 이전 점거 후보를 피해 도달 가능한지 검사합니다. 축소한 경로에서 시드 1로 해안시티를 먼저 선정한 뒤 유일한 길목인 검방울시티도 점거해 해안시티에 닿지 못했습니다. 새 후보를 넣을 때 최종 점거 집합을 기준으로 앞서 채택한 거점도 다시 검사해야 합니다. [BFS](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/systems/unrest/uprising.ts#L50-L79) · [동시 점거 선택](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/systems/unrest/uprising.ts#L128-L138)

### 3. Important · 9A · 수도 위기 상한 예외가 일반 군사 결정에 적용될 수 있다

군사 큐의 첫 항목이 긴급이면 상한을 넘겨 큐에 진입하고, 실행 실패 뒤의 일반 결정까지 소비합니다. 상한 1이고 긴급 결정이 거절된 프로브에서 일반 군사 결정 두 개가 실행됐습니다. 각 후보에 상한 예외를 적용해 긴급 후보만 초과 슬롯을 쓸 수 있게 해야 합니다. [플래너](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ai/plan.ts#L91-L129)

### 4. Important · 9A · 같은 달의 전투 순서를 무시해 탈환율이 부풀 수 있다

한 거점이 같은 달에 두 번 손바뀜한 로그에서 첫 점령을 두 번째 상실의 탈환으로도 셉니다. 실제 탈환 1건을 2건으로 집계했습니다. 상실 이벤트 뒤의 로그만 탐색하고, 수도 함락까지 걸린 기간도 상실·탈환·패배 이벤트를 연결해 집계해야 합니다. [방어 집계](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/scripts/lib/ai-report.ts#L58-L72)

### 5. Important · 9B · X1 리포트가 승률 차이에 기준 승률의 신뢰구간을 적용한다

실험은 같은 시도의 종·레벨·방어측·시드를 고정했지만, 본문은 기준 승률의 단일 표본 구간 ±5.6pt를 대응 승률 차이 판정에 썼습니다. 시도별 승패 쌍의 차이로 구간을 계산하고, 차이가 검출되지 않은 경우 동등하다고 결론 내리려면 별도의 동등성 기준이 필요합니다. [벤치 집계](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/scripts/lib/formation-bench.ts#L73-L85) · [X1 보고서](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/docs/reports/2026-12-04-x1-formation-bench.md#L8-L30)

### 6. Important · 9B · X2는 초과 피해를 포함해 실제 HP 감소 기여를 왜곡한다

HP 1인 상대에게 90 피해가 기록되고 다른 포켓몬이 실제 HP 50을 깎은 로그에서 피카츄를 아군 피해의 64%로 표시했습니다. 피해량 합산에는 각 대상의 직전 HP와 `hpAfter` 차이를 사용해야 합니다. 받은 피해와 상성 비중도 같은 정의를 사용해야 합니다. [전투 로그 생성](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/systems/battle/simulate.ts#L123-L135) · [해설 합산](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/battle-factors.ts#L17-L27)

### 7. Important · 9C · 다크 모드에서 고지와 자원 수입 문구의 대비가 부족하다

실제 CSS 값으로 앱의 비공식 고지 2.93:1, 패널 제목 보조 텍스트 2.57:1, 양의 자원 수입 3.08:1을 계산했습니다. 모두 작은 텍스트 4.5:1 기준에 못 미칩니다. 다크 테마의 의미별 색상 토큰을 적용하고 기존 표면 테스트에 이 텍스트 조합을 추가해야 합니다. [고지](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/app.css#L11) · [패널 제목](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/app.css#L32-L38) · [수입](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/app.css#L114) · [다크 테마](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/app.css#L207-L220)

## 검증 실행

| 명령 | 결과 |
| --- | --- |
| `node -v` / `npm ci` | Node `v24.18.0`. `npm ci --offline --no-audit --no-fund --fetch-retries=0` 종료 0, 200개 설치. |
| `npm run verify` | 종료 1. 기본 Bash가 WSL `E_ACCESSDENIED`를 반환. `typecheck`, `lint`, `build`는 별도로 실행해 모두 통과. 빌드 메인 청크 1,025.52 kB, gzip 225.26 kB. |
| Vitest 보완 실행 | 스레드 워커로 `tests/sim.test.ts`를 제외한 단위 테스트 492개 중 491개 통과. 동시 실행 중 전쟁 성능 테스트만 85.03ms로 50ms 상한 초과. 이후 1워커 대상 재실행에서 이 테스트를 포함한 99/99 통과. CLI sim 명령은 별도로 실행했다. |
| `npm run test:e2e` | 종료 1, `spawn EPERM`. Chromium 직접 시작도 같은 오류. 인앱 브라우저는 `[REVIEW]POKE-WAR` 경로의 권한 글로브 처리에서 초기화 실패. 실제 브라우저 키보드·드래그·이미지 오류·다크 모드 전 화면 조작 미검증. |
| `npm run sim -- --seed 1 --turns 36 --check-determinism` | 종료 0, 결정성 `true`, 해시 `c5f1148ad84cb77f`, 불변식 위반 0. 최대 턴 485.94ms, AI 473.49ms. 동시 실행 환경 측정값. |
| `npm run sim -- --seeds 10 --seed 1` | 종료 0. 침공 10/10판, 154건. A7d 통과, 17턴 노말 AI 주력 평균 50.2. 수도 함락 로그 16건, 탈환 3건, 패배 4건. 거점 탈환율의 집계 결함은 지적 4 참조. |
| `npm run sim -- --battle-bench` | 종료 0. 전쟁 31.65ms, 리그 13.83ms 평균. 원거리 배율 0.8에서 물리 전용 팀 승률 53.0%. |
| `npm run sim -- --formation-bench --battles 300` | 종료 0, 시드 42에서 기존 X1 리포트 점추정치 재현. 대응 구간은 추가 프로브로 산출. |
| `node docs/reviews/probes/phase9-regressions.ts` | 종료 0, 원래 고립 사례의 수정과 새 동시 점거 사례, 모달 효과 순서, 군사 상한, 방어 집계, 초과 피해, CSS 대비를 재현. 프로브 종료 0은 제시한 관찰값을 재현했다는 의미다. |
| `node docs/reviews/probes/phase9-x1-paired.ts` | 종료 0, 원본 300시도와 점추정치 일치. 시도별 대응 차이의 95% 구간 계산. |

[회귀 프로브](probes/phase9-regressions.ts) · [X1 대응 구간 프로브](probes/phase9-x1-paired.ts)

## 9R · 이슈 #5 후속

| 항목 | 확인 결과 |
| --- | --- |
| 수도 흡수 | 기존 정복 회귀 테스트 통과. 주인 없는 반란군과 아지트의 `against`가 승계 진영으로 갱신되고, 패배 진영의 활성 아지트 기록은 대기 상태가 된다. 승계한 아지트의 진압과 저장 일관성 경로를 확인했다. [흡수](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/systems/conquest/victory.ts#L39-L54) |
| 해안시티 도달 가능성 | 이전 고립 사례 통과. 부대에서 자기 거점으로 BFS를 수행한다. 동시에 생성될 다른 봉기가 길목을 점거하는 경우가 남았다. |
| 모달 포커스 | effect 프로브에서 Tab·Shift+Tab과 문서 Esc 처리 확인. body 포털 및 앱 `inert` 선언을 확인했다. 포커스 복귀 결함을 재현했고 네이티브 `inert`는 Chromium에서 실행하지 못했다. |
| 훈련 카드·원티드 행 대비 | 기존 회귀 테스트 통과. 다크 모드 본문 대비는 각각 11.14:1 및 10.45:1. |
| 10시드 종료 코드 | 종료 0. 10판 모두 침공이 발생해 이전의 종료 코드 1 조건을 해소했다. |
| Showdown 이미지 | 트레이너 이미지의 번들 전환과 로컬 파일명을 확인했다. 외부 referrer에 의존했던 경로는 같은 출처의 파일로 바뀌었다. |

## 9A · 규칙과 AI

- **훈련** — 평균까지 남은 경험치를 훈련장 목표 턴에서 이미 경과한 턴을 뺀 값으로 나눈다. 테스트에서 Lv1 10턴, Lv3 5턴, Lv5 3턴을 확인했다. 평균은 본인을 제외한 상위 6마리의 평균을 내림한다. [공식](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/systems/roster/training.ts#L65-L93)
- **난이도** — 이지 1.7, 노말 2.25, 하드 2.8. 공통 `gainExp`는 `controller === 'ai'`만 난이도 배율을 적용한다. 전투·훈련·이상한사탕 경로, 플레이어 불변, 세이브 v15 및 v14 기본값 노말 테스트를 확인했다. 노말 10시드의 17턴 50.2를 재현했다. 명세의 플레이어 기준과 비교할 때 동일한 플레이어 대전 표본으로 측정한 값의 의미는 갖지 않는다. [경험치](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/systems/roster/evolution.ts#L62-L82) · [세이브 이전](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/systems/save.ts#L401-L414) · [테스트](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/tests/systems/difficulty.test.ts)
- **AI 방어** — 위협받은 자기 거점에 주둔하고 지역 탈환·인접 적 역공에 0.45 임계값을 사용한다. 수도 위기에는 긴급 후보가 군사 상한 예외로 표시되고 10시드 A7d가 통과했다. 후보가 거절되는 경우 상한 누수와 같은 달 탈환 중복 집계가 남았다. 방어 주둔 시도율 및 수도 함락까지 걸린 기간 분포는 현재 집계에 없다. [방어 후보](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ai/domains/military.ts#L167-L255) · [방어 집계](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/scripts/lib/ai-report.ts#L58-L72)

## 9B · 전투 측정과 해설

X1의 전쟁·리그는 각각 시드 42로 300회, 전설 제외 풀의 양팀 무작위 추첨, 전원 Lv40, 방어측 추천 진형·공격적으로 고정된다. 한 시도 안에서 공격측 배치·역할·작전만 바꾸고 동일한 시작 시드를 쓴다. 변형에 따라 전투 중 난수 소비 순서는 달라질 수 있다. 해당 방어 진형에서의 조건부 결과이며, 배치와 역할을 함께 다시 산출하는 변형은 두 효과를 따로 분리할 수 없다.

| 기준 대비 | 전쟁 차이 및 대응 95% 구간 | 리그 차이 및 대응 95% 구간 |
| --- | --- | --- |
| 무작위 칸·역할 | +2.67pt [−2.48, +7.81] | +1.00pt [−3.19, +5.19] |
| 역할 반전 | +12.00pt [+7.48, +16.52] | +12.67pt [+7.98, +17.35] |
| 전원 후방 | +17.67pt [+12.87, +22.46] | +16.00pt [+11.45, +20.55] |
| 체력 보존 | −25.00pt [−29.99, −20.01] | −23.33pt [−28.13, −18.54] |

표의 신뢰구간은 시도별 대응 차이에 대한 정규 근사이며 개별 비교 기준이다. 여러 변형의 동시 검정 보정은 적용하지 않았다. 전체 변형의 수치는 대응 구간 프로브에서 확인할 수 있다. X2는 로그에서 격파, 상성, 레벨, 후퇴 및 시간 판정 후보를 최대 세 줄로 요약한다. 피해 합산은 지적 6을 재현했다. [해설 구현](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/battle-factors.ts)

## 9C · 이미지, 포커스 및 다크 테마

- **이미지** — 번들 트레이너 45개와 타입 아이콘 18개를 직접 읽어 PNG 헤더를 확인했다. 매니페스트의 파일 수와 실제 파일 수가 일치하고 모든 항목에 HTTPS 출처가 있다. 누락·미사용 검사는 단위 테스트를 통과했다. 파일 참조는 번들 매니페스트에서 계산해 세이브 입력이 선택 가능한 자체 호스팅 이미지 URL을 바꾸지 않는다. [출처](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/content/assets-sources.json) · [경로](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/assets.ts) · [자산 테스트](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/tests/ui/assets.test.ts)
- **첫 화면과 타입 대체 표시** — 새 게임 카드에서 남녀 트레이너 그림, 타입 이미지의 한국어 대체 텍스트, 오류 시 타입 칩과 트레이너 엠블럼 분기를 확인했다. 실제 이미지 오류를 브라우저에 주입하는 검증은 남아 있다. 지역 지도 선택은 검토 범위에서 제외했다. [새 게임](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/screens/NewGame.tsx#L73-L94) · [타입 아이콘](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/components/TypeMark.tsx#L9-L19)
- **일괄 방출·부대 편성·역할** — 선택 모드에서 카드 클릭이 체크박스와 같은 결과를 내며, 내부 버튼·셀렉트·인풋·라벨은 해당 컨트롤의 클릭을 유지한다. 체크박스와 편성 셀렉트가 키보드 경로를 제공한다. 역할은 이름을 가진 버튼이며 `aria-pressed`로 현재 값을 표시한다. 관련 E2E는 실행기 제한으로 미검증이다. [편성과 방출](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/panels/Army.tsx#L169-L214) · [역할 버튼](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/src/ui/screens/PreBattle.tsx#L197-L215)
- **다크 모드** — 훈련·원티드·선택 강조 표면 조합은 테스트가 통과했다. 공통 고지·패널 보조 글자·자원 수입에 대한 별도 CSS 계산에서 지적 7을 확인했다. 전 화면의 브라우저 실측은 남아 있다.
- **가져오기·저장** — 8 MiB·32단계 제한, IndexedDB complete/abort 및 비동기 open 실패 대체 저장 테스트가 통과했다. 실제 Chromium의 파일 선택·IndexedDB는 실행기 제한으로 미검증이다. [저장 테스트](https://github.com/jongha-rdy34/POKE-WAR/blob/d210d4b35a7fc137680c09e0317cecce8cf5d238/tests/persistence/saves.test.ts#L92-L120)
