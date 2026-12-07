export function Cover({ src, size, className = '' }) {
  const style = size ? { width: size, height: size } : undefined;
  return (
    <span className={`cover ${className}`} style={style}>
      {src ? <img src={src} alt="" loading="lazy" /> : <span aria-hidden="true">♪</span>}
    </span>
  );
}

export function Avatar({ user, size = 40 }) {
  const letter = (user.display_name || user.username || '?').charAt(0).toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {user.avatar_url ? <img src={user.avatar_url} alt="" loading="lazy" /> : letter}
    </span>
  );
}
