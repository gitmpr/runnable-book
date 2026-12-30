# Zig: errors, memory, comptime

Zig has no hidden control flow and no hidden memory allocation: if something can fail or
allocate, you see it in the code. The first Zig run takes a bit longer, because the
compiler also has to compile the parts of the standard library that you use.

## Errors are values

A return type of `!u8` means "an error or a `u8`". You cannot use the number before you
deal with the error. `try` passes it on, and `catch` handles it on the spot.

```zig,run
const std = @import("std");

fn parseAge(text: []const u8) !u8 {
    const age = try std.fmt.parseInt(u8, text, 10);
    if (age > 130) return error.TooOld;
    return age;
}

pub fn main() void {
    for ([_][]const u8{ "42", "200", "300", "old" }) |text| {
        if (parseAge(text)) |age| {
            std.debug.print("{s}: {d}\n", .{ text, age });
        } else |err| {
            std.debug.print("{s}: {s}\n", .{ text, @errorName(err) });
        }
    }
}
```

`300` fails earlier than `200`: it does not fit in a `u8` at all.

## You bring the memory

A function that needs memory asks for an allocator. Here that is a fixed 64-byte buffer,
so the program can handle running out.

```zig,run
const std = @import("std");

pub fn main() !void {
    var buffer: [64]u8 = undefined;
    var fixed = std.heap.FixedBufferAllocator.init(&buffer);
    const allocator = fixed.allocator();

    const small = try allocator.alloc(u8, 40);
    std.debug.print("got {d} bytes\n", .{small.len});

    const more = allocator.alloc(u8, 40) catch |err| {
        std.debug.print("no room for 40 more: {s}\n", .{@errorName(err)});
        return;
    };
    std.debug.print("got {d} bytes\n", .{more.len});
}
```

## Work done by the compiler

With `comptime`, ordinary Zig code runs while the program is being compiled. Generic types
need no extra syntax either: a type is just a comptime value.

```zig,run
const std = @import("std");

fn squares(comptime n: usize) [n]u32 {
    var table: [n]u32 = undefined;
    for (&table, 0..) |*slot, i| slot.* = @intCast(i * i);
    return table;
}

fn Pair(comptime T: type) type {
    return struct { first: T, second: T };
}

pub fn main() void {
    const table = comptime squares(6); // ready before the program starts
    std.debug.print("{any}\n", .{table});

    const pair = Pair(f32){ .first = 1.5, .second = 2.5 };
    std.debug.print("{d}\n", .{pair.first + pair.second});
}
```

## Break it: one past the end

```zig,run,fails
const std = @import("std");

pub fn main() void {
    const numbers = [_]u8{ 1, 2, 3 };
    var i: usize = 0;
    while (i <= numbers.len) : (i += 1) {
        std.debug.print("{d}\n", .{numbers[i]});
    }
}
```

A debug build checks every index and stops with a panic. The `ReleaseFast` mode leaves
these checks out, and then this is undefined behavior, as in C.

## Break it: ignore an error

```zig,run,fails
fn save() !void {
    return error.DiskFull;
}

pub fn main() void {
    save();
}
```

Zig does not compile this. Write `try save();` and change `main` to return `!void`, or
decide what to do with `save() catch ...`.

> This chapter uses Zig 0.15.2, and newer versions exist. Zig has not reached version 1.0,
> so its standard library still changes between releases, input and output most of all.
