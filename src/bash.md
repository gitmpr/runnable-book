# Bash: quoting and word splitting

After Bash fills in a variable, it splits the result on spaces and expands wildcards,
unless the variable is inside double quotes. Most shell bugs start there.

```bash,run
file="my holiday notes.txt"
echo "buy sunscreen" > "$file"

count() { echo "$# argument(s)"; }

count $file
count "$file"

cat "$file"
```

## Break it: forget the quotes

```bash,run,fails
file="my holiday notes.txt"
echo "buy sunscreen" > "$file"

cat $file
```

`cat` never sees your file name. It gets three separate names, and none of them exist.

## `"$@"` keeps arguments whole

```bash,run
show() { for arg in "$@"; do echo "[$arg]"; done; }

quoted()   { show "$@"; }
unquoted() { show $@; }

quoted "one two" three
echo "---"
unquoted "one two" three
```

## Pipes run in a subshell

```bash,run
total=0
printf '%s\n' 1 2 3 | while read -r n; do total=$((total + n)); done
echo "with a pipe: $total"

total=0
while read -r n; do total=$((total + n)); done < <(printf '%s\n' 1 2 3)
echo "with a redirect: $total"
```

The loop after the pipe adds up its own copy of `total`, and that copy is gone when the
loop ends.

> These blocks run on [just-bash](https://www.npmjs.com/package/just-bash), a
> reimplementation of Bash with an in-memory file system. It is not GNU Bash, so rare
> features can behave differently from your own terminal.
