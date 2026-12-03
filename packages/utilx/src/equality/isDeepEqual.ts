import { isPlainObject } from "../type/isPlainObject.js";
import { hasOwn } from "./hasOwn.internal.js";

const tagOf = (value: object): string => Object.prototype.toString.call(value);

// 왼쪽 객체마다 비교한 오른쪽 객체를 모두 기록한다.
// 대부분은 상대가 하나이므로 첫 상대는 first에 두고, 둘째 상대부터 rest의 Set을 만든다.
// 객체마다 Set을 만들면 순환이 없는 큰 구조의 비교가 1.5배가량 느려진다.
interface ComparedPairs {
  first: Map<object, object>;
  rest: Map<object, Set<object>>;
}

// 이미 기록한 쌍이면 true를 반환하고, 처음 만난 쌍이면 기록한 뒤 false를 반환한다.
function recordPair(pairs: ComparedPairs, a: object, b: object): boolean {
  const first = pairs.first.get(a);
  if (first === undefined) {
    pairs.first.set(a, b);
    return false;
  }
  if (first === b) return true;
  let rest = pairs.rest.get(a);
  if (rest === undefined) {
    rest = new Set();
    pairs.rest.set(a, rest);
  } else if (rest.has(b)) {
    return true;
  }
  rest.add(b);
  return false;
}

type ComparisonFrame = Generator<ComparisonFrame, boolean, void>;

function comparePair(
  a: unknown,
  b: unknown,
  comparing: ComparedPairs,
): boolean | ComparisonFrame {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== "object" ||
    typeof b !== "object" ||
    a === null ||
    b === null
  ) {
    return false;
  }

  // 순환 참조: 이미 만난 쌍을 다시 만나면 지금까지 다르지 않았으므로 같다고 본다.
  // 왼쪽 객체마다 여러 상대를 기록해야 한다. 하나만 기록하면 길이가 다른 순환에서 덮어써져 끝나지 않는다.
  // 쌍은 비교가 끝날 때까지 지우지 않는다. 첫 불일치에서 비교를 중단하므로 결과가 틀어지지 않는다.
  // 주의: false를 받고도 다른 후보로 비교를 이어 가는 분기(예: Set 요소의 깊은 비교)를 추가하면
  // 실패한 쌍이 같다고 남으므로 이 기록 방식을 그대로 쓸 수 없다.
  if (recordPair(comparing, a, b)) return true;

  // 생성기 실행은 순회 루프가 맡는다. 여기서는 다음 비교에 필요한 프레임만 만든다.
  return compareObjects(a, b, comparing);
}

function* compareObjects(
  a: object,
  b: object,
  comparing: ComparedPairs,
): ComparisonFrame {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let index = 0; index < a.length; index += 1) {
      const child = comparePair(a[index], b[index], comparing);
      if (child === false) return false;
      if (child !== true) yield child;
    }
    return true;
  }

  const tag = tagOf(a);
  if (tag !== tagOf(b)) return false;

  if (tag === "[object Date]") {
    return Object.is((a as Date).getTime(), (b as Date).getTime());
  }
  if (tag === "[object RegExp]") {
    const regexA = a as RegExp;
    const regexB = b as RegExp;
    return regexA.source === regexB.source && regexA.flags === regexB.flags;
  }
  if (tag === "[object Map]") {
    const mapA = a as Map<unknown, unknown>;
    const mapB = b as Map<unknown, unknown>;
    if (mapA.size !== mapB.size) return false;
    for (const [key, value] of mapA) {
      if (!mapB.has(key)) return false;
      const child = comparePair(value, mapB.get(key), comparing);
      if (child === false) return false;
      if (child !== true) yield child;
    }
    return true;
  }
  if (tag === "[object Set]") {
    // 요소는 SameValueZero로 비교한다(요소가 객체이면 같은 참조여야 한다).
    const setA = a as Set<unknown>;
    const setB = b as Set<unknown>;
    if (setA.size !== setB.size) return false;
    for (const value of setA) {
      if (!setB.has(value)) return false;
    }
    return true;
  }

  if (!isPlainObject(a) || !isPlainObject(b)) return false;

  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (!hasOwn(b, key)) return false;
    const child = comparePair(a[key], b[key], comparing);
    if (child === false) return false;
    if (child !== true) yield child;
  }
  return true;
}

/**
 * 중첩된 배열, 평범한 객체, `Date`, `RegExp`, `Map`을 깊게 비교한다.
 * `Map`의 키는 `SameValueZero`로 찾으므로 객체 키는 같은 참조여야 하고, 값은 깊게 비교한다.
 * 순환 참조도 처리한다. 순환 길이가 달라도 펼친 값이 같으면 같다고 본다. `Set`의 요소는 깊게 비교하지 않고 `SameValueZero`로 비교한다.
 *
 * @example
 * isDeepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }); // true
 * isDeepEqual(new Date(1), new Date(2)); // false
 * isDeepEqual(new Map([['k', { v: 1 }]]), new Map([['k', { v: 1 }]])); // true
 */
export function isDeepEqual(a: unknown, b: unknown): boolean {
  const comparing: ComparedPairs = { first: new Map(), rest: new Map() };
  let comparison = comparePair(a, b, comparing);
  const pending: ComparisonFrame[] = [];
  let failure: { error: unknown } | undefined;

  try {
    while (comparison !== false) {
      if (comparison !== true) pending.push(comparison);
      const current = pending[pending.length - 1];
      if (current === undefined) return true;

      // 자식 쌍을 끝까지 비교한 뒤에만 현재 객체의 다음 자식을 읽는다.
      comparison = current.next().value;
      if (comparison === true) pending.pop();
    }
  } catch (error) {
    failure = { error };
  }

  // 중단된 Map 반복자를 안쪽부터 닫는다. 닫는 중 예외가 나도 먼저 발생한 예외를 유지한다.
  for (const current of pending.reverse()) {
    try {
      current.return(false);
    } catch (error) {
      failure ??= { error };
    }
  }
  if (failure !== undefined) throw failure.error;
  return false;
}
