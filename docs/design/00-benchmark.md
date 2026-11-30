# 00. 벤치마크 & IP 활용 범위 조사

- 작성: head 세션 · 2026-11-30
- 적용 스킬: `using-agent-skills` → `idea-refine` (발산 단계: 시장/선례 조사). 다음 단계는 `interview-me` → `spec-driven-development`.
- 콘셉트(사용자 제시): 포켓몬 IP + 클래시 오브 클랜(CoC)식 **기지 건설·약탈 전쟁 시뮬레이션**

---

## 1. 유사 팬게임이 이미 있는가?

**결론: 포켓몬 × CoC식(기지 건설 + 비동기 약탈 + 클랜전) 팬게임은 찾지 못했다.** 한국어·영어로 검색했지만 가장 가까운 것은 타워 디펜스류였다. 빈 자리이므로 차별화가 되지만, 참고할 선례가 없다는 뜻이기도 하다.

| 가장 가까운 장르 | 사례 | CoC와 겹치는 부분 | 빠진 부분 |
| --- | --- | --- | --- |
| 타워 디펜스 | Pokémon Tower Defense(PTD, 2012 Flash, 현재 브라우저 리바이벌), PokéPath TD, poketd.io, itch.io "Pokemon TD" | 포켓몬을 칸에 배치해 웨이브 방어, 역할(딜/탱/서포트) | 기지 건설·자원 경제·공격(약탈)·PvP |
| 공식 전략 스핀오프 (참고) | 포켓몬+노부나가의 야망(Conquest), 포켓몬 유나이트(MOBA) | 영토 점령, 진영전 | 기지 경영 |

## 2. 참고 팬게임 3종 분석

| | 포켓봉크 (PokeBonk) | 미궁 탐험대 | 포켓몬 FM (모던 포켓몬 매니저 / 포켓 매니저) |
| --- | --- | --- | --- |
| 원형 장르 | 메가봉크식 3D 뱀서라이크 | 포켓몬 불가사의 던전식 로그라이크 | 풋볼매니저식 구단 경영 |
| 플랫폼 | 브라우저(pokebonk.com), 모바일·한국어 지원 | 브라우저, 설치 없음 (GitHub Pages) | 웹 + Windows |
| 핵심 루프 | 야생 포켓몬 무리 처치 → 레벨업 → 업그레이드 카드 선택 → 궁극기 | 마을에서 의뢰 수령 → 무작위 던전 탐험(동료 최대 3) | 영입·육성 → 6:6 자동 배틀 → 6부에서 1부 리그로 승격 |
| 콘텐츠 규모 | 관동 맵, 시즌 2(새 맵, 기술 융합) | **포켓몬 1,045종** 선택 가능 | 리그 6단계 |
| IP 처리 | 무료. 게임 수정·자동화 금지(서버 있음) | 비공식·비상업 명시, **스프라이트를 외부 서버에서 불러옴(직접 배포 안 함)**, AGPL-3.0 공개 | 무료·비영리, 닌텐도/게임프리크/TPC와 무관 명시 |
| 제작 방식 | 개인 개발자 | 개인/소규모 | 1인 개발 + AI 도움 |

### 공통 성공 공식 → 우리 설계에 반영할 점
1. **검증된 인기 장르 + 포켓몬 수집·성장 이식.** 장르는 그대로 쓰고 수집·진화·타입 상성을 덧붙인다. CoC 장르도 같은 방식으로 가져올 수 있다.
2. **브라우저·무설치·모바일·한국어.** 셋 다 앱스토어를 거치지 않는다. 앱스토어는 IP 신고로 바로 내려가므로 유통 경로로 쓰지 않는다.
3. **무료·비영리 + 비공식 고지.** 아래 IP 항목과 연결된다.
4. **짧은 세션.** 한 판이 몇 분이다. CoC의 "공격 1회 3분"과 잘 맞는다.
5. **포켓몬 배틀은 자동 진행 + 플레이어는 상위 결정.** 배치·편성·전략만 맡는다. FM과 CoC가 모두 이 구조다.

## 3. 포켓몬 IP를 어디까지 쓸 수 있나

