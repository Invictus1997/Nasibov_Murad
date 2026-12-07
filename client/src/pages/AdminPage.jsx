import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  closeReport,
  listReports,
  listUsers,
  setHidden,
  setUserBanned,
  setUserRole,
} from '../api/admin.js';
import { useAuth } from '../auth/useAuth.js';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { Avatar } from '../components/Cover.jsx';
import { ListFooter } from '../components/ListFooter.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { useToast } from '../components/toast/useToast.js';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { usePagedList } from '../hooks/usePagedList.js';
import { formatDate } from '../utils/format.js';
import { updateById } from '../utils/list.js';
import { reasonLabel } from '../utils/reports.js';
import './AdminPage.css';
import './SearchPage.css';

const TABS = [
  { id: 'reports', label: 'Скарги' },
  { id: 'users', label: 'Користувачі' },
];

const STATUSES = [
  { id: 'open', label: 'Відкриті' },
  { id: 'resolved', label: 'Вирішені' },
  { id: 'rejected', label: 'Відхилені' },
  { id: '', label: 'Усі' },
];

const STATUS_LABEL = { open: 'Відкрита', resolved: 'Вирішена', rejected: 'Відхилена' };
const ROLE_LABEL = { user: 'Користувач', moderator: 'Модератор', admin: 'Адміністратор' };

// Адмін-панель (картка 3.8, ТЗ п. 3.3–3.5). Доступ лише moderator і admin — це перевіряє
// RequireAuth у router.jsx, а справжній захист робить сервер (requireRole).
export default function AdminPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'users' ? 'users' : 'reports';

  return (
    <section className="admin">
      <h1>Адмін-панель</h1>
      <Tabs
        tabs={TABS}
        active={tab}
        onChange={(id) => setParams(id === 'reports' ? {} : { tab: id }, { replace: true })}
      />
      {tab === 'reports' ? <ReportsTab /> : <UsersTab />}
    </section>
  );
}

