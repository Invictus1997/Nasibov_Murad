import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <section className="page page--center">
      <p className="page__code">404</p>
      <h1>Сторінку не знайдено</h1>
      <p className="page__hint">Можливо, її видалили або посилання неправильне.</p>
      <Link to="/" className="button">
        На головну
      </Link>
    </section>
  );
}
