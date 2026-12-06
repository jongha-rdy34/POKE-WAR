# C1 출현표 매핑 보강 — 거점별 전후 (Phase 13)

- 근거: `spec/SPEC-delta-playtest7.md` C1. 빠진 원작 장소(PokeAPI location-area)를 가장 가까운 거점에 붙였다(`content/encounter-map.json`).
- 빌드: `npm run content:build -- --only encounters`(PokeAPI 미러). 장소마다 100으로 정규화한 뒤 거점 안에서 합치고 다시 100%로 맞춘다. 그래서 장소를 더하면 원래 종의 비율은 줄어든다.
- 최저 출현율 보장과 물·낚시 비중 상한은 적용하지 않았다(사용자 결정).

## 600족 (미뇽·애버라스·아공이·메탕)

| 종 | 전 | 후 |
| --- | --- | --- |
| 미뇽 | fuchsia-city 0.8% (Lv15–25) | fuchsia-city 1.3% (Lv15–25), blackthorn-city 1.3% (Lv5–40) |
| 아공이 | 없음 | rustboro-city 0.7% (Lv25–35) |
| 애버라스 | 없음 | new-bark-town 0.8% (Lv15–30) |
| 메탕 | 없음 | 없음 |

## 거점별 변경

| 지역 | 거점 | 더한 장소 | 종 수 전→후 | 새로 나오는 종(후 %) | 가장 흔한 종 전→후 |
| --- | --- | --- | --- | --- | --- |
| kanto | pallet-town | - | 14→14 | - | 잉어킹 18% → 잉어킹 18% |
| kanto | viridian-city | kanto-route-23-area, kanto-victory-road-2-1f, kanto-victory-road-2-2f, kanto-victory-road-2-3f | 16→29 | 롱스톤 10, 꼬마돌 7.5, 알통몬 7.5, 주뱃 3.8, 골뱃 1.9, 근육몬 1.9, 텅구리 1.9, 성원숭 1.4, 아보크 1, 고지 1, 깨비드릴조 0.6, 아보 0.3, 모래두지 0.3 | 잉어킹 13.5% → 롱스톤 10% |
| kanto | pewter-city | - | 10→10 | - | 주뱃 39.3% → 주뱃 39.3% |
| kanto | cerulean-city | kanto-route-9-area, kanto-route-10-area, rock-tunnel-1f, rock-tunnel-b1f, kanto-power-plant-area | 23→33 | 꼬마돌 11.1, 주뱃 5, 찌리리공 4.2, 코일 3.3, 피카츄 2.8, 알통몬 2.2, 레어코일 1.4, 롱스톤 1.1, 에레브 0.3, 데구리 0.3 | 잉어킹 25.5% → 잉어킹 14% |
| kanto | saffron-city | pokemon-tower-3f, pokemon-tower-4f, pokemon-tower-5f, pokemon-tower-6f, pokemon-tower-7f | 8→11 | 고오스 60.3, 탕구리 6.6, 고우스트 4.6 | 구구 35% → 고오스 60.3% |
| kanto | celadon-city | kanto-route-17-area | 15→16 | 깨비드릴조 1.3 | 잉어킹 24.9% → 잉어킹 18.7% |
| kanto | vermilion-city | kanto-route-12-area | 22→25 | 콘팡 1.2, 냄새꼬 0.1, 우츠동 0.1 | 디그다 23.8% → 잉어킹 20.4% |
| johto | new-bark-town | kanto-route-27-area, tohjo-falls-area, kanto-route-26-area, mt-silver-outside, mt-silver-1f, mt-silver-2f, mt-silver-3f, mt-silver-4f, mt-silver-mountainside, mt-silver-top, mt-silver-1f-top | 14→46 | 콘치 13, 왕콘치 8.7, 누오 5.8, 헤라크로스 3.6, 골덕 2.4, 에이팜 2.2, 무우마 2.1, 골뱃 1.9, 발챙이 1.8, 두두 1.7, 코리갑 1.5, 네이티 1.5, 레트라 1.5, 링곰 1.5, 갸라도스 1.2, 롱스톤 1.2, 슈륙챙이 1, 포푸니 1, 애버라스 0.8, 야돈 0.7, 포니타 0.6, 코코리 0.5, 깜지곰 0.5, 주뱃 0.5, 데구리 0.3, 강철톤 0.3, 덩쿠리 0.3, 아보크 0.2, 두트리오 0.2, 데기라스 0.2, 고지 0.2, 날쌩마 0.1 | 부우부 27% → 잉어킹 18.3% |
| johto | cherrygrove-city | - | 21→21 | - | 잉어킹 16.1% → 잉어킹 16.1% |
| johto | violet-city | dark-cave-violet-city-entrance | 28→31 | 콘치 4, 노고치 2.5, 왕콘치 0.3 | 발챙이 19% → 잉어킹 20.5% |
| johto | azalea-town | union-cave-b1f, union-cave-b2f, slowpoke-well-b1f | 30→39 | 크랩 2.7, 코산호 1.7, 왕눈해 1.3, 별가사리 0.9, 골뱃 0.6, 레트라 0.6, 킹크랩 0.2, 야도란 0.2, 독파리 0.2 | 깨비참 21.1% → 잉어킹 19.3% |
| johto | goldenrod-city | - | 29→29 | - | 부우부 20.3% → 부우부 20.3% |
| johto | ecruteak-city | burned-tower-b1f | 19→20 | 마그마 3.1 | 부우부 21% → 꼬렛 18.5% |
| johto | olivine-city | - | 21→21 | - | 부우부 17.9% → 부우부 17.9% |
| hoenn | littleroot-town | - | 9→9 | - | 개무소 22.5% → 개무소 22.5% |
| hoenn | petalburg-city | - | 18→18 | - | 잉어킹 29.6% → 잉어킹 29.6% |
| hoenn | rustboro-city | hoenn-route-115-area, meteor-falls-area, meteor-falls-back, meteor-falls-b1f, meteor-falls-backsmall-room | 7→23 | 잉어킹 18.6, 골뱃 12.9, 미꾸리 12, 콘치 5.7, 주뱃 4.9, 고래왕자 3.4, 왕눈해 3.1, 솔록 3, 메깅 1.7, 루나톤 1.5, 갈모매 1.3, 파비코 0.9, 아공이 0.7, 푸린 0.3, 스왈로 0.3, 패리퍼 0.1 | 소곤룡 63.3% → 잉어킹 18.6% |
| hoenn | mauville-city | - | 27→27 | - | 잉어킹 24.6% → 잉어킹 24.6% |
| hoenn | slateport-city | - | 12→12 | - | 잉어킹 30.3% → 잉어킹 30.3% |
| hoenn | fortree-city | - | 18→18 | - | 잉어킹 26% → 잉어킹 26% |
| hoenn | lilycove-city | mt-pyre-2f, mt-pyre-3f, mt-pyre-4f, mt-pyre-5f, mt-pyre-6f, mt-pyre-outside, mt-pyre-summit, hoenn-safari-zone-sw, hoenn-safari-zone-se, hoenn-safari-zone-nwmach-bike-area, hoenn-safari-zone-neacro-bike-area, hoenn-route-123-area | 16→35 | 콘치 3.7, 꼬마돌 3.1, 고라파덕 2.4, 키링키 1.5, 식스테일 1.5, 요가랑 1.2, 네이티 1.2, 두두 0.9, 코코리 0.9, 마자용 0.7, 왕콘치 0.5, 피카츄 0.4, 뿔카노 0.4, 헤라크로스 0.2, 네이티오 0.2, 치렁 0.1, 두트리오 0.1, 골덕 0.1, 쁘사이저 0.1 | 잉어킹 22.8% → 어둠대신 30.8% |
| kanto | fuchsia-city | kanto-route-13-area, kanto-route-14-area, kanto-safari-zone-area-1-east, kanto-safari-zone-area-2-north, kanto-safari-zone-area-3-west | 32→39 | 왕눈해 2.2, 쏘드라 1.8, 크랩 1.8, 파라스 0.7, 도나리 0.2, 캥카 0.1, 켄타로스 0.1 | 잉어킹 13.5% → 잉어킹 16.7% |
| kanto | cinnabar-island | seafoam-islands-b1f, seafoam-islands-b2f, seafoam-islands-b3f, seafoam-islands-b4f | 22→25 | 쥬쥬 9, 골덕 1.3, 쥬레곤 0.6 | 잉어킹 15% → 잉어킹 13.5% |
| johto | mahogany-town | mt-mortar-1f, mt-mortar-lower-cave, mt-mortar-upper-cave, mt-mortar-b1f | 19→27 | 꼬마돌 8, 알통몬 6, 꼬렛 2.4, 데구리 0.9, 근육몬 0.9, 레트라 0.4, 골뱃 0.1, 마릴 0.1 | 잉어킹 36.2% → 잉어킹 27.9% |
| johto | blackthorn-city | dragons-den-area, ice-path-b1f, ice-path-b2f, ice-path-b3f, dark-cave-blackthorn-city-entrance | 23→28 | 콘치 2.9, 미뇽 1.3, 마자용 0.3, 신뇽 0.2, 왕콘치 0.2 | 잉어킹 23.4% → 잉어킹 25.1% |
| johto | cianwood-city | - | 17→17 | - | 잉어킹 26% → 잉어킹 26% |
| hoenn | dewford-town | granite-cave-b1f, granite-cave-b2f, granite-cave-1fsmall-room | 9→13 | 가보리 10, 코코파스 2.1, 깜까미 1.9, 입치트 1 | 잉어킹 24.4% → 마크탕 15.7% |
| hoenn | lavaridge-town | hoenn-route-113-area, hoenn-route-114-area | 8→23 | 얼루기 14, 잉어킹 4.3, 미꾸리 4, 꼬마돌 3.3, 모래두지 3.3, 콘치 1.7, 파비코 1.3, 무장조 1, 연꽃몬 0.7, 로토스 0.3, 도토링 0.3, 세비퍼 0.3, 쟝고 0.2, 잎새코 0.1, 비구술 0.1 | 둔타 53.3% → 둔타 32% |
| hoenn | mossdeep-city | shoal-cave-high-tide, shoal-cave-b1f, shoal-cave-b2f, shoal-cave-b3f | 9→10 | 눈꼬마 1.3 | 잉어킹 24.4% → 대굴레오 25.9% |
| hoenn | sootopolis-city | hoenn-victory-road-1f, hoenn-victory-road-b1f, hoenn-victory-road-b2f, seafloor-cavern-area | 9→24 | 하리뭉 5.3, 데구리 4.4, 갱도라 2.9, 미꾸리 2.5, 꼬마돌 1.9, 콘치 1.3, 노공룡 1.3, 마크탕 1.3, 요가램 0.7, 가보리 0.6, 깜까미 0.6, 소곤룡 0.6, 메깅 0.5, 입치트 0.4, 요가랑 0.2 | 잉어킹 38.8% → 잉어킹 25.9% |

