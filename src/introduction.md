# The Runnable Book

One small program, in seven languages. Each block below is a real editor with its own
**Run** button. Change the numbers and run it again.

A language is downloaded the first time you run it, and not before. The size is next to
each button.

**[Python](python.md)**

```python,run
numbers = [1, 2, 3]
print("Python says", sum(n * n for n in numbers))
```

**[Bash](bash.md)**

```bash,run
sum=0
for n in 1 2 3; do sum=$((sum + n * n)); done
echo "Bash says $sum"
```

**[SQL](sql.md)**

```sql,run
WITH numbers(n) AS (VALUES (1), (2), (3))
SELECT 'SQL says ' || sum(n * n) AS answer FROM numbers;
```

**[Lua](lua.md)**

```lua,run
local sum = 0
for _, n in ipairs({ 1, 2, 3 }) do sum = sum + n * n end
print("Lua says " .. sum)
```

**[Go](go.md)**

```go,run
package main

import "fmt"

func main() {
	sum := 0
	for _, n := range []int{1, 2, 3} {
		sum += n * n
	}
	fmt.Println("Go says", sum)
}
```

**[Zig](zig.md)**

```zig,run
const std = @import("std");

pub fn main() void {
    var sum: u32 = 0;
    for ([_]u32{ 1, 2, 3 }) |n| sum += n * n;
    std.debug.print("Zig says {d}\n", .{sum});
}
```

**[Rust](rust.md)**

```rust,run
fn main() {
    let sum: i32 = [1, 2, 3].iter().map(|n| n * n).sum();
    println!("Rust says {sum}");
}
```

## What is in the chapters

Each chapter takes something that surprises people in that language. It starts with code
that works, and most have "Break it" blocks that go wrong in an instructive way.

**Stop** ends a program that never finishes. **Reset** appears once you change something,
and puts the original back. `Ctrl+Enter` runs the block you are typing in.