function ReportsTab() {
  const [status, setStatus] = useState('open');
  const list = usePagedList((page) => listReports(status, page), `reports:${status}`);
  const toast = useToast();

  async function close(report, nextStatus) {
    try {
      await closeReport(report.id, nextStatus);
      // У фільтрі «Відкриті» закрита скарга зникає, в інших — міняє статус
      list.setItems((items) =>
        status === 'open'
          ? items.filter((r) => r.id !== report.id)
          : updateById(report.id, { status: nextStatus })(items),
      );
      toast.success(nextStatus === 'resolved' ? 'Скаргу вирішено' : 'Скаргу відхилено');
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function toggleHidden(report) {
    const hidden = !report.target_is_hidden;
    try {
      await setHidden(report.target_type, report.target_id, hidden);
      // Той самий об'єкт може мати кілька скарг — оновлюємо всі
      list.setItems((items) =>
        items.map((r) =>
          r.target_id === report.target_id ? { ...r, target_is_hidden: hidden } : r,
        ),
      );
      toast.success(hidden ? 'Приховано' : 'Повернуто');
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <>
      <div className="admin__filters" role="group" aria-label="Статус скарг">
        {STATUSES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`chip${status === item.id ? ' chip--active' : ''}`}
            aria-pressed={status === item.id}
            onClick={() => setStatus(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <ul className="admin-list">
        {list.items.map((report) => (
          <li key={report.id} className="admin-card">
            <div className="admin-card__main">
              <span className="admin-card__kind">
                {report.target_type === 'track' ? 'Трек' : 'Плейлист'}
                <span className={`badge badge--${report.status}`}>
                  {STATUS_LABEL[report.status]}
                </span>
                {report.target_is_hidden && <span className="badge badge--warn">Приховано</span>}
              </span>
              {report.target_title ? (
                <Link
                  to={`/${report.target_type}/${report.target_id}`}
                  className="admin-card__title"
                >
                  {report.target_title}
                </Link>
              ) : (
                <span className="admin-card__title">Об'єкт видалено</span>
              )}
              <span className="admin-card__reason">{reasonLabel(report.reason)}</span>
              {report.comment && <p className="admin-card__comment">«{report.comment}»</p>}
              <span className="admin-card__meta">
                від @{report.reporter_username} · {formatDate(report.created_at)}
                {report.resolved_by_username && ` · закрив @${report.resolved_by_username}`}
              </span>
            </div>
            <div className="admin-card__actions">
              {report.target_title && (
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => toggleHidden(report)}
                >
                  {report.target_is_hidden ? 'Повернути' : 'Приховати'}
                </button>
              )}
              {report.status === 'open' && (
                <>
                  <button
                    type="button"
                    className="button"
                    onClick={() => close(report, 'resolved')}
                  >
                    Вирішено
                  </button>
                  <button
                    type="button"
                    className="button button--ghost"
                    onClick={() => close(report, 'rejected')}
                  >
                    Відхилити
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      <ListFooter list={list} empty="Скарг немає." />
    </>
  );
}

function UsersTab() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [input, setInput] = useState('');
  const search = useDebouncedValue(input.trim(), 300);
  const list = usePagedList((page) => listUsers(search, page), `users:${search}`);
  const [banTarget, setBanTarget] = useState(null);

  // Модератор блокує лише звичайних користувачів, адмін — ще й модераторів (як на сервері)
  const canBan = (u) =>
    u.id !== me.id && (u.role === 'user' || (me.role === 'admin' && u.role === 'moderator'));
  const canChangeRole = (u) => me.role === 'admin' && u.id !== me.id && u.role !== 'admin';

  async function applyBan(u, banned) {
    try {
      await setUserBanned(u.id, banned);
      list.setItems(updateById(u.id, { is_banned: banned }));
      toast.success(banned ? `@${u.username} заблоковано` : `@${u.username} розблоковано`);
      setBanTarget(null);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function changeRole(u, role) {
    try {
      await setUserRole(u.id, role);
      list.setItems(updateById(u.id, { role }));
      toast.success(`Роль @${u.username}: ${ROLE_LABEL[role].toLowerCase()}`);
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <>
      <input
        type="search"
        className="search-input"
        placeholder="Пошук за username, ім'ям або email"
        aria-label="Пошук користувачів"
        value={input}
        onChange={(event) => setInput(event.target.value)}
      />

      <ul className="admin-list">
        {list.items.map((u) => (
          <li key={u.id} className="admin-card">
            <div className="admin-card__user">
              <Avatar user={u} size={44} />
              <div className="admin-card__main">
                <Link to={`/user/${u.username}`} className="admin-card__title">
                  {u.display_name}
                </Link>
                <span className="admin-card__meta">
                  @{u.username} · {u.email}
                </span>
                <span className="admin-card__kind">
                  <span className="badge">{ROLE_LABEL[u.role]}</span>
                  {u.is_banned && <span className="badge badge--warn">Заблоковано</span>}
                </span>
              </div>
            </div>
            <div className="admin-card__actions">
              {canChangeRole(u) && (
                <select
                  className="admin-card__role"
                  aria-label={`Роль @${u.username}`}
                  value={u.role}
                  onChange={(event) => changeRole(u, event.target.value)}
                >
                  <option value="user">Користувач</option>
                  <option value="moderator">Модератор</option>
                </select>
              )}
              {canBan(u) &&
                (u.is_banned ? (
                  <button
                    type="button"
                    className="button button--ghost"
                    onClick={() => applyBan(u, false)}
                  >
                    Розблокувати
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button--danger"
                    onClick={() => setBanTarget(u)}
                  >
                    Заблокувати
                  </button>
                ))}
            </div>
          </li>
        ))}
      </ul>
      <ListFooter list={list} empty="Нікого не знайдено." />

      {banTarget && (
        <ConfirmDialog
          title={`Заблокувати @${banTarget.username}?`}
          text="Користувач вийде з усіх пристроїв і не зможе увійти. Його треки і профіль зникнуть з пошуку та відтворення."
          confirmLabel="Заблокувати"
          onConfirm={() => applyBan(banTarget, true)}
          onClose={() => setBanTarget(null)}
        />
      )}
    </>
  );
}