## 야생 출현이 없는 종 (관동~호연 도감 1–386, 진화 전 기본형, 전설·환상 제외)

진화형은 진화로 얻을 수 있어 뺐다. 처리(선물·이벤트 등)는 사용자가 정한다.

이상해씨(1), 파이리(4), 꼬부기(7), 라프라스(131), 이브이(133), 폴리곤(137), 암나이트(138), 투구(140), 프테라(142), 치코리타(152), 브케인(155), 리아코(158), 피츄(172), 삐(173), 푸푸린(174), 토게피(175), 니로우(198), 안농(201), 델빌(228), 배루키(236), 뽀뽀라(238), 에레키드(239), 마그비(240), 나무지기(252), 아차모(255), 물짱이(258), 루리리(298), 릴링(345), 아노딥스(347), 빈티나(349), 캐스퐁(351), 마자(360), 진주몽(366), 시라칸(369), 사랑동이(370), 메탕(374)

## C1 추가 결정 반영 (2026-12-06)

### 빈티나·니로우·델빌 — 빠진 원인과 처리
- 빈티나: 원작 출현 방법이 `feebas-tile-fishing`(119번 도로 특정 칸 낚시)이라 출현 방법 필터에서 빠졌다 → 허용 방법에 추가.
- 니로우·델빌: 원작 야생은 HGSS의 관동 7·16·18번 도로(밤)뿐인데, 관동 거점은 FRLG 버전만 읽는다 → 무지개시티(7·16번 도로가 붙은 거점)에 수동 항목으로 추가(`encounter-map.json`의 `manual`).

