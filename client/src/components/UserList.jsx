import { Link } from 'react-router-dom';
import { Avatar } from './Cover.jsx';

export function UserList({ users }) {
  return (
    <ul className="card-grid">
      {users.map((user) => (
        <li key={user.id}>
          <Link to={`/user/${user.username}`} className="card card--user">
            <Avatar user={user} size={96} />
            <span className="card__title">{user.display_name}</span>
            <span className="card__sub">@{user.username}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
