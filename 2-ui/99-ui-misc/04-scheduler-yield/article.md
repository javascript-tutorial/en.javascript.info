# Task scheduling: scheduler.yield and postTask

```warn header="Advanced topic, new API"
This chapter is about keeping the page responsive while a long script runs. If you've just started learning JavaScript, you can skip it for now.

`scheduler.yield()` is new, and Safari doesn't support it yet ([current support](https://caniuse.com/mdn-api_scheduler_yield)). On iPhone and iPad, other browsers use Safari's engine too.

To run the examples, use a browser that supports it, such as a recent Chrome or Firefox on a computer or on Android. In other browsers, the examples that use it stop with an error in the browser console. For browsers without `scheduler.yield()`, we'll write a fallback.
```

When a script runs for a long time, the page stops responding: clicks wait, and changes on the page show up only when the script ends.

The way out is to split the work into pieces and let the browser do its own work in between. The method `scheduler.yield()` is made for exactly that, and its companion `scheduler.postTask()` runs code with a priority.

We'll recall what we need about the event loop along the way. The details are in the chapter <info:event-loop>.

## Long tasks [#long-tasks]

Let's say a button starts a job that processes 200 items, about 10 ms each.

Run the example and press Start. The page freezes for about two seconds:

```html run
<button id="startButton" onclick="processAll()">Start</button>
<span id="info"></span>

<script>
  function processItem() {
    // pretend work: about 10 ms
    const end = Date.now() + 10;
    while (Date.now() < end) {}
  }

  function processAll() {
    const start = Date.now();
    for (let i = 0; i < 200; i++) {
      processItem();
      info.textContent = i + 1 + " / 200";
    }
    info.textContent = "Done in " + (Date.now() - start) + " ms";
  }
</script>
```

The progress never showed up, only the final message did. Why? Let's recall how the browser runs our code:

- Scripts, event handlers and timer callbacks run as *macrotasks* (the HTML specification calls them just *tasks*), one at a time.
- After each macrotask, the browser runs all *microtasks*, such as promise handlers.
- Only then can it render changes and take the next macrotask, for example a click handler.

So while `processAll` runs, the browser can't render the progress or handle clicks. The clicks aren't lost: they wait and are handled after it.

