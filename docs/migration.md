# 마이그레이션

기존 버전에 따라 아래의 이전 절차를 따른다.

## 2.x에서 3.x로 옮기기

3.0.0에서 `isValidIndexRange`를 제거했다. 인덱스 하나가 배열 안에 있는지 확인하려면 `isValidIndex`를 쓴다.

```ts
import { isValidIndex } from "@cp949/utilx";

const items = ["a", "b", "c"];
isValidIndex(items, 2); // true
isValidIndex(items, 3); // false
```

기존에 비어 있지 않은 반개구간 `[startIndex, endIndex)`를 확인했다면 아래 조건을 쓴다. `endIndex`는 배열 길이와 같을 수 있다. `null`과 `undefined`는 기존처럼 길이 0으로 계산한다.

```ts
import { lengthOf } from "@cp949/utilx";

function isValidRange(
  items: { readonly length: number } | null | undefined,
  startIndex: number,
  endIndex: number,
): boolean {
  return (
    Number.isInteger(startIndex) &&
    Number.isInteger(endIndex) &&
    startIndex >= 0 &&
    startIndex < endIndex &&
    endIndex <= lengthOf(items)
  );
}

isValidRange(["a", "b", "c"], 0, 3); // true
isValidRange(["a", "b", "c"], 2, 2); // false
```

## 1.x에서 옮기기

2.0.0은 서브패스 없이 `@cp949/utilx` 하나로 import한다.

| 1.x                                         | 2.0.0                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `genId`, `genUid`                           | 제거. `@cp949/random/id`의 `randomId`, `nanoid`를 쓴다                                     |
| `BoundedBuffer`                             | 유지. 빈 버퍼의 `shift`/`peek*`가 `null` 대신 `undefined`, 잘못된 `maxSize`가 `RangeError` |
| `URLCreateRegistry`                         | `ObjectUrlRegistry`로 이름 변경. 동작 동일                                                 |
| `DisposableScope`                           | 재설계. `use`/`defer`/`setTimeout`/`signal`/`dispose`. `adopt`, `delete`, `listen` 제거    |
| `DisposableAbortController`                 | 제거. `scope.signal`을 쓴다. 1.x는 scope에 넣어도 `dispose()` 때 abort되지 않았다          |
| `DisposableTimeout`, `setDisposableTimeout` | 제거. `scope.setTimeout`을 쓴다                                                            |
| `listen`                                    | `addEventListenerWithCleanup`으로 이름 변경. `scope.use(...)`로 등록한다                   |
| `delay(ms, signal, canceledAsError)`        | `sleep(ms, signal)`. abort되면 항상 `AbortError`로 거부한다                                |
| `CleanupFn`, `DisposableLike`               | 유지. `DisposableLike`는 함수이거나 `dispose()`를 가진 객체만 받는다                       |
| cleanup이 던진 예외                         | 1.x는 삼켰다. 2.0.0은 `DisposeError`로 던진다                                              |
