// 음부(성부) 가족 (PRD F5): 가족 카드와 "아는 한자 工(こう)와 같은 소리 가족" 힌트. DOM 없음.

/** 그 한자의 가족 { key, members, rep(가족 대표 음독), match(같은 음독 비율) } | null */
export function familyOf(char, { kanji, families }) {
  const key = kanji[char]?.fam;
  const f = key ? families[key] : null;
  return f ? { key, ...f } : null;
}

/**
 * 같은 가족 중 이미 아는 한자(카드가 있는 한자) 하나. 그 한자와 음독이 같은 것 → 자주 쓰는 것 순.
 * 없으면 null.
 */
export function knownSibling(char, { kanji, families, known }) {
  const f = familyOf(char, { kanji, families });
  if (!f) return null;
  const rep = kanji[char].rep;
  const pick = f.members
    .filter((c) => c !== char && known.has(c) && kanji[c]?.rep)
    .sort((a, b) => (kanji[b].rep === rep) - (kanji[a].rep === rep) || (kanji[a].freq ?? Infinity) - (kanji[b].freq ?? Infinity));
  return pick[0] ?? null;
}
