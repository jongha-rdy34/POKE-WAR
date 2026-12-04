적용 스킬 — using-agent-skills · code-review-and-quality · frontend-ui-engineering · accessibility-engineering · security-and-hardening · test-driven-development · performance-optimization

# Phase 8 Codex 리뷰 · 2026-12-04

**Request changes · Critical 0 · Important 5 · Nit 1**

대상 `claude/engineering-agent` @ `c958d7efce4bcad907382193225a3f1b7e7b523f`. 8R·8A·8B를 검토했다. GitHub 브랜치와 로컬 SHA가 일치해 [REVIEW] 사본에서 실행했다. 참조 문서는 Phase 8 계획, 두 번째 플레이테스트 규칙·UI 명세와 Phase 7 리포트다. [계획](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/tasks/plan-phase8.md) · [규칙](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/spec/SPEC-delta-playtest2.md) · [UI](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/docs/design/08-playtest-2.md) · [이슈 #4](https://github.com/jongha-rdy34/POKE-WAR/issues/4) · [Phase 7 리포트](https://github.com/jongha-rdy34/POKE-WAR/blob/codex/review-phase7/docs/reviews/2026-12-02-phase7-codex.md)

## 지적

### 1. Important · 수도 흡수 뒤 반란군과 아지트의 진영 참조가 어긋난다

성도의 체리그로브시티 반란군은 수도 함락 3개월 뒤에도 패배한 성도를 `against`로 보유한다. 반란 거점은 `owner: null`이라 흡수 시 세력 대상을 갱신하는 조건에서 빠진다. 레드의 노랑시티 아지트는 성도 소유로 넘어가지만 퀘스트와 아지트는 관동을 참조해 성도의 인접 부대로 진압하려 하면 `the node is already ours`가 반환된다. 세력의 원래 대상과 현재 소유자를 구분하고, 새 소유자가 진압할 수 있도록 소유권·퀘스트·저장 검증의 계약을 맞춘다. [흡수](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/conquest/victory.ts#L38-L49) · [침공](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/conquest/invade.ts#L87-L99)

### 2. Important · 부대가 도달할 수 없는 거점에 대봉기가 생성된다

`reachable`은 이웃 거점의 소유 진영에 부대가 한 개라도 있으면 통과한다. 태초마을에 유일한 부대가 있고 검방울시티에 고립된 영토가 있는 상태에서 해안시티에 대봉기가 생성됐다. 태초마을에서 이동 가능한 아군 이웃은 0개였다. 실제 부대 위치에서 허용되는 육로·해로와 동시 점거 후의 연결성을 검사한다. [생성 조건](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/unrest/uprising.ts#L50-L57) · [대봉기 생성](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/unrest/uprising.ts#L109-L124)

### 3. Important · 이벤트 모달에서 키보드 포커스가 배경으로 빠질 수 있다

코드상 확인 버튼에 최초 포커스를 주고 모달 내부에서만 Esc를 받는다. Tab·Shift+Tab 순환, 배경 비활성화, 닫은 뒤 포커스 복귀 경로가 없어 배경에 포커스가 간 경우 그 Esc도 모달에 전달되지 않는다. 다음 사건에는 확인 버튼에 다시 포커스를 주고 마지막 사건을 닫을 때 원래 조작 위치로 복귀시킨다. 브라우저 입력 재현은 실행기 제한으로 남았다. [모달](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/modals/EventModal.tsx#L7-L19) · [호출부](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/App.tsx#L77-L97)

### 4. Important · 8B 훈련 카드와 원티드 행의 다크 모드 대비가 약 1.1:1이다

다크 모드 기본 글자 #e6e9ef 위에 밝은 배경을 쓰는 두 컴포넌트에서 본문 대비가 훈련 카드 1.13:1, 원티드 행 1.12:1이다. 테마에 맞는 배경·텍스트 토큰으로 작은 글자 4.5:1을 충족시킨다. [다크 테마](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/app.css#L207-L220) · [카드와 행](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/app.css#L245-L276)

### 5. Important · 트레이너와 지역 지도에 실제 파일과 맞지 않는 URL이 있다

트레이너 7개 이름은 Showdown 원본 디렉터리에 없고, 지도 3개 설정 경로에서 이미지 응답을 얻지 못했다. 승인된 호스트 안에서 정확한 파일명을 찾아 실제 이미지 응답과 대체 표시를 확인한다. 확인 수준은 아래 표에 기록했다. [소스 목록](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/content/assets-sources.json)

### 6. Nit · 외부 이미지 요청에 명시적인 referrer 정책이 없다

트레이너 `img`와 지역 지도 SVG `image`에 명시적인 referrer 정책이 없다. 외부 이미지 로드에 `no-referrer`가 필요하다면 SVG 경로까지 포함해 문서 정책이나 적절한 로딩 계층에서 적용한다. [초상](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/components/TrainerPortrait.tsx#L5-L9) · [지도](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/map/WorldMap.tsx#L60-L72)

## 검증 실행

| 명령 | 결과 |
| --- | --- |
| Node 및 설치 | Node `v24.18.0`. 일반 `npm ci`는 레지스트리 프록시 연결 거부로 중단. `npm ci --offline --no-audit --no-fund --fetch-retries=0` 종료 0, 200 패키지 설치. |
| `npm run verify` | 실행 실패. WSL Bash `E_ACCESSDENIED`, Git Bash `CreateFileMapping` Win32 오류 5. 하위 `typecheck`, `lint`, `build`는 각각 종료 0. 빌드는 메인 청크 1,015.14 kB(222.00 kB gzip) 경고. |
| `npm run test:coverage` | 기본 forks는 `spawn EPERM`. 스레드 워커로 479개 중 471개 통과, 8개 실패. 자식 프로세스가 필요한 sim 래퍼 4개 `EPERM`, 린트 경계·원티드 분포·세이브 왕복 각 1개 기본 5초 초과, 전투 성능 1개 평균 153.22ms. 1워커 및 45초 제한으로 두 묶음 63개와 108개 전부 통과. 이 재실행에서 앞의 시간·전투 성능 실패 4개가 모두 해소됐다. |
| `npm run test:e2e` | `spawn EPERM`. Chromium 직접 기동도 동일. 인앱 브라우저는 `[REVIEW]POKE-WAR` 경로의 브래킷을 권한 글로브로 해석해 초기화에 실패했다. 브라우저 E2E, 390×844 상호작용, 외부 이미지 대체 표시의 실동작 미확인. |
| `npm run sim -- --seed 1 --turns 36 --check-determinism` | 종료 0. 결정성 `true`, 해시 `ec1515ef0e19594a`, 불변식 위반 0. 총 7.26초, 최장 턴 481.57ms(AI 476.27ms). 여러 검증 명령과 동시 실행한 측정값. |
| `npm run sim -- --seeds 10 --seed 1` | 2회 종료 1. 침공 3/10판·14건, 사천왕 통과 4/30진영, 봉기 발생 0. 출력에는 `A7d: pass`가 표시되지만 그 출력 직후 침공이 없던 7판을 실패에 추가한다. 재실행 최대 AI 턴 200ms. [종료 판정](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/scripts/lib/ai-report.ts#L181-L183) |
| `npm run sim -- --seeds 10 --seed 1 --turns 72 --length unlimited` | 종료 0. 봉기 35거점, 진압 21거점. 봉기 세력이 남은 73개월 중 침공 0건인 달 28개월, 한 판 최대 12개월. 이 지표는 동시 발생을 센다. 휴전이 직접 막은 침공 건수는 측정하지 않는다. |
| `npm run sim -- --battle-bench` | 종료 0. 전쟁 200회 평균 29.42ms·최대 127.48ms, 리그 200회 평균 11.45ms·최대 83.56ms. 물리 전용 팀 승률 63.5%. |
| `node docs/reviews/probes/phase8-rules.ts` | 종료 0. 8R 경계값·대비 및 8A 흡수·봉기, 8B 다크 대비 재현. 프로브는 수도 점령 상태와 고립 지형을 직접 구성한다. |

[규칙·대비 프로브](probes/phase8-rules.ts)

## 8R · 이슈 #4

| 항목 | 확인 결과 |
| --- | --- |
| 닫힌 거점의 기존 조우 | 열린 상태를 잃은 기존 조우의 포획 명령이 거부되고 월말 정리 테스트 통과. [테스트](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/tests/systems/capture.test.ts#L248-L263) |
| IndexedDB commit과 abort | IndexedDB 모의 객체에서 요청 성공 뒤 트랜잭션 중단 시 실패, 정상 complete 시 성공을 확인. [테스트](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/tests/persistence/saves.test.ts#L92-L99) |
| 비동기 open 실패 | IndexedDB 모의 객체의 비동기 open 실패 뒤 메모리 전환 1회 및 쓰기·읽기 성공. [테스트](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/tests/persistence/saves.test.ts#L101-L112) |
| 가져오기 8 MiB와 32단계 | 두 한도 각각 경계 통과와 한 단위 초과 거절을 프로브로 확인. 파일 크기는 읽기 전에 검사하며 파일 읽기 예외를 한국어로 안내하는 분기를 확인. [파일 가져오기](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/saves.ts#L89-L106) |
| 다크 모드 안정도 경고 | 실제 CSS 글자색과 90% 불투명 오버레이를 합성해 가장 밝은 하부 표면에서도 최소 5.72:1. [CSS](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/app.css#L207-L215) |

IndexedDB 항목은 기존 모의 테스트로 실행했다. 파일 선택 UI와 실제 Chromium IndexedDB 연결은 E2E 기동 제한으로 확인하지 못했다.

## 8A · 규칙 확인

- 기술은 공격 ≥ 특수공격이면 물리형으로 선택하며, 근접 단계 같은 분류를 먼저 검색한다. 종·챔피언 기술 오버라이드가 따로 유지된다. 기술 회귀 테스트와 벤치 통과. [기술 선택](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/content/moves.ts#L20-L49)
- 생성 데이터의 리전폼 관련 18개 진화 링크를 검증하는 테스트가 통과했다. 모래두지→고지 Lv22와 찌리리공→붐볼 Lv30 외 대상은 디그다→닥트리오, 나옹→페르시온, 꼬마돌→데구리, 질퍽이→질뻐기, 꼬렛→레트라, 포니타→날쌩마, 탕구리→텅구리, 또가스→또도가스, 지그제구리→직구리, 마그케인→블레이범, 식스테일→나인테일, 가디→윈디, 아라리→나시, 피카츄→라이츄, 데구리→딱구리, 야돈→야도란이다. PokeAPI를 다시 받아 생성하는 검증은 실행 환경의 외부 접속 제한으로 미실행. [전수 점검 테스트](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/tests/content/species-build.test.ts#L108-L130)
- 사천왕 개별 도전과 챔피언 단독 도전, v13→v14 변환 테스트 통과. 이전 연전의 `eliteFourBest`를 순서대로 인덱스 목록에 옮기며 전원 격파 플래그가 있으면 전원을 보존한다. [도전](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/league/challenge.ts#L127-L191) · [마이그레이션](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/save.ts#L370-L397)
- 수도 3턴 뒤 일반 거점 이전과 부대 해산을 확인했다. 반란군 참조와 아지트 진압은 지적 1의 재현을 확인했다. 기존 아지트 퀘스트와 세이브 검증은 원래 퀘스트 진영을 참조한다. [승리 처리](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/conquest/victory.ts#L52-L73) · [퀘스트 검증](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/save.ts#L156-L165)
- 봉기 휴전 3개월 상한 및 인접 지역 범위 테스트 통과. 실제 지도에서는 세 지역이 모두 연결된 경우가 있어 파급 범위가 넓다. 도달 가능성은 지적 2에서 별도 재현했다. [테스트](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/tests/systems/unrest/uprising.test.ts)
- 원티드 출현표 제한, 최대 수, 중복, 열린 거점 검사 및 1,500시드 가중치 분포 테스트 통과. 코드상 지정은 진영별로 남아 소유권 이전 시 새 소유자에게 넘어가지 않으며, 이전 진영이 열린 거점으로 재획득하면 기존 지정이 다시 적용된다. [원티드](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/roster/capture.ts#L186-L216)
- 훈련 회귀 테스트 통과. 배정 시 편성 해제, 부대 편성 시 훈련 해제, 항해 및 해당 월 전투 후 배정 제한, 출전 검증의 훈련 잠금과 세이브의 초과·중복·편성 충돌 검사를 확인했다. [훈련](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/roster/training.ts#L26-L54) · [부대](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/conquest/squads.ts#L61-L93) · [저장](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/save.ts#L58-L71)

## 8B · UI 및 접근성

- 편성 드래그와 키보드 `배치` 목록이 동일한 명령 조합을 사용한다. 다중 명령은 사전 검증 후 적용하며, 일괄 방출에 확인·취소를 제공한다. 명령 조합 테스트는 통과했다. 실제 드래그 및 키 입력은 E2E 기동 제한으로 미실행. [편성·일괄 방출](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/panels/Army.tsx#L44-L208)
- 사건은 하나씩 표시하고 Esc와 확인이 현재 사건을 소비한다. 이어하기·가져오기는 읽은 로그의 끝부터 새 사건을 찾는다. 이벤트 변환 테스트 통과. 모달 포커스는 지적 3 참조. [큐](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/App.tsx#L35-L69)
- 전투 준비의 초기 추천은 상대 종의 타입 상성과 아군 레벨을 `pickTeam`으로 평가하고 `ordersFor`로 배치한다. 상대 개체 레벨은 화면에 표시되며 추천 점수 입력은 아니다. 지도는 부대별 최고 레벨 종의 스프라이트와 거점당 최대 3개 표시를 사용한다. [전투 준비](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/screens/PreBattle.tsx#L61-L73) · [추천](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ai/team.ts#L14-L43) · [지도](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/map/WorldMap.tsx#L108-L124)
- 기존 390×844 스크린샷에서 지도와 조작 바가 한 열에 배치된 상태를 확인했다. 현재 빌드의 전체 화면 너비, 둘 이상의 패널 및 조작 경로 실측은 남아 있다. 지도 렌더링 시간은 실측하지 못했다. [390×844 스크린샷](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/docs/screenshots/phase8/map-390x844.png)

## 외부 이미지

| 결과 | URL 또는 파일명 |
| --- | --- |
| Showdown 이미지 열림 | 32/41 |
| Showdown 원본 디렉터리에서 정확한 파일명 부재, 직접 열기 실패 | `lorelei.png`, `agatha.png`, `tateandliza.png`, `phoebe.png`, `drake.png`, `maxie.png`, `archie.png` |
| 디렉터리에는 있으나 직접 열기 실패 | `falkner.png`, `chuck.png` |
| Bulbagarden 지정 경로에서 이미지 응답 미확인 | `Kanto_HGSS_map.png`, `Johto_HGSS_map.png`, `Hoenn_ORAS_map.png` |

44개 URL을 직접 열었다. 열기 실패 응답에는 HTTP 코드가 없어 **HTTP 404 확정 목록은 비어 있다**. 트레이너 7개는 원본 파일 목록 대조까지 완료했다. 아카이브에서 실제로 찾은 대조 파일명은 `HGSS_Kanto.png`, `JohtoMap.png`, `Hoenn_ORAS.png`다. 호스트가 제공한 실제 파일명은 아래 출처에서 확인할 수 있다. [Showdown 디렉터리](https://play.pokemonshowdown.com/sprites/trainers/) · [관동](https://archives.bulbagarden.net/wiki/File:HGSS_Kanto.png) · [성도](https://archives.bulbagarden.net/wiki/File:JohtoMap.png) · [호연](https://archives.bulbagarden.net/wiki/File:Hoenn_ORAS.png)

트레이너의 `onError`는 엠블럼으로 전환하고, 지역 지도는 실패한 이미지만 숨겨 SVG 바탕을 유지한다. 대체 표시는 코드 경로를 확인했다. 설정 URL 44개 모두 HTTPS다. 세이브는 종 ID와 트레이너 ID를 콘텐츠와 대조하고, 이미지 경로는 번들 콘텐츠 및 승인 매니페스트에서 가져온다. 이번 범위에서 세이브가 외부 URL을 직접 넘기는 경로를 찾지 못했다. [URL 매핑](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/ui/assets.ts#L1-L15) · [세이브 검증](https://github.com/jongha-rdy34/POKE-WAR/blob/c958d7efce4bcad907382193225a3f1b7e7b523f/src/systems/save.ts#L30-L38)
