import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { BlockAdmin, RequireAdmin, RequireAuth, RequireClinic, RequireClinicAdmin } from './components/RouteGuards'
import { Spinner } from './components/ui'
import Home from './pages/Home'
import About from './pages/About'
import Services from './pages/Services'
import Pricing from './pages/Pricing'
import Testimonials from './pages/Testimonials'
import Contact from './pages/Contact'
import Shop from './pages/Shop'
import ProductDetail from './pages/ProductDetail'
import Cart from './pages/Cart'
import Checkout from './pages/Checkout'
import Login from './pages/Login'
import Register from './pages/Register'
import MyOrders from './pages/MyOrders'
import OrderDetail from './pages/OrderDetail'
import NotFound from './pages/NotFound'
import AdminLayout from './pages/admin/AdminLayout'
import Dashboard from './pages/admin/Dashboard'
import AdminProducts from './pages/admin/AdminProducts'
import AdminOrders from './pages/admin/AdminOrders'

// Clinic screens are only for staff, so customers never download them.
const ClinicLayout = lazy(() => import('./pages/clinic/ClinicLayout'))
const ClinicHome = lazy(() => import('./pages/clinic/ClinicHome'))
const ClinicOperations = lazy(() => import('./pages/clinic/ClinicOperations'))
const Patients = lazy(() => import('./pages/clinic/Patients'))
const PatientNew = lazy(() => import('./pages/clinic/PatientNew'))
const PatientDetail = lazy(() => import('./pages/clinic/PatientDetail'))
const TreatmentPlanDetail = lazy(() => import('./pages/clinic/TreatmentPlanWorkspace').then((module) => ({ default: module.TreatmentPlanDetail })))
const InvoiceDetail = lazy(() => import('./pages/clinic/InvoiceDetail'))
const Appointments = lazy(() => import('./pages/clinic/Appointments'))
const AppointmentNew = lazy(() => import('./pages/clinic/AppointmentNew'))
const Attendance = lazy(() => import('./pages/clinic/Attendance'))
const Leaves = lazy(() => import('./pages/clinic/Leaves'))
const Staff = lazy(() => import('./pages/clinic/Staff'))
const Account = lazy(() => import('./pages/clinic/Account'))
const PatientEdit = lazy(() => import('./pages/clinic/PatientEdit'))
const VisitForm = lazy(() => import('./pages/clinic/VisitForm'))
const RxForm = lazy(() => import('./pages/clinic/RxForm'))
const Lists = lazy(() => import('./pages/clinic/Lists'))
const LabPortal = lazy(() => import('./pages/clinic/LabPortal'))

export default function App() {
  return (
    <Suspense fallback={<Spinner label="Loading..." />}>
      <Routes>
        <Route element={<RequireAuth />}>
          <Route path="/lab-portal" element={<LabPortal />} />
        </Route>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="about" element={<About />} />
          <Route path="services" element={<Services />} />
          <Route path="pricing" element={<Pricing />} />
          <Route path="testimonials" element={<Testimonials />} />
          <Route path="contact" element={<Contact />} />
          <Route path="login/*" element={<Login />} />
          <Route path="register/*" element={<Register />} />

          {/* customers only: staff and admins are sent to their own area */}
          <Route element={<BlockAdmin />}>
            <Route path="shop" element={<Shop />} />
            <Route path="shop/:id" element={<ProductDetail />} />
            <Route path="cart" element={<Cart />} />

            <Route element={<RequireAuth />}>
              <Route path="checkout" element={<Checkout />} />
              <Route path="orders" element={<MyOrders />} />
              <Route path="orders/:id" element={<OrderDetail />} />
            </Route>
          </Route>

          {/* Shop Admin: products + paid orders */}
          <Route element={<RequireAdmin />}>
            <Route path="admin" element={<AdminLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="orders" element={<AdminOrders />} />
              <Route path="products" element={<AdminProducts />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFound />} />
        </Route>

        {/* Clinic staff area: its own mobile layout (no website header / footer) */}
        <Route element={<RequireClinic />}>
          <Route path="clinic" element={<ClinicLayout />}>
            <Route index element={<ClinicHome />} />
            <Route path="patients" element={<Patients />} />
            <Route path="patients/new" element={<PatientNew />} />
            <Route path="patients/:id" element={<PatientDetail />} />
            <Route path="patients/:id/edit" element={<PatientEdit />} />
            <Route path="patients/:patientId/treatment-plans/:planId" element={<TreatmentPlanDetail />} />
            <Route path="invoices/:invoiceId" element={<InvoiceDetail />} />
            <Route path="patients/:patientId/visits/new" element={<VisitForm />} />
            <Route path="visits/:visitId" element={<VisitForm />} />
            <Route path="patients/:patientId/prescriptions/new" element={<RxForm />} />
            <Route path="patients/:patientId/prescriptions/:rxId" element={<RxForm />} />
            <Route path="appointments" element={<Appointments />} />
            <Route path="appointments/new" element={<AppointmentNew />} />
            <Route path="attendance" element={<Attendance />} />
            <Route path="leaves" element={<Leaves />} />
            <Route path="lists" element={<Lists />} />
            <Route path="operations/:module" element={<ClinicOperations />} />
            <Route path="account/*" element={<Account />} />
            <Route element={<RequireClinicAdmin />}>
              <Route path="staff" element={<Staff />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </Suspense>
  )
}
