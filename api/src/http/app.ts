import { Elysia } from 'elysia'
import { cors } from '@elysiajs/cors'

import { env } from '@/env'
import { registerRestaurant } from './routes/register-restaurant'
import { registerCustomer } from './routes/register-customer'
import { sendAuthenticationLink } from './routes/send-authentication-link'
import { createOrder } from './routes/create-order'
import { acceptStaffInvite } from './routes/accept-staff-invite'
import { approveOrder } from './routes/approve-order'
import { cancelOrder } from './routes/cancel-order'
import { getOrders } from './routes/get-orders'
import { createEvaluation } from './routes/create-evaluation'
import { getEvaluations } from './routes/get-evaluations'
import { updateEvaluation } from './routes/update-evaluation'
import { updateMenu } from './routes/update-menu'
import { updateProfile } from './routes/update-profile'
import { authentication } from './authentication'
import { getReportsSummary } from './routes/get-reports-summary'
import { getProfile } from './routes/get-profile'
import { authenticateFromLink } from './routes/authenticate-from-link'
import { getMenu } from './routes/get-menu'
import { inviteStaff } from './routes/invite-staff'
import { createCoupon } from './routes/create-coupon'
import { deleteCoupon } from './routes/delete-coupon'
import { getManagedRestaurant } from './routes/get-managed-restaurant'
import { signOut } from './routes/sign-out'
import { openingHours } from './routes/opening-hours'
import { events } from './routes/events'
import { getOrderDetails } from './routes/get-order-details'
import { getMonthReceipt } from './routes/get-month-receipt'
import { getMonthOrdersAmount } from './routes/get-month-orders-amount'
import { getDayOrdersAmount } from './routes/get-day-orders-amount'
import { getMonthCanceledOrdersAmount } from './routes/get-month-canceled-orders-amount'
import { getCoupons } from './routes/get-coupons'
import { getDailyReceiptInPeriod } from './routes/get-daily-receipt-in-period'
import { getPopularProducts } from './routes/get-popular-products'
import { dispatchOrder } from './routes/dispatch-order'
import { deliverOrder } from './routes/deliver-order'
import { getSchedulingAvailability } from './routes/get-scheduling-availability'
import { updateSchedulingSettings } from './routes/update-scheduling-settings'
import { updateDeliveryLocation } from './routes/update-delivery-location'
import { getOrderTracking } from './routes/get-order-tracking'
import { updateTrackingSettings } from './routes/update-tracking-settings'

export function buildApp() {
  const app = new Elysia()
    .use(
      cors({
        credentials: true,
        allowedHeaders: ['content-type'],
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'],
        preflight: false,
        origin: (request): boolean => {
          const origin = request.headers.get('origin')

          return origin !== null && env.CORS_ORIGINS.includes(origin)
        },
      }),
    )
    .options('/*', ({ set, request }) => {
      const origin = request.headers.get('origin')

      if (origin && env.CORS_ORIGINS.includes(origin)) {
        set.headers['Access-Control-Allow-Origin'] = origin
        set.headers['Access-Control-Allow-Methods'] =
          'GET, POST, PUT, DELETE, PATCH, HEAD, OPTIONS'
        set.headers['Access-Control-Allow-Headers'] = 'content-type'
        set.headers['Access-Control-Allow-Credentials'] = 'true'
      } else {
        delete set.headers['Access-Control-Allow-Origin']
      }

      return new Response('', { status: 204 })
    })
    .onAfterHandle(({ set, request }) => {
      const origin = request.headers.get('origin')

      if (!origin || !env.CORS_ORIGINS.includes(origin)) {
        delete set.headers['Access-Control-Allow-Origin']
      }
    })
    .use(authentication)
    .use(signOut)
    .use(getReportsSummary)
    .use(getProfile)
    .use(getMenu)
    .use(acceptStaffInvite)
    .use(createCoupon)
    .use(deleteCoupon)
    .use(getCoupons)
    .use(getManagedRestaurant)
    .use(inviteStaff)
    .use(registerRestaurant)
    .use(registerCustomer)
    .use(sendAuthenticationLink)
    .use(authenticateFromLink)
    .use(createOrder)
    .use(getSchedulingAvailability)
    .use(updateSchedulingSettings)
    .use(updateDeliveryLocation)
    .use(getOrderTracking)
    .use(updateTrackingSettings)
    .use(approveOrder)
    .use(cancelOrder)
    .use(dispatchOrder)
    .use(deliverOrder)
    .use(getOrders)
    .use(openingHours)
    .use(events)
    .use(getOrderDetails)
    .use(createEvaluation)
    .use(getEvaluations)
    .use(updateEvaluation)
    .use(updateMenu)
    .use(updateProfile)
    .use(getMonthReceipt)
    .use(getMonthOrdersAmount)
    .use(getDayOrdersAmount)
    .use(getMonthCanceledOrdersAmount)
    .use(getDailyReceiptInPeriod)
    .use(getPopularProducts)

  return app
}
