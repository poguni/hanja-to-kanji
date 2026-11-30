// 화면 상태(고른 한자, 탐색 경로, 퀴즈 진행 등). 테마를 바꿔도 이 상태는 그대로 둔다.

export function createStore(initial = {}) {
  let state = { ...initial };
  const subscribers = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      for (const fn of subscribers) fn(state);
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}
