/**
 * `array` 안에서 바이트열 `search`가 처음 나오는 위치를 돌려준다. 없으면 `-1`이다.
 * 빈 `search`는 `String.prototype.indexOf`처럼 `0`이다.
 *
 * @example
 * indexOfUint8Array(new Uint8Array([1, 2, 3, 2, 3]), new Uint8Array([2, 3])); // 1
 */
export function indexOfUint8Array(
  array: Uint8Array,
  search: Uint8Array,
): number {
  const length = search.length;
  if (length === 0) return 0;

  const lastStart = array.length - length;
  if (lastStart < 0) return -1;

  const first = search[0];
  // 긴 검색 대상에서 이미 맞았던 바이트를 다시 비교하는 비용이 누적되면 KMP로 전환한다.
  let repeatBudget = length >= 16 ? length : Infinity;
  for (let start = 0; start <= lastStart; start += 1) {
    if (array[start] !== first) continue;
    let offset = 1;
    while (offset < length && array[start + offset] === search[offset]) {
      offset += 1;
    }
    if (offset === length) return start;
    repeatBudget -= offset;
    if (repeatBudget <= 0 && start < lastStart) {
      const match = indexOfWithPrefixTable(array, search, start + 1);
      if (match !== undefined) return match;
      repeatBudget = Infinity;
    }
  }
  return -1;
}

function indexOfWithPrefixTable(
  array: Uint8Array,
  search: Uint8Array,
  start: number,
): number | undefined {
  const length = search.length;
  const PrefixTable = length > 0x1_0000_0000 ? Float64Array : Uint32Array;
  let prefix: Uint32Array | Float64Array;
  try {
    prefix = new PrefixTable(length);
  } catch (error) {
    // 테이블을 할당할 수 없으면 호출부에서 남은 후보를 직접 비교한다.
    if (error instanceof RangeError) return undefined;
    throw error;
  }

  // 각 위치에서 접미사와 일치하는 가장 긴 접두사의 길이를 저장한다. 구간 전체는 제외한다.
  for (let index = 1, matched = 0; index < length; index += 1) {
    const byte = search[index];
    while (matched > 0 && byte !== search[matched]) {
      matched = prefix[matched - 1] as number;
    }
    if (byte === search[matched]) matched += 1;
    prefix[index] = matched;
  }

  const end = array.length;
  for (let index = start, matched = 0; index < end; index += 1) {
    const byte = array[index];
    while (matched > 0 && byte !== search[matched]) {
      matched = prefix[matched - 1] as number;
    }
    if (byte === search[matched]) matched += 1;
    if (matched === length) return index - length + 1;
  }
  return -1;
}
