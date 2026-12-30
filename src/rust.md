# Rust: ownership

Every value in Rust has one owner. Assigning a `String` to another variable moves it.

```rust,run
fn main() {
    let a = String::from("hello");
    let b = a.clone(); // a copy with its own owner
    println!("{a} {b}");
}
```

## Break it: use after move (E0382)

```rust,run,compile_fail,E0382
fn main() {
    let a = String::from("hello");
    let b = a; // the string now belongs to `b`
    println!("{a} {b}");
}
```

This is the same `b = a` as in the Python chapter. Python keeps both names, and Rust
keeps one.

For the full story, see
[Learning the Borrow Checker](https://gitmpr.github.io/rust-borrow-checker-hello/).

> Rust blocks are sent to [play.rust-lang.org](https://play.rust-lang.org) and compiled
> there when you press Run. The other languages in this book run on your own device.
