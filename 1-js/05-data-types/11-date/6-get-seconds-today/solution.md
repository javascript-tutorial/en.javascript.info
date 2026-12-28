To get the number of seconds, we can generate a date using the current day and time 00:00:00, then subtract it from "now".

The difference is the number of milliseconds from the beginning of the day, that we should divide by 1000 to get seconds:

```js run
function getSecondsToday() {
  let now = new Date();

  // create an object using the current day/month/year
  let today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let diff = now - today; // ms difference
  return Math.round(diff / 1000); // make seconds
}

alert( getSecondsToday() );
```

Why subtract dates instead of converting the local time to seconds?

Suppose the clocks jump from `02:00` to `03:00` for daylight saving time. At `04:00`, `now.getHours() * 3600` gives `14400` seconds, but only three hours (`10800` seconds) have passed since midnight.

Subtracting the two dates accounts for the skipped hour. It also works when the clocks go back and an hour repeats.
