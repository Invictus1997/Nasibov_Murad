export const updateById = (id, changes) => (items) =>
  items.map((item) => (item.id === id ? { ...item, ...changes } : item));

export const withoutId = (id) => (items) => items.filter((item) => item.id !== id);

export function moveItem(items, from, to) {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
