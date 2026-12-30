# The Runnable Book

Six languages, and every code block is a small editor. Press **Run**, change something,
and run it again. There is nothing to install.

Each chapter takes one idea that surprises people in that language. It starts with a
working program, and then has "Break it" blocks that go wrong in an instructive way.

Try it:

```python,run
for language in ["Python", "Bash", "SQL", "Lua", "Go", "Rust"]:
    print(f"Hello from a page about {language}!")
```

- **Run** starts the code, and `Ctrl+Enter` does the same from inside the editor.
- **Stop** ends a program that never finishes.
- **Reset** appears once you change something, and puts the original back.

The first run of a language downloads its runtime. That is under 1 MB for Bash, SQL and
Lua, about 6 MB for Python and about 19 MB for Go, so mind your data plan. Rust needs no
download, because its code runs on the Rust Playground server.
