// data/*.json 불러오기. 한 번 받은 파일은 다시 받지 않는다.
// 첫 화면에는 kanji·rules만 기다리고, 나머지는 첫 화면을 그린 뒤 미리 받아 둔다(구현 계획 M1-3).

const cache = new Map();

export function loadData(name) {
  if (!cache.has(name)) {
    const p = fetch(`data/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`data/${name}.json ${r.status}`);
      return r.json();
    });
    p.catch(() => cache.delete(name)); // 실패하면 다음에 다시 받는다
    cache.set(name, p);
  }
  return cache.get(name);
}

/** 첫 화면에 필요한 데이터: { kanji, rules, version } */
export async function loadCore() {
  const [k, r] = await Promise.all([loadData('kanji'), loadData('rules')]);
  return { kanji: k.k, rules: r.r, version: k.v };
}

/** 학습 세션·탐색에 쓸 데이터를 미리 받아 둔다(예문은 커서 단어 예문을 처음 볼 때 받는다, F14) */
export function preloadRest() {
  for (const name of ['words', 'families', 'falsefriends']) loadData(name).catch(() => {});
}
