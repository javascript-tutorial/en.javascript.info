importance: 3

---

# Why does the text look gray?

The text below looks gray on a white background, even though its color is black.

```html
<div style="background: white">
  <div style="opacity: 0.5">
    <span id="label" style="color: black; opacity: 1">Hello</span>
  </div>
</div>
```

Before running the code, predict what each `alert` will show.

```js
let label = document.getElementById('label');

alert( getComputedStyle(label).color );
alert( getComputedStyle(label).opacity );
alert( getComputedStyle(label.parentElement).opacity );
```

Which element's style would you change to make the text appear black?
