The answer: the first and the third will execute.

Details:

```js run
// Runs.
// The result of -1 || 0 = -1, truthy
if (-1 || 0) alert( 'first' );

// Doesn't run
// -1 && 0 = 0, falsy
if (-1 && 0) alert( 'second' );

// Executes
// && has higher precedence than ||, so we have null || (-1 && 1).
// We evaluate null first. It's falsy, so || evaluates -1 && 1.
// Since -1 is truthy, && returns 1.
if (null || -1 && 1) alert( 'third' );
```

