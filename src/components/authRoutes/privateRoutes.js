import { Outlet, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './useAuth'
import { getDefaultAdminPath, isPathAllowed } from '../../lib/adminPermissions'

/**
 * Logged-in check + page permission check. Restricted accounts (sub-admins,
 * Care Navigators) can only open routes their `pages` permit; anything else
 * redirects to their default page instead of rendering.
 */
function PrivateRoutes() {
    const token = useAuth()
    const { pathname } = useLocation()
    if (!token) return <Navigate to='/login' />
    if (!isPathAllowed(pathname)) {
        const fallback = getDefaultAdminPath()
        return <Navigate to={fallback === pathname ? '/change-password' : fallback} replace />
    }
    return <Outlet />
}

export default PrivateRoutes;
