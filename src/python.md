# Python: names, not boxes

A Python variable is not a box that holds a value. It is a name tag on an object, and an
object can have several tags. Assignment moves a tag; it never copies the object.

```python,run
a = [1, 2, 3]
b = a            # a second name for the same list
c = a.copy()     # a new list

b.append(4)

print("a:", a)
print("c:", c)
print("a is b:", a is b)
print("a is c:", a is c)
```

In Rust, `b = a` would move the list and make `a` unusable. Python lets both names live
on, so a change through one is visible through the other.

## Break it: the default that remembers

A default value is created once, when `def` runs, and not on every call.

```python,run
def add_item(item, basket=[]):
    basket.append(item)
    return basket

print(add_item("apple"))
print(add_item("pear"))   # did you expect ['pear']?
```

The usual fix is `basket=None`, followed by `if basket is None: basket = []`. Try it.

## Break it: a tuple that changes and fails

`+=` on a list inside a tuple does two things: it extends the list, and then tries to
store the result back into the tuple. The first works and the second does not.

```python,run,fails
t = ([1, 2], "fixed")
try:
    t[0] += [3]
finally:
    print("t is now", t)
```

## Closures look up names late

```python,run
late = [lambda: i for i in range(3)]
early = [lambda i=i: i for i in range(3)]

print([f() for f in late])
print([f() for f in early])
```

The first three functions share one name, `i`, and read it only when called. The default
argument in the second list stores the value right away: the same rule that caused the
basket bug is useful here.
