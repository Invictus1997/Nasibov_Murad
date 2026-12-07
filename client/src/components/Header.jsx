import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import { Avatar } from './Cover.jsx';
import './Header.css';

export function Header() {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { user, isLoading, logout } = useAuth();
  const isStaff = user?.role === 'moderator' || user?.role === 'admin';

  function handleSearch(event) {
    event.preventDefault();
    const q = query.trim();
    if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
  }

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  return (
    <header className="header">
      <Link to="/" className="header__logo">
        SoundClaude
      </Link>

      <nav className="header__nav">
        <NavLink to="/" end>
          Головна
        </NavLink>
        <NavLink to="/upload">Завантажити</NavLink>
        {isStaff && <NavLink to="/admin">Адмін-панель</NavLink>}
      </nav>

      {/* На телефоні меню і поле пошуку не влазять, тому замість них іконки */}
      <nav className="header__icons" aria-label="Швидкі дії">
        <Link to="/search" aria-label="Пошук" title="Пошук">
          ⌕
        </Link>
        <Link to="/upload" aria-label="Завантажити трек" title="Завантажити">
          ⤒
        </Link>
        {isStaff && (
          <Link to="/admin" aria-label="Адмін-панель" title="Адмін-панель">
            ⚑
          </Link>
        )}
      </nav>

      <form className="header__search" role="search" onSubmit={handleSearch}>
        <input
          type="search"
          placeholder="Пошук треків, людей, плейлистів"
          aria-label="Пошук"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </form>

      <div className="header__auth">
        {isLoading ? null : user ? (
          <>
            <Link to={`/user/${user.username}`} className="header__user" title="Мій профіль">
              <Avatar user={user} size={28} />
              <span className="header__user-name">{user.display_name}</span>
            </Link>
            <Link
              to="/settings"
              className="header__settings"
              title="Налаштування"
              aria-label="Налаштування"
            >
              <span className="header__settings-text">Налаштування</span>
              <span className="header__settings-icon" aria-hidden="true">
                ⚙
              </span>
            </Link>
            <button
              type="button"
              className="button button--ghost header__logout"
              aria-label="Вийти"
              onClick={handleLogout}
            >
              <span className="header__logout-text">Вийти</span>
              <span className="header__logout-icon" aria-hidden="true">
                ⏻
              </span>
            </button>
          </>
        ) : (
          <>
            <Link to="/login" className="button button--ghost">
              Увійти
            </Link>
            <Link to="/register" className="button">
              Реєстрація
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
