import { Outlet } from 'react-router-dom';
import { Header } from '../components/Header.jsx';
import { PlayerBar } from '../components/PlayerBar.jsx';

export function MainLayout() {
  return (
    <div className="app">
      <Header />
      <main className="app__content">
        <Outlet />
      </main>
      <PlayerBar />
    </div>
  );
}
