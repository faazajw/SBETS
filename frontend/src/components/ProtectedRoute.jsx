import { Navigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

export default function ProtectedRoute({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) return <p className='container'>Loading...</p>;
  if (!user) return <Navigate to='/login' replace />;
  if (role && user.role !== role) return <Navigate to='/dashboard' replace />;
  return children;
}