### 사실관계
- **공식 팬게임 허용 정책은 없다.** 닌텐도는 DMCA/EU 법에 따라 자사 재량으로 침해물을 삭제한다는 일반 방침만 두고 있다. 팬게임은 법적으로 허락받은 것이 아니라 **묵인되는 영역**이다.
- **단속 패턴:**
  - 유명해지거나 돈이 오가면 내려간다. Pokémon Uranium은 출시 직후 인기 때문에 DMCA를 받았다. Roblox의 Brick Bronze도 강제 종료됐다. 2016년 Game Jolt에서 팬게임 500여 건이 한꺼번에 내려갔다. 제작 툴 Pokémon Essentials도 삭제됐고, 2024년에는 팬게임 커뮤니티 Relic Castle이 폐쇄됐다.
  - 전 TPC 법무 책임자는 "프로젝트가 **펀딩을 받는지 지켜본다**"고 말했다. 수익화가 방아쇠라는 뜻이다.
  - PokeRogue 팀은 DMCA를 피하려고 **수익화를 일절 하지 않는다**는 원칙을 공개적으로 밝혔고 아직 서비스 중이다.
  - 상업적 무단 사용에는 강하게 대응한다. 중국 클론 게임 소송에서 1심 1.07억 위안(약 1,500만 달러) 배상이 나왔고 2024년 공개 사과와 함께 합의됐다.
  - 팰월드 소송은 저작권이 아니라 특허 소송이다. 2026년 현재 특허는 무효화·축소되는 쪽으로 가고 있다. 포획·소환 같은 **게임 메커니즘 자체는 독점이 약하다**는 신호다.
  - 포켓몬코리아는 2016년 "상업적 활동에만 법적 조치"라고 밝혔다. 오래된 발언이고 포켓몬 GO 맥락이라 팬게임에 그대로 적용할 수는 없다.
- 포켓봉크·미궁탐험대·포켓몬 FM에 대한 단속 보도는 확인되지 않았다(2026-11 기준).

### 위험도 표 (팬게임 기준)
| 요소 | 위험 | 권장 |
| --- | --- | --- |
| 수익화(광고, 후원, 유료 아이템, 크라우드펀딩) | **매우 높음** | 하지 않는다. 후원 링크도 두지 않는다 |
| 앱스토어 출시 | 높음 | 웹 배포만 (GitHub Pages 등) |
| "포켓몬" 로고·공식 명칭을 게임 제목에 사용 | 높음 | 제목은 독자적으로 짓고 "포켓몬 팬게임"이라고만 설명 |
| 공식 에셋(스프라이트·음악·3D 모델) 추출 후 동봉 | 중~높음 | 외부에서 불러오기(미궁탐험대 방식) 또는 자체 제작 |
| 포켓몬 이름·종족값·기술·타입 상성 데이터 | 중 | 팬게임이 관행적으로 쓰는 범위. 데이터는 PokeAPI 등에서 |
| 공식처럼 보이는 UI/브랜딩 | 중 | 비공식·비상업 고지를 상시 표시 |
| 장르 메커니즘(CoC식 건설·약탈) | 낮음 | 메커니즘은 써도 되지만 **CoC 에셋·명칭·UI는 베끼지 않는다**(Supercell IP) |
| 소스 공개 | 해당 없음 | 공개하면 내려가도 보존된다. 미궁탐험대는 AGPL |

### 아키텍처 권고: IP를 떼어낼 수 있게 설계
게임 규칙(건설·전투·경제)과 **"포켓몬 콘텐츠 팩"(종 데이터, 스프라이트 URL, 이름)**을 분리한다. 삭제 요청이 오거나 나중에 정식 출시로 바꿀 때 오리지널 몬스터 팩으로 교체할 수 있다. 팰월드나 Cassette Beasts 같은 오리지널 몬스터 게임이 가는 길이다.

## 4. 장르(CoC) 핵심 요소 → 포켓몬식 번역 초안 (발산용, 확정 아님)
| CoC 요소 | 포켓몬 번역 아이디어 |
| --- | --- |
| 마을·건물·벽 | 체육관/기지, 타입 속성 방어 시설(불꽃 포탑, 물 해자) |
| 자원(골드·엘릭서) | 열매·볼·꿈의 조각 등 2~3종 |
| 병력 훈련 | 포획·육성·진화. 레벨 대신 진화 단계 |
| 공격(3분, 별 3개) | 포켓몬 배치 → 자동 전투. 타입 상성이 핵심 수 싸움 |
| 수비 배치 | 수비 포켓몬 + 시설. 상성 커버리지를 짜는 퍼즐 |
| 클랜/클랜전 | 진영(팀) 단위 주간 영토전 |
| 비동기 PvP | 1단계는 **AI·고스트 기지 공격**(서버 없음), PvP는 2단계 |

## 5. 사용자 결정이 필요한 항목 (다음 단계 interview-me)
1. 목표: 개인 포트폴리오/학습, 커뮤니티 배포, 장차 상업화(오리지널 IP로 전환) 중 무엇인가
2. 플랫폼: 웹 브라우저(권장) / PC / 모바일 웹
3. 멀티플레이 범위: 싱글(AI 기지)로 시작할지, 처음부터 비동기 PvP(서버 필요)로 갈지
4. 그래픽: 2D 탑다운·아이소메트릭 / 3D, 스프라이트 출처
5. 세대 범위: 1세대 151종으로 시작할지, 전국도감으로 시작할지
6. "전쟁"의 비중: CoC식 약탈 중심인지, 영토 점령(전략 지도) 중심인지

