# Go: slices, interfaces, channels

The first Go block you run downloads the Go compiler itself (about 19 MB). After that,
each run compiles and links a real program in your browser.

## A slice is a window on an array

```go,run
package main

import "fmt"

func main() {
	numbers := []int{1, 2, 3, 4}
	firstTwo := numbers[:2]
	fmt.Println(len(firstTwo), cap(firstTwo))

	firstTwo = append(firstTwo, 99) // there is room, so this overwrites the 3
	fmt.Println(numbers)

	safe := numbers[:2:2] // the third number limits the capacity
	safe = append(safe, -1)
	fmt.Println(numbers, safe)
}
```

Two slices can share one array, and `append` writes into it as long as there is room.
Compare this with Rust, where the borrow checker rejects a write through a second path.

## A nil that is not nil

```go,run
package main

import "fmt"

type MyError struct{}

func (e *MyError) Error() string { return "something broke" }

func doWork() error {
	var err *MyError // nil: nothing went wrong
	return err
}

func main() {
	err := doWork()
	fmt.Println("err == nil:", err == nil)
	fmt.Printf("type %T, value %v\n", err, err == (*MyError)(nil))
}
```

An interface value holds a type and a value, and is only `nil` when both are missing.
Here the type is filled in. Return a plain `nil` instead.

## Goroutines and channels

```go,run
package main

import (
	"fmt"
	"sync"
)

func main() {
	results := make(chan int)
	var wg sync.WaitGroup

	for i := range 4 {
		wg.Go(func() { results <- i * i })
	}
	go func() {
		wg.Wait()
		close(results)
	}()

	sum := 0
	for r := range results {
		sum += r
	}
	fmt.Println("sum of squares:", sum)
}
```

## Break it: nobody is listening

```go,run,fails
package main

import "fmt"

func main() {
	ch := make(chan string)
	ch <- "hello" // waits for a receiver that never comes
	fmt.Println(<-ch)
}
```

Use `make(chan string, 1)` for a channel with room for one message, or send from a
goroutine.

## Break it: an unused variable

```go,run,fails
package main

func main() {
	answer := 42
}
```

This is a compile error in Go, not a warning.
