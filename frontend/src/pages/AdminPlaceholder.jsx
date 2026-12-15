import { useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

export default function AdminPlaceholder() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className='narrow card'>
      <h1>Admin Panel</h1>
      <p>Welcome, {user.name}. The Admin Panel will be available in Part 2.</p>
      <button onClick={async () => { await logout(); navigate('/login'); }}>Log out</button>
    </div>
  );
}