| 종 | 거점 | 확률 | 레벨 |
| --- | --- | --- | --- |
| 빈티나 | 검방울시티 (fortree-city) | 4.5% | Lv20–25 |
| 니로우 | 무지개시티 (celadon-city) | 1.2% | Lv28–29 |
| 델빌 | 무지개시티 (celadon-city) | 1.2% | Lv15–18 |

### 선물·화석 포켓몬 — 받는 장소의 대표 거점
- 데이터: `content/gift-encounters.json`(거점, 종, 원작 레벨, 출처). 콘텐츠를 불러올 때 거점 표에 더하며, 하나가 그 거점 표의 `balance.capture.giftEncounterPercent`(기본 1)%를 차지한다. 원티드로 지정할 수 있다(테스트 포함).

| 거점 | 종 | 확률 | 레벨 | 원작 |
| --- | --- | --- | --- | --- |
| 노랑시티 (saffron-city) | 라프라스 | 1.0% | Lv25 | FRLG 실프주식회사 7층 선물 |
| 무지개시티 (celadon-city) | 이브이 | 1.0% | Lv25 | FRLG 무지개맨션 선물 |
| 무지개시티 (celadon-city) | 폴리곤 | 1.0% | Lv26 | FRLG 게임코너 경품 |
| 금빛시티 (goldenrod-city) | 이브이 | 1.0% | Lv20 | HGSS 금빛시티 이수재 선물 |
| 홍련섬 (cinnabar-island) | 암나이트 | 1.0% | Lv5 | FRLG 연구소 화석 복원 |
| 홍련섬 (cinnabar-island) | 투구 | 1.0% | Lv5 | FRLG 연구소 화석 복원 |
| 홍련섬 (cinnabar-island) | 프테라 | 1.0% | Lv5 | FRLG 연구소 화석 복원 |
| 이끼시티 (mossdeep-city) | 메탕 | 1.0% | Lv5 | RSE 성호 집 선물 |
| 이끼시티 (mossdeep-city) | 진주몽 | 1.0% | Lv20–35 | RSE 124번 수로 해저 |
| 금탄도시 (rustboro-city) | 릴링 | 1.0% | Lv20 | RSE 데봉 화석 복원 |
| 금탄도시 (rustboro-city) | 아노딥스 | 1.0% | Lv20 | RSE 데봉 화석 복원 |
| 루네시티 (sootopolis-city) | 시라칸 | 1.0% | Lv30–35 | RSE 126번 수로 해저 |
| 루네시티 (sootopolis-city) | 사랑동이 | 1.0% | Lv20–30 | RSE 128번 수로 낚시 |
| 검방울시티 (fortree-city) | 캐스퐁 | 1.0% | Lv25 | RSE 기상연구소 선물 |
| 용암마을 (lavaridge-town) | 마자 | 1.0% | Lv5 | RSE 용암마을 할머니의 알 |
| 보라시티 (mauville-city) | 루리리 | 1.0% | Lv5 | RSE 키우미집 알 |
| 황토마을 (mahogany-town) | 배루키 | 1.0% | Lv10 | HGSS 엄동산 가라테왕 선물 |
| 도라지시티 (violet-city) | 안농 | 1.0% | Lv5 | HGSS 알프의 유적 |

### 남은 "야생 출현 없음" (결정대로 그대로 둠)
스타팅 9종(이상해씨·파이리·꼬부기·치코리타·브케인·리아코·나무지기·아차모·물짱이), 아기 7종(피츄·삐·푸푸린·토게피·뽀뽀라·에레키드·마그비). 파트너 피카츄는 자체 종이라 대상 아님.
