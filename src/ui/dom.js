export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// A text slot that touches the DOM only when the shown string changes.
export function slot(node) {
  let shown = node.textContent;
  return (value) => {
    if (value !== shown) node.textContent = shown = value;
  };
}
