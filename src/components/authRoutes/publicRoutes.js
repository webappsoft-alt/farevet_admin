import { Outlet, Navigate } from 'react-router-dom'
import { useAuth } from './useAuth'
import { getDefaultAdminPath } from '../../lib/adminPermissions'

function PublicRoutes() {
    const token = useAuth()
    return token ? <Navigate to={getDefaultAdminPath()} /> : <Outlet />
}

export default PublicRoutes;
