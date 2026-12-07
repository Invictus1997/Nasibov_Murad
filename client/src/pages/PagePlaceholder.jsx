export function PagePlaceholder({ title, children }) {
  return (
    <section className="page">
      <h1>{title}</h1>
      <p className="page__hint">{children || 'Сторінка в розробці.'}</p>
    </section>
  );
}
