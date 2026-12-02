검증 미실행

적용 스킬: using-agent-skills · code-review-and-quality · frontend-ui-engineering · accessibility-engineering · security-and-hardening · performance-optimization · test-driven-development

# Phase 7 Codex 리뷰 — 2026-12-02

**Request changes · Critical 0 · Important 4 · Nit 1**

대상 `claude/engineering-agent` @ `59398091f53aeb9df04a18db588ff23afb59e6c7`. GitHub의 브랜치 SHA를 고정해 코드와 문서를 정적으로 확인했다. Windows 실행기는 관리형 네트워크에 필요한 elevated sandbox backend가 없어 프로세스를 만들지 못했다. 대체 런타임도 CODEX_CLI_PATH 부재로 시작하지 못했고 커밋의 PR CI 실행 기록은 조회되지 않았다.

| 검증 | 결과 |
|---|---|
| 체크아웃 및 npm ci | 미실행 |
| verify 또는 test·typecheck·lint·build | 미실행 |
| E2E·Chromium | 미실행 |
| seed 1 36턴 결정성, 10시드 | 미실행 |
| 새로고침 저장 왕복, 지도 대비·화면 크기·성능 | 브라우저 및 측정 미실행 |

## 7R

| 항목 | 확인 |
|---|---|
| CR1 | AI와 정찰이 scoutDefenders를 공유. AI는 공개 명단을 만 HP로 재구성. 공개 명단이 고정된 상태에서 HP를 바꾸는 테스트가 있다. 비주둔 포켓몬은 수비대 레벨 산출에 간접적으로 쓰이며, 그 결과는 공개 정찰에 표시된다. 실제 전투 구성에서 위치·역할과 양측 설정도 재사용한다. |
| CR2 | 결정 단위로 예산을 차감하고 A7d를 판정하며, 로그에서 수락된 명령을 따로 센다. 10시드 재측정 미실행. |
| CR3 | 훈련장 수확 체감 적용, 보강은 우선순위만 높인다. 연구 시설 퀘스트 예외 유지. |

이슈 #3에 정적 확인 결과를 남기고 완료 처리했다.

## 지적

### 1. Important — 닫힌 거점의 기존 조우에 포획 명령이 통과한다