---

## 출처
- 포켓봉크: [게임플](https://www.gameple.co.kr/news/articleView.html?idxno=216799), [포켓봉크 공략](https://megabonk.org/pokebonk/beginners-guide/), [YouTube 리뷰](https://www.youtube.com/watch?v=_1BszrXRYYo)
- 미궁 탐험대: [GitHub](https://github.com/pmd-fan-web/pmd-fan-web.github.io), [디시 포불던 갤](https://gall.dcinside.com/mgallery/board/view/?id=pmd&no=18254), [아카라이브](https://arca.live/b/pokemon/185369002)
- 포켓몬 FM: [게임플 팬게임 추천](https://www.gameple.co.kr/news/articleView.html?idxno=216690), [모던 포켓몬 매니저](https://modern-pokemon-manager.pages.dev/), [포켓 매니저](https://pokemanager.kr/), [아카라이브 제작기](https://arca.live/b/pokemon/186693436), [경향게임스](https://www.khgames.co.kr/news/articleView.html?idxno=309868)
- 타워 디펜스류: [PokéPath TD](https://pokepathtd.io/), [poketd.io](https://poketd.io/), [Chadacus TD devlog](https://chadacus.itch.io/pokemon-td-in-progress/devlog/1277036/pokemon-tower-defense-dev-log-1), [PTD](https://www.pokemontowerdefense.net/)
- 단속 사례: [Pokémon Uranium](https://en.wikipedia.org/wiki/Pok%C3%A9mon_Uranium), [Hackaday – Game Jolt 일괄 삭제](https://hackaday.com/2016/09/07/nintendo-wields-dmca-axe-on-fan-games/), [TechSpot – Essentials](https://www.techspot.com/news/76202-nintendo-slaps-fan-game-creation-tool-pokemon-essentials.html), [Nintendo Life – Relic Castle](https://www.nintendolife.com/news/2024/03/pokemon-fan-game-site-relic-castle-shut-down-following-dmca-takedown-notice), [GamesRadar](https://www.gamesradar.com/after-almost-10-years-unofficial-pokemon-website-known-for-sharing-fan-made-games-shuts-down-after-reportedly-receiving-a-dmca-takedown-notice/), [Dot Esports – PokeRogue](https://dotesports.com/pokemon/news/pokerogue-creator-walks-away-from-viral-pokemon-project-after-adding-an-ending), [Game Rant – PokeRogue](https://gamerant.com/pokerogue-lead-developer-quits-why/)
- 상업 침해 소송: [UBC Video Game Law – 중국 클론 합의](https://videogamelaw.allard.ubc.ca/2025/02/23/the-pokemon-companys-legal-battle-against-copycat-game-developers-ends-in-settlement/), [Hitmarker](https://hitmarker.net/news/the-pokemon-company-secures-emphatic-victory-in-copyright-infringement-case-against-chinese-clone-1275027)
- 팰월드: [PC Gamer](https://pcgamer.com/games/survival-crafting/nintendos-legal-battle-with-palworld-looks-shakier-than-ever-it-may-only-get-usd30-000-chump-change-if-it-wins-at-all/), [GamesRadar](https://www.gamesradar.com/games/survival/as-palworld-lawsuit-drags-on-nintendo-tries-and-fails-to-secure-another-patent-on-monster-capturing-mechanics/), [Nintendo Everything](https://nintendoeverything.com/nintendo-and-the-pokemon-company-update-palworld-lawsuit-limited-to-older-versions-only/)
- 국내: [인벤 – 포켓몬코리아 '상업적 사용만 제재'](https://www.inven.co.kr/webzine/news/?news=160810), [아시아타임즈 – 포켓몬컴퍼니 팰월드 입장](https://www.asiatime.co.kr/article/20240125500230), [1코노미뉴스 – 앱인토스 광고 수익](https://www.1conomynews.co.kr/news/articleView.html?idxno=49734)
- CoC 장르: [Wikipedia](https://en.wikipedia.org/wiki/Clash_of_Clans), [나무위키](https://namu.wiki/w/%ED%81%B4%EB%9E%98%EC%8B%9C%20%EC%98%A4%EB%B8%8C%20%ED%81%B4%EB%9E%9C), [Pocket Gamer – 기지 배치](https://www.pocketgamer.com/clash-of-clans/clash-of-clans-base-building-strategies-how-to-lay/)

> 이 문서는 법률 자문이 아니다. 공개 보도를 바탕으로 위험을 정리한 것이다.
