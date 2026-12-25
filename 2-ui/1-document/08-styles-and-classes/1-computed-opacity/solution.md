The three values are `"rgb(0, 0, 0)"`, `"1"` and `"0.5"`.

The browser first draws the parent and its contents together. It then applies the parent's opacity to the whole group. That's why the white background shows through the black letters.

The label's own opacity is already `1`. To make the text appear black, remove the opacity setting from its parent:

```js
label.parentElement.style.opacity = '';
```

Try running the first two alerts again. The text looks different, but both values are the same!
