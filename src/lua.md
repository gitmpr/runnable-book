# Lua: everything is a table

Lua has one data structure. A table is an array, a dictionary, an object and a module,
depending on how you use it.

```lua,run
local colors = { "red", "green", "blue" }   -- array: starts at 1
local point = { x = 3, y = 4 }              -- record

print(colors[1], #colors)
print(point.x, point["y"])

point.label = "home"
for key, value in pairs(point) do
  print(key, value)
end
```

## Objects are tables with a fallback

When a key is missing, Lua looks in the table named by `__index` in the metatable. That
one rule is enough to build classes.

```lua,run
local Account = {}
Account.__index = Account

function Account.new(balance)
  return setmetatable({ balance = balance }, Account)
end

function Account:deposit(amount)   -- `:` adds a hidden `self`
  self.balance = self.balance + amount
end

local mine = Account.new(100)
mine:deposit(50)
print(mine.balance)
print(rawget(mine, "deposit"))   -- the method is not in the object itself
```

## Break it: a dot instead of a colon

```lua,run,fails
local Account = {}
Account.__index = Account

function Account:deposit(amount)
  self.balance = self.balance + amount
end

local mine = setmetatable({ balance = 100 }, Account)
mine.deposit(50)   -- 50 lands in `self`
```

Change the last line to `mine:deposit(50)`, or to `mine.deposit(mine, 50)`: they mean
the same.

## Coroutines take turns

```lua,run
local function countdown(from)
  return coroutine.wrap(function()
    for i = from, 1, -1 do coroutine.yield(i) end
    return "liftoff"
  end)
end

local tick = countdown(3)
print(tick(), tick(), tick(), tick())
```
