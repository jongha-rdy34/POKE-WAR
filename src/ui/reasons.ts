/**
 * Korean text for command rejection reasons (systems speak English; review I6).
 * Order matters: the first matching pattern wins. Unknown reasons fall back to a
 * generic Korean sentence so English never reaches the screen.
 */
const REASONS: [RegExp, string | ((m: RegExpMatchArray) => string)][] = [
  [/game has ended/, '게임이 끝났습니다'],
  [/gym opens after (\d+) badges/, m => `배지 ${m[1]}개 이후 열림`],
  [/needs (\d+) badge\(s\)/, m => `배지 ${m[1]}개 필요`],
  [/needs all 8 badges/, '배지 8개 필요'],
  [/already at max level/, '최대 레벨'],
  [/home node is not controlled/, '본거지를 잃음'],
  [/not enough pokeballs/, '몬스터볼 부족'],
  [/not enough pokedollars/, '포켓달러 부족'],
  [/not enough resources/, '자원 부족'],
  [/needs an evolution stone/, '진화의 돌 또는 포켓달러 부족'],
  [/trade evolution needs the exchange/, '교환소 건물 필요'],
  [/only female/, '암컷만 진화 가능'],
  [/only male/, '수컷만 진화 가능'],
  [/evolves by level/, '레벨업으로 진화'],
  [/appears when it evolves by level/, '레벨 진화 때 함께 나타남(빈자리·몬스터볼 필요)'],
  [/special evolution condition/, '특수 조건 진화(아직 미지원)'],
  [/no rare candy/, '이상한사탕 없음'],
  [/roster full/, '보유 상한 도달'],
  [/the node is closed/, '닫힌 거점(이번 달에 잃었거나 막힘)'],
  [/wanted species per node/, '거점당 원티드는 3종까지'],
  [/needs a training ground/, '훈련장이 필요함'],
  [/pokemon in training$/, '훈련 슬롯이 부족함'],
  [/is in training/, '훈련 중인 포켓몬'],
  [/fought this month/, '이번 달 전투한 포켓몬'],
  [/does not appear at this node/, '이 거점에 나오지 않는 포켓몬'],
  [/a wanted species is listed twice/, '같은 포켓몬을 두 번 고름'],
  [/node is not yours/, '내 거점이 아님'],
  [/only move inside own territory/, '내 영토 안에서만 이동 가능'],
  [/not in your territory/, '영토 밖'],
  [/a squad must stand on that node/, '부대가 그 거점에 있어야 함'],
  [/the squad already challenged this month/, '이 부대는 이번 달 이미 도전함'],
  [/already challenged there this month/, '이번 달 이미 도전한 곳'],
  [/beat all four elite four members first/, '사천왕 4명을 모두 이겨야 챔피언에 도전'],
  [/elite four member already beaten/, '이미 이긴 사천왕'],
  [/gym already beaten/, '클리어함'],
  [/already challenged this month/, '이번 달 이미 도전함'],
  [/already champion/, '이미 챔피언'],
  [/no league/, '리그 없음'],
  [/choose at least one/, '출전할 포켓몬을 1마리 이상 고르세요'],
  [/at most (\d+) pokemon/, m => `최대 ${m[1]}마리까지 출전`],
  [/cannot battle/, '기절해 이번 달 출전 불가'],
  [/chosen twice/, '같은 포켓몬을 두 번 배치함'],
  [/two pokemon on the same cell/, '한 칸에 두 마리'],
  [/outside the deploy zone/, '배치 구역 밖'],
  [/no open encounter/, '이미 끝난 조우'],
  [/squad limit (\d+)/, m => `부대 상한 ${m[1]}개`],
  [/is in another squad/, '다른 부대에 있는 포켓몬'],
  [/is not in the squad/, '이 부대의 포켓몬이 아님'],
  [/at sea/, '항해 중'],
  [/already acted this month/, '이번 달 이미 행동함'],
  [/is not adjacent to the squad/, '부대와 인접하지 않음'],
  [/squads move only inside own territory/, '내 영토 안에서만 이동(적 거점은 침공)'],
  [/invading another region needs the elite four/, '다른 지역 침공은 사천왕 통과 후'],
  [/already ours/, '이미 내 거점'],
  [/no territory to muster/, '부대를 편성할 거점이 없음'],
  [/faction is defeated/, '패배한 진영'],
  [/truce during an uprising/, '봉기 중 휴전'],
  [/occupied by enemies/, '적이 점거한 거점(침공 필요)'],
  [/boss .* is not available/, '지금은 도전할 수 없는 특수 보스'],
  [/army must be at the boss node/, '본대가 멀리 있음'],
  [/already at max/, '최대치'],
]

export function reasonKo(reason: string): string {
  for (const [re, ko] of REASONS) {
    const m = reason.match(re)
    if (m) return typeof ko === 'string' ? ko : ko(m)
  }
  return '지금은 할 수 없습니다'
}
