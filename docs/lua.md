# Lua in 2D Engine Studio

Flip the language dropdown at the top of any script tab from `JavaScript` to
`Lua`. The engine compiles your Lua to JavaScript when you press Play
(`js/runtime/luac.js`, under 200 readable lines you can edit yourself), and the
compiler ships inside every exported game — so Lua games work offline, in a
single `.html`, with no extra download.

**Contents:** [Why a compiler](#why-a-compiler-not-a-lua-vm) ·
[Language](#the-language) · [Engine API](#the-engine-api-works-unchanged) ·
[Quick reference](#quick-reference) · [Differences](#differences-from-real-lua) ·
[Dot vs colon](#dot-vs-colon) · [wait()](#wait-is-async-not-blocking) ·
[Limits](#honest-limits)

## Why a compiler, not a Lua VM?

Browsers only run JavaScript. A real Lua interpreter is a ~600 KB dependency
inside the engine, and this project has **zero dependencies** on purpose. A
compiler for a practical Lua subset is tiny, fast and debuggable — and it means
Lua scripts get exactly the same API, the same speed and the same export path as
JavaScript ones.

## The language

```lua
-- comments start with two dashes. --[[ block ]] comments also work.

local coins = 0            -- variables (local) — or none, for globals
local power = 2            -- numbers
local name = "miner"       -- strings, 'single' or "double" quotes
local alive = true         -- booleans (nil = nothing/null)

local names = {"a", "b", "c"}                 -- array table → JS array
local data  = { hp = 10, ["max hp"] = 99 }    -- hash table → JS object

-- operators: + - * / == ~= < <= > >= and or not .. (concat) # (length)
log(coins .. " coins, " .. #names .. " names")

-- conditions
if coins == 0 then
  log("start")
elseif coins < 10 then
  log("early")
else
  log("late")
end

-- loops
for i = 1, 10 do log(i) end
for i = 10, 1, -2 do log(i) end
for v in ipairs(names) do log(v) end
for k, v in pairs(data) do log(k, v) end
local n = 0
repeat n = n + 1 until n >= 3
while n < 6 do n = n + 1 end

-- named and anonymous functions
function earn(times)
  local total = 0
  for i = 1, times do total = total + power end
  return total
end
coins = coins + earn(3)

local double = function(x) return x * 2 end   -- supported since v2.9

-- math + table libraries (subset)
local c = math.ceil(coins * 1.5)
table.insert(names, "d")

-- error handling
local result = pcall(function() error("boom") end)
if not result[0] then warn("caught: " .. result[1]) end
```

## The engine API works unchanged

Every function in [scripting-api.md](scripting-api.md) is available with the same
name and arguments — `get set add subtract multiply increase decrease toggleVar
obj tagged objects hide show toggleVisible setText moveTo moveBy setSize
setProperty setColor setTextColor setOpacity setVideo bring spawn destroy clone
timerStart timerStop timerSet timerReset timerChange beep play wait vars rand
randInt chance pick clamp key pressed changed touching hitbox pointIn setHitbox gotoScene currentScene
nextScene previousScene restart save load hasSave clearSave emit view log warn
error pcall len cancel` and the values `self other dt time mouse cam`.

```lua
-- On click on "Mine"
add("Coins", get("Per click"))
if chance(0.1) then
    add("Coins", 20)
    setText("Status", "BONUS +20!")
    beep(880, 120)
end

-- Every frame on "Ship"
if key("arrowleft") then self.x = self.x - 300 * dt end
if pressed("space") then add("Jumps", 1) end

-- wait pauses only this script; the game keeps running
wait(1)
moveTo("Ball", randInt(40, 900), randInt(40, 520))

-- string concat uses .. (not +)
setText("Label", "Score: " .. get("Score"))
```

## Quick reference

| Lua | JavaScript it becomes |
|---|---|
| `local x = 5` | `let x = 5` |
| `x == 1 and y > 2` | `x === 1 && y > 2` |
| `if a then … elseif b then … else … end` | `if (a) { … } else if (b) { … } else { … }` |
| `for i = 1, 10 do … end` | `for (let i = 1; i <= 10; i++) { … }` |
| `for v in ipairs(t) do … end` | `for (const v of t) { … }` |
| `{"a", "b"}` | `["a", "b"]` |
| `{ hp = 10 }` | `{ hp: 10 }` |
| `#t` | `t.length` |
| `a .. b` | `a + b` |
| `print(x)` | `log(x)` |
| `nil` | `null` |
| `wait(1)` | `await wait(1)` |

## Differences from real Lua

| Not supported | Use instead |
|---|---|
| `math.random(a, b)` — different semantics | `rand(a, b)` / `randInt(a, b)` (the compiler maps `math.random` to `randInt`) |
| `goto`, labels, coroutines, metatables, `setmetatable` | plain code; engine objects already behave like tables |
| `obj:method()` colon calls | `obj.method(...)` — see below |
| multi-return `a, b = f()` | return a table `{a, b}` |
| varargs `...` | pass an array |
| **1-based table indexing** | lists become plain JS arrays: **`t[0]` is the first item**. `t[1]` is the second. Iterate with `ipairs`, or count from 0. |
| Lua truthiness (`0` and `""` are truthy in Lua) | `and`/`or` follow JS: `0`, `""`, `null` are falsy |
| `string.format`, `gsub`, `gmatch`, `sub`, `tonumber`, `tostring`, `os.*`, `require` | string concatenation `..`, `len()`, and plain arithmetic |
| mixed tables (list + hash in one `{}`) | use two tables |
| one-line `if x then y end` | put the body on its own line |
| `a .. b` where both sides are numbers | `1 .. 2` gives `3` — at least one side must be a string, or the result is arithmetic |
| `#t` on a hash table | count the keys yourself |

## Dot vs colon

Engine objects are **JavaScript objects under the hood**, so properties and
methods use plain dots in Lua too:

```lua
self.x = 100
obj("Ball").visible = false
brain.setup()            -- not brain:setup()
```

Colon syntax is not translated. Dots give exact parity with the JavaScript API,
which is what the docs, the Blocks code preview and the Console all show.

## wait() is async, not blocking

`wait(1)` compiles to `await wait(1)`. It pauses **only that script**; the game
loop keeps running at 60 fps and every other script, timer and physics body is
unaffected.

## pcall debugging

```lua
local result = pcall(function() error("boom") end)
if not result[0] then log("Script Error: " .. result[1]) end
```

`pcall` returns a two-item array: index `0` is the success flag, index `1` holds
either the return value or the error.

## Honest limits

**Speed:** zero runtime cost. Lua is compiled once per edit and cached; after
that it runs as native JavaScript at the same speed as a JS script (measured
0.03 ms compile, 0.006 ms/frame run).

**Fixed bugs worth knowing about:**

- `math.random(1, 10)` used to compile to `Math.random` (0–1!) — now `randInt(1, 10)`
- `table.insert(t, 3, v)` and `table.remove(t, i)` produced broken JS — now positional, 1-based
- v2.9 (2026-12): **anonymous functions** (`local f = function(x) … end`) and
  **nested tables** (`{ {1,2}, {3,4} }`) compile correctly

**Compiler errors are visible:** a script that fails to compile logs
`Lua compile error: …` in the Console and is skipped — every other script keeps
running, and the game does not die.

**Still unsupported** (the compiler will emit broken code — avoid): metatables,
coroutines, multi-return, varargs, `goto`, `string.*` helpers, `require`,
mixed tables, and the 1-based indexing assumption described above.

## Learning by building

Make a clicker in Lua: a Button with `add("Coins", 1)` in **On click**, a Counter
bound to `Coins`, and an upgrade button with a cost check. Every command in this
guide works from a Lua script tab — no setup, no imports.