A macrotask that runs longer than 50 ms, counting the microtasks after it, is called a [long task](https://developer.mozilla.org/en-US/docs/Glossary/Long_task). Ours runs for about two seconds.

### Microtasks don't help

It may seem that `await` alone gives the browser a turn. Let's make `processAll` async and await an already resolved promise after each item:

```html run
<button id="startButton" onclick="processAll()">Start</button>
<span id="info"></span>

<script>
  function processItem() {
    // pretend work: about 10 ms
    const end = Date.now() + 10;
    while (Date.now() < end) {}
  }

  async function processAll() {
    const start = Date.now();
    for (let i = 0; i < 200; i++) {
      processItem();
      info.textContent = i + 1 + " / 200";
*!*
      await Promise.resolve(); // doesn't help
*/!*
    }
    info.textContent = "Done in " + (Date.now() - start) + " ms";
  }
</script>
```

The page freezes just the same. The code after `await Promise.resolve()` is queued as a microtask at once (see the chapter <info:microtask-queue>), and all microtasks run before the browser renders or handles events. The same goes for any promise that's already settled, and for a value that isn't a promise, as in `await 0`.

Please note: the browser can do other work during `await` (see the chapter <info:async-await>) only if the promise settles in a later macrotask.

### Splitting with setTimeout

The classic way is a zero-delay `setTimeout`, described in the chapter <info:event-loop>. Wrapped in a promise, it fits into our loop:

```js
for (let i = 0; i < 200; i++) {
  processItem();
  info.textContent = i + 1 + " / 200";
*!*
  await new Promise(resolve => setTimeout(resolve));
*/!*
}
```

This time, `setTimeout` runs `resolve` in a new macrotask, so the loop goes on there. Between the two macrotasks the browser can handle events and render.

Ending the current macrotask before the job is done, and continuing in a new one, is called *yielding*: the job yields to the browser for a moment.

That works: the page responds and shows the progress. But there are two costs:

- Each yield waits for a timer. After a few nested calls, even a zero-delay timer waits at least 4 ms (see the chapter <info:settimeout-setinterval>), and browsers count such promise-based loops as nested too. With 200 yields, that adds up.
- The next piece is one more timer callback, so it waits in line with the other timers. For instance, if other code has set a zero-delay timer before the yield, that timer's callback runs first, between the pieces, and the job waits for it.

Let's see the second cost in action:

```js run async
setTimeout(() => console.log("timer"));

// yield with a zero-delay setTimeout
await new Promise(resolve => setTimeout(resolve));

console.log("next piece");
```

The output is `timer`, then `next piece`: the timer was set before the yield, so its callback runs first.

There's a better option.

## scheduler.yield [#scheduler-yield]

There's a built-in method for yielding: [scheduler.yield()](mdn:api/Scheduler/yield). It's a method of the global `scheduler` object, described in the [Prioritized Task Scheduling](https://wicg.github.io/scheduling-apis/) specification together with `scheduler.postTask()`. It has nothing to do with the `yield` keyword of [generators](info:generators).

The syntax:

```js
await scheduler.yield();
```

The method takes no arguments and returns a promise that resolves with `undefined` in a new macrotask. The promise can also reject, for example when the job is canceled: we'll see that in [Canceling a job](#canceling).

Here's our page again, now with `await scheduler.yield()` after each item:

```html run refresh
<button id="startButton" onclick="processAll()">Start</button>
<span id="info"></span>

<script>
  function processItem() {
    // pretend work: about 10 ms
    const end = Date.now() + 10;
    while (Date.now() < end) {}
  }

  async function processAll() {
    const start = Date.now();
    for (let i = 0; i < 200; i++) {
      processItem();
      info.textContent = i + 1 + " / 200";
*!*
      await scheduler.yield();
*/!*
    }
    info.textContent = "Done in " + (Date.now() - start) + " ms";
  }
</script>
```

Now the progress moves, the page responds, and the job takes only a little longer than the blocking version. The progress may jump by several items at once: the browser renders at its own pace, not after every macrotask.

### How it works

Here's what happens at `await scheduler.yield()`:

1. The call `scheduler.yield()` returns a promise and asks the browser to resolve it in a new macrotask. Nothing pauses yet.
2. `await` pauses `processAll`. The code that called it goes on. When that code finishes and the microtasks have run, the current macrotask ends.
3. Now the browser can handle waiting input, such as clicks, and render if it's time.
4. When the browser gets to the new macrotask, the promise resolves, and the code after `await` runs right after it, as a microtask, like any code after `await`.

The code after `await scheduler.yield()`, which runs as part of that new macrotask, is called a *continuation*. So each piece between two yields is a macrotask of its own.

```warn header="Await every yield"
`scheduler.yield()` by itself pauses nothing, and `await` pauses only the function it's in. So:

- Put `await` before every call. Without it, the loop doesn't pause, and the whole job stays in one macrotask.
- Call `scheduler.yield()` each time, and don't reuse its promise. Awaiting a promise that has already resolved doesn't yield: the loop goes on in the same macrotask.
- Use a `for` loop, not `items.forEach(async ...)`. `forEach` doesn't wait: it runs every callback up to its first `await` in one macrotask.
- To run code after the whole job, await the job too: `await processAll()`. Otherwise, the code runs as soon as the job pauses for the first time.
```

### Compared with setTimeout [#compared-with-settimeout]

Unlike `setTimeout`, `scheduler.yield()` uses no timer, so the minimal delay of nested timers doesn't apply: the yield itself takes almost no time.

The other difference is the order. In the [event loop chapter](info:event-loop) we pictured one macrotask queue, served "first come -- first served". That still holds for macrotasks of one kind, such as timers.

But a browser keeps several macrotask queues -- for input, timers, network events and others -- and chooses which one to take the next macrotask from. Continuations of `scheduler.yield()` wait in a queue of their own.

At the default priority (we'll get to priorities later), current Chrome and Firefox take continuations before ordinary macrotasks such as timers, even ones queued earlier, but clicks can still go first. Among themselves, such continuations run in the order they were queued. The specification fixes the order only among the `scheduler`'s own tasks, and the rest is up to the browser.

Here a timer is set first, and then two jobs yield three times each:

```js run
async function job(name) {
  for (let i = 0; i < 3; i++) {
    console.log(name + i);
    await scheduler.yield();
  }
}

setTimeout(() => console.log("timer"));
job("A");
job("B");
```

The output in current Chrome and Firefox is `A0`, `B0`, `A1`, `B1`, `A2`, `B2`, and only then `timer`.

The two jobs take turns: each yield queues a new continuation behind those already waiting. With `setTimeout` yields, the timer would run right after `B0`.

Let's see how these rules work on a small example. Imagine a job of three items: with a yield after each one, it runs as three pieces. Two more things happen while the first piece runs:

- The user clicks a button. The click handler can run only after the current macrotask ends.
- The job schedules some other work with a zero-delay `setTimeout`, for example to save its progress. The timer callback can also run only after the current macrotask ends.

Here's the order in which the browser runs all this in each of the three ways. Time goes from left to right (the last row shows what current Chrome and Firefox do):

![The same job on three timelines](scheduler-yield-timelines.svg)

- Without yielding, the whole job is one macrotask, so the click handler and the timer callback both wait until it ends.
- With `setTimeout`, both get in after the first piece. The timer callback goes before the next piece, because the next piece waits for a timer too, and that one was set later.
- With `scheduler.yield()`, the click handler gets in just as soon, but the timer callback waits until the whole job ends: continuations go before timers.

That's the price of going first. While a job keeps yielding this way, ordinary macrotasks, such as timers and `fetch` responses, wait until it stops (in current Chrome and Firefox, at the default priority). Clicks still get in between the pieces, and the browser still renders, at its own pace.

A lower priority reduces that price, as we'll see in [Priorities and postTask](#priorities).

## Feature detection and fallback [#feature-detection]

In real code, check that `scheduler.yield()` exists, and where it doesn't, yield with `setTimeout`. A helper that does both:

```js
function yieldToBrowser() {
  if (globalThis.scheduler?.yield) {
    return globalThis.scheduler.yield();
  }
  return new Promise(resolve => setTimeout(resolve));
}
```

We check `globalThis.scheduler?.yield` (see the chapter <info:global-object>), because a bare `scheduler?.yield` throws a `ReferenceError` where there's no `scheduler` at all. And checking just `scheduler` isn't enough: some older browser versions have `scheduler` with `postTask()`, but without `yield()`.

With the helper, write `await yieldToBrowser()` instead of `await scheduler.yield()`. The fallback still yields, but with both costs of `setTimeout` from above.

## Yielding in practice

Yielding after every item is only a start. Let's see how often to yield, how to show feedback before a long step, and what can change between the pieces.

### How often to yield

Our job yields after every item. That's more often than needed, and with the fallback every yield costs a timer delay.

There's no exact rule, but it's good practice to yield about every 50 ms, the long-task threshold:

```js
let deadline = Date.now() + 50;

for (let i = 0; i < 200; i++) {
  processItem();

  if (Date.now() >= deadline) { // about 50 ms have passed
    info.textContent = i + 1 + " / 200";
    await scheduler.yield();
    deadline = Date.now() + 50;
  }
}
```

Then a click waits for at most about one piece, that is, about 50 ms, not for the whole job. A piece may run a little over 50 ms, since we check the clock only after an item.

Yielding doesn't make the work faster: every yield adds a little time, plus whatever runs in between. It keeps the page responsive while the work goes on. A job that ends well within 50 ms doesn't need to yield at all.

### Feedback first

Sometimes a long step can't be split at all, like sorting a big array. A yield still helps: change the page, wait for the next frame, yield, and only then start the work. Here the Sort button sorts a million random numbers, and the page freezes while it sorts:

```html run
<button id="sortButton">Sort</button>
<span id="info"></span>

<script>
  sortButton.onclick = async function() {
    info.textContent = "Sorting...";
*!*
    // let the browser show the text: wait for a frame, then yield
    await new Promise(resolve => requestAnimationFrame(resolve));
    await scheduler.yield();
*/!*

    // one long step: make and sort a million random numbers
    const numbers = Array.from({ length: 1e6 }, () => Math.random());
    numbers.sort((a, b) => a - b);
    info.textContent = "Done";
  };
</script>
```

The browser runs `requestAnimationFrame` callbacks (covered later in the chapter <info:js-animation>) right before it renders the next frame, and the yield lets it render that frame before the sort begins. The page still doesn't respond during the sort itself, but the user knows what's going on.

A yield alone isn't always enough: it lets the browser render, but doesn't force it to, since the browser renders at its own pace.

After a click, current Chrome renders first, and on a page without animations, Firefox usually does too. But on a page with animations, Firefox often runs the continuation first, and Safari with our `setTimeout` fallback may do so on any page. Then the text would show up only after the sort.

Please note: by the time the code after the first `await` in this handler runs, the event has been handled. So if a handler needs `event.preventDefault()`, call it before the first `await`.

For heavy computations that don't need the DOM, a [Web Worker](mdn:api/Web_Workers_API) is often the better tool: it runs code in another thread, with its own event loop. Data sent to a worker is copied unless it's [transferred](mdn:api/Web_Workers_API/Transferable_objects).

### Between the pieces

While the job waits for its next piece, other code can run, such as event handlers. So the page and our data may change in the meantime. For instance, press Start twice in [the first example with scheduler.yield()](#scheduler-yield) above: two jobs start and take turns.

That's rarely what we want. Disable the button when the job starts and enable it again in `finally`, as we'll do in [Canceling a job](#canceling). And if the job reads data the user can edit, let it work on a copy.

## Priorities and postTask [#priorities]

`scheduler.yield()` has a companion, [scheduler.postTask()](mdn:api/Scheduler/postTask). It runs a function as a macrotask with one of three *priorities*, from the highest:

- `'user-blocking'` -- urgent work, such as processing in direct response to user input, or updates to the visible part of the page.
- `'user-visible'` -- the default: work whose result the user will see, but not at once.
- `'background'` -- work that isn't time-critical, such as logging.

Priorities set the order only among the work scheduled through this API: `postTask()` callbacks and continuations. How that work mixes with clicks, timers and rendering is up to the browser.

The syntax:

```js
const result = await scheduler.postTask(callback, [options]);
```

The `options` object may have these properties:

- `priority` -- one of the three priorities.
- `signal` -- the `signal` of an `AbortController`, to cancel the task (we'll use it below).
- `delay` -- the minimal delay before queuing the task, in milliseconds.

The call returns a promise that resolves with the result of `callback`, or rejects with its error, or with the abort reason if the task is canceled. If `callback` is an async function, the promise settles when it finishes.

`postTask()` tasks run by priority, and tasks of the same priority in the order they were queued. A continuation goes before the tasks of its own priority.

Inside a `postTask()` callback, `scheduler.yield()` keeps the task's priority, and also its signal, to the end of the async function, even after awaiting something else. `postTask()` itself inherits nothing. Try to guess the order before running the code:

```js run async
const order = [];

await scheduler.postTask(async () => {
  scheduler.postTask(() => order.push("user-visible task"));
  scheduler.postTask(() => order.push("user-blocking task"),
    { priority: 'user-blocking' });

*!*
  await scheduler.yield(); // keeps 'background'
*/!*
  order.push("continuation");
}, { priority: 'background' });

alert(order.join(", "));
```

1. The user-blocking task: it has the highest priority.
2. The user-visible task: posted from a `'background'` task, it still gets the default priority.
3. The continuation: it kept `'background'`.

In event handlers, timers and plain scripts, continuations are `'user-visible'`. And the `setTimeout` fallback of our helper inherits nothing.

So a long job that isn't urgent can run as a `'background'` task. Its continuations wait for scheduled work of higher priority, and in current Chrome and Firefox, timers keep running between its pieces.

### Canceling a job [#canceling]

A job started with `postTask()` can be canceled with an `AbortController`: a simple object with a method `abort()` and a property `signal`. We'll meet it again in the chapter <info:fetch-abort>.

The job's yields inherit the `signal`. If `abort()` is called while the job waits at a yield, that `await` throws an error: for `abort()` without arguments, an error named `AbortError`.

Here Start runs our job, and Cancel stops it. The job yields, so the browser can handle a click on Cancel between the pieces. Each run gets its own controller:

```html run refresh
<button id="startButton">Start</button>
<button id="cancelButton">Cancel</button>
<span id="info"></span>

<script>
  function processItem() {
    // pretend work: about 10 ms
    const end = Date.now() + 10;
    while (Date.now() < end) {}
  }

  async function processAll() {
    for (let i = 0; i < 200; i++) {
      processItem();
      info.textContent = i + 1 + " / 200";
      await scheduler.yield();
    }
  }

  startButton.onclick = async function() {
    const controller = new AbortController();
    cancelButton.onclick = () => controller.abort();
    startButton.disabled = true;

    try {
      await scheduler.postTask(processAll, { signal: controller.signal });
      info.textContent = "Done";
    } catch (err) {
      if (err.name == 'AbortError') {
        info.textContent = "Canceled";
      } else {
        throw err;
      }
    } finally {
      startButton.disabled = false;
    }
  };
</script>
```

Please note:

- Call `abort()` in response to a user action, like the click on Cancel: even `setTimeout(() => controller.abort(), 100)` would run only after the job (in current Chrome and Firefox, at the default priority).
- `abort()` doesn't interrupt code that is running: the job can stop only at a yield.
- Handle the promise of `postTask()`, as above: it also rejects if the task is canceled before it starts. If the job catches the error itself, it should rethrow it: later yields would fail immediately, without a break for the browser.

Without `scheduler.yield()`, nothing inherits the signal, even if there's `postTask()`: a job that yields with [our helper](#feature-detection) `yieldToBrowser()` falls back to `setTimeout`.

To cancel the job in every browser, let `processAll` yield with `await yieldToBrowser()` and take a parameter `signal`. Pass `controller.signal` to `processAll`: through an arrow function in `postTask()`, or in a direct call where there's no `postTask()`.

After each yield, check the signal: `if (signal.aborted) return;`. The job then returns normally, so the caller should check `controller.signal.aborted` too.

To change the priority of a running job, there's [TaskController](mdn:api/TaskController): an `AbortController` with one more method, `setPriority(priority)`. Pass its `signal` to `postTask()` without the `priority` option, and the task and its continuations follow the new priority.

## Demo: one job, three ways

Here's a demo with about two seconds of work in pieces of about 50 ms, run in three ways: without yielding, with `setTimeout` (as in our fallback) and with `scheduler.yield()`. In the last two, the job yields to the browser after each piece.

To show the difference, each run also starts an interval timer, set with `setInterval` to tick every 100 ms until the job ends.

Run the demo in all three ways, and click "Click me" a few times during each run. Here's what to watch (compare with the picture above):

- Clicks -- without yielding, they're handled only after the job ends. In the other two ways, each click is handled almost at once: when the job yields, within about one piece (see "longest wait").
- Interval timer ticks -- without yielding, nothing else runs, so the timer doesn't tick. With `setTimeout`, the next piece waits in line with the other timers, so ticks get in between the pieces. With `scheduler.yield()`, the next piece goes before timers, so there are no ticks (in current Chrome and Firefox, at the default priority).
- Run time -- with `setTimeout`, it may be a little longer, because each yield costs a timer delay.

Without yielding, the demo freezes, and in some browsers the whole page does too:

[iframe src="long-task" height=330 edit link]

## Summary

A macrotask that runs longer than 50 ms, counting its microtasks, is a *long task*: while it runs, the browser can't render changes or handle events. To keep the page responsive:

- Split long work into pieces and *yield* between them. Microtasks don't yield: `await Promise.resolve()` leaves the page frozen.
- `await scheduler.yield()` yields without a timer delay: the code after it, the *continuation*, runs in a new macrotask.
- At the default priority, current Chrome and Firefox run continuations before ordinary macrotasks such as timers, so timers wait while a job keeps yielding.
- Check `globalThis.scheduler?.yield` and fall back to `setTimeout`: the fallback still yields, but with the costs of `setTimeout`.
- Yield about every 50 ms, show feedback before a long step, and don't let a second click start a second job.
- `scheduler.postTask(callback, [options])` runs `callback` with a priority: `'user-blocking'`, `'user-visible'` (the default) or `'background'`. Inside the callback, `scheduler.yield()` keeps that priority and the abort signal.
- Yielding doesn't make the work faster. Heavy computations that don't need the DOM often belong in Web Workers.
