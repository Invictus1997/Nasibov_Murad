import { useEffect, useRef, useState } from 'react';

// Меню «⋯». items: [{ label, onClick, danger }]; порожні пункти (false/null) пропускаються.
export function Menu({ items, label = 'Ще' }) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef(null);
  const visible = items.filter(Boolean);

  useEffect(() => {
    if (!isOpen) return undefined;
    const close = (event) => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !ref.current?.contains(event.target))
        setIsOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [isOpen]);

  if (!visible.length) return null;

  return (
    <div className="menu" ref={ref}>
      <button
        type="button"
        className="menu__toggle"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        ⋯
      </button>
      {isOpen && (
        <ul className="menu__list" role="menu">
          {visible.map((item) => (
            <li key={item.label} role="none">
              <button
                type="button"
                role="menuitem"
                className={item.danger ? 'menu__item menu__item--danger' : 'menu__item'}
                onClick={() => {
                  setIsOpen(false);
                  item.onClick();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