월말 조우 생성은 항해 도착·반란·봉기보다 먼저 실행된다. 조우가 생성된 거점이 같은 월말에 이탈해도 기존 조우가 남으며, 포획 명령은 조우 ID와 진영만 대조한다. 정상 월말 경로에서 조우 생성 뒤 거점 이탈을 구성해 거점 열림과 명령 거부를 함께 확인한다. 최종 소유권 기준으로 조우를 정리하고, 명령 검증에서도 현재 열린 거점을 검사한다. [코드](https://github.com/jongha-rdy34/POKE-WAR/blob/59398091f53aeb9df04a18db588ff23afb59e6c7/src/systems/roster/capture.ts#L142-L152)

### 2. Important — 자동 저장 성공이 IndexedDB 커밋보다 먼저 보고된다

쓰기와 삭제 Promise가 요청의 success에서 완료된다. 이후 트랜잭션이 중단되면 UI는 실패를 반영하지 못한다. 쓰기 요청 성공 뒤 트랜잭션이 중단되는 경우를 테스트하고, complete까지 기다리며 abort/error를 실패로 전달한다. [코드](https://github.com/jongha-rdy34/POKE-WAR/blob/59398091f53aeb9df04a18db588ff23afb59e6c7/src/persistence/saves.ts#L63-L86)

### 3. Important — IndexedDB 비동기 초기화 실패가 메모리 대체로 이어지지 않는다

스토어 생성은 DB 열기를 지연하고, 비동기 list 오류 경로는 메시지만 남긴다. IndexedDB API가 노출됐지만 open 요청이 실패하는 경우 메모리 대체가 작동하지 않는다. 최초 연결 실패를 대체 저장소로 연결하고 탭을 닫으면 사라지는 상태임을 표시한다. 저장소 읽기·삭제 실패도 한국어 UI 오류로 전달한다. [코드](https://github.com/jongha-rdy34/POKE-WAR/blob/59398091f53aeb9df04a18db588ff23afb59e6c7/src/ui/saves.ts#L11-L40)

### 4. Important — 가져오기에서 파일 크기와 구조를 제한하지 않는다

전체 파일을 읽고 메인 스레드에서 파싱한다. loadGame의 버전 판정은 검증 전에 파싱·재직렬화를 수행한다. 파일 크기를 먼저 제한하고, 허용 스키마와 중첩 한도를 적용하며, 읽기 실패를 한국어 메시지로 처리한다. 손상된 JSON 처리 경로는 확인했고 프로토타입 오염에 대한 실행 검증은 하지 못했다. [코드](https://github.com/jongha-rdy34/POKE-WAR/blob/59398091f53aeb9df04a18db588ff23afb59e6c7/src/ui/saves.ts#L78-L89)

### 5. Nit — 다크 모드 낮은 안정도 텍스트 대비 부족

낮은 안정도 글자색 #b3261e가 다크 모드에서도 유지된다. 오버레이 배경의 기본 다크 색상 #1e232b와 불투명 기준 약 2.4:1이다. 다크 모드 전용 경고색 토큰을 두고 실제 합성 배경에서 작은 텍스트 대비를 확인한다. [코드](https://github.com/jongha-rdy34/POKE-WAR/blob/59398091f53aeb9df04a18db588ff23afb59e6c7/src/ui/app.css#L141-L145)

## 범위별 확인

- **7A** — 시작·배지·인접 무체육관·타 지역 점령을 열린 거점 계산에 반영한다. 현재 소유권과 조우의 일관성은 지적 1 참조. 레벨은 주력 평균과 꼬리 설정으로 뽑고 1~100에 제한한다. 조건 없는 레벨 진화만 추적한다. 체육관은 같은 위치의 부대와 부대별·대상별 월 제한을 검사하고, 리그 연전은 진영 단위 제한을 유지한다. v13은 기존 부대를 유지하며 부대가 없는 경우에만 기본 부대를 만들고 예전 이동 명령 로그를 삭제한다. 전투와 AI는 압축 상성 경로를 공유한다. 경계 사례 실행과 재측정은 남아 있다.
- **7B** — 빈 슬롯 우선, 모두 차 있으면 저장 시간이 가장 오래된 슬롯을 선택한다. 이어하기와 파일 가져오기는 loadGame 경로를 쓰고 내보내기는 현재 게임을 직렬화한다. 저장 후 새로고침, 파일 왕복 및 손상 JSON E2E가 저장소에 있으나 실행하지 못했다.
- **7C** — 지도 중심 레이아웃, 부대 하이라이트와 거점 카드, 체육관 카드, 오버레이, 건물 전후 효과, 자원 용도·수지와 조우 카드 경로를 확인했다. SVG 거점은 Tab·Enter·Space와 상태를 포함한 aria-label을 제공한다. 탭은 좌우 화살표를 처리한다. 이동과 침공은 실선과 점선을 함께 써 구분한다. 1180px 이하 한 열 CSS를 확인했다. 1280×720·1920×1080과 다크 모드의 실제 화면 검증은 남아 있다.
- **개발 버튼** — ?dev=1일 때만 App에서 버튼 콜백을 전달한다. 스크린샷에 버튼이 보이는 것은 개발 플래그 경로와 일치한다. 촬영 URL 자체는 기록에서 확인되지 않았다. [App](https://github.com/jongha-rdy34/POKE-WAR/blob/59398091f53aeb9df04a18db588ff23afb59e6c7/src/ui/App.tsx#L33-L36) · [MapView](https://github.com/jongha-rdy34/POKE-WAR/blob/59398091f53aeb9df04a18db588ff23afb59e6c7/src/ui/screens/MapView.tsx#L94-L98)
- **지도·엠블럼과 성능** — 지도 윤곽은 좌표의 볼록 껍질로 그리며 트레이너 엠블럼은 SVG 도형으로 만든다. 해당 렌더 경로에서 공식 지도·트레이너 이미지 참조를 찾지 못했다. 지도 좌표·간선·윤곽은 메모이제이션하고, 거점별 부대 조회는 지도 렌더마다 실행된다. 부대 하이라이트는 인접 후보를 명령 검증으로 좁힌다. SVG 렌더 비용과 한 턴 처리 시간은 미측정이다.
