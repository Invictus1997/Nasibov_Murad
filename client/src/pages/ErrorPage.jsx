import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom';
import NotFoundPage from './NotFoundPage.jsx';

export default function ErrorPage() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;

  return (
    <section className="page page--center">
      <h1>Щось пішло не так</h1>
      <p className="page__hint">Спробуйте оновити сторінку.</p>
      <Link to="/" className="button">
        На головну
      </Link>
    </section>
  );
}
