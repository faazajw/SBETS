import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <>
      <header className='nav'>
        <div className='container'>
          <nav>
            <NavLink to='/dashboard'>Dashboard</NavLink>
            <NavLink to='/transactions'>Transactions</NavLink>
            <NavLink to='/categories'>Categories</NavLink>
            <NavLink to='/budget'>Budget</NavLink>
            <NavLink to='/profile'>Profile</NavLink>
            {user.role === 'admin' && <NavLink to='/admin'>Admin</NavLink>}
          </nav>
          <div className='row'>
            <span className='muted'>{user.name}</span>
            <button onClick={handleLogout}>Log out</button>
          </div>
        </div>
      </header>
      <main className='container'>
        <Outlet />
      </main>
    </>
  );
}