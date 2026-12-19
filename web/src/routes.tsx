import { createBrowserRouter } from 'react-router-dom'

import { RoleGuard } from './components/role-guard'
import { AppLayout } from './pages/_layouts/app'
import { AuthLayout } from './pages/_layouts/auth'
import { NotFound } from './pages/404'
import { Coupons } from './pages/app/coupons/coupons'
import { Dashboard } from './pages/app/dashboard/dashboard'
import { Evaluations } from './pages/app/evaluations/evaluations'
import { Menu } from './pages/app/menu/menu'
import { OpeningHours } from './pages/app/opening-hours/opening-hours'
import { Orders } from './pages/app/orders/orders'
import { Reports } from './pages/app/reports/reports'
import { Users } from './pages/app/users/users'
import { SignIn } from './pages/auth/sign-in'
import { SignUp } from './pages/auth/sign-up'
import { Error } from './pages/error'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <Error />,
    children: [
      {
        path: '/',
        element: <Dashboard />,
      },
      {
        path: '/orders',
        element: <Orders />,
      },
      {
        path: '/menu',
        element: (
          <RoleGuard allowed={['admin', 'manager']}>
            <Menu />
          </RoleGuard>
        ),
      },
      {
        path: '/opening-hours',
        element: (
          <RoleGuard allowed={['admin', 'manager']}>
            <OpeningHours />
          </RoleGuard>
        ),
      },
      {
        path: '/coupons',
        element: (
          <RoleGuard allowed={['admin', 'manager']}>
            <Coupons />
          </RoleGuard>
        ),
      },
      {
        path: '/users',
        element: (
          <RoleGuard allowed={['admin', 'manager']}>
            <Users />
          </RoleGuard>
        ),
      },
      {
        path: '/reports',
        element: (
          <RoleGuard allowed={['admin', 'manager']}>
            <Reports />
          </RoleGuard>
        ),
      },
      {
        path: '/evaluations',
        element: (
          <RoleGuard allowed={['admin', 'manager']}>
            <Evaluations />
          </RoleGuard>
        ),
      },
    ],
  },

  {
    path: '/',
    element: <AuthLayout />,
    children: [
      {
        path: '/sign-in',
        element: <SignIn />,
      },
      {
        path: '/sign-up',
        element: <SignUp />,
      },
    ],
  },
  {
    path: '*',
    element: <NotFound />,
  },
])
