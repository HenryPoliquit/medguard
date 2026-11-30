import { createRouter, createWebHistory } from 'vue-router'
import { openNewBuild } from '@/util/staleBuild'
import HomeView from '../views/HomeView.vue'
import LoginView from '../views/LoginView.vue'
import InteractionsView from '../views/InteractionsView.vue'
import { useAuthStore } from '../stores/store'
import { site } from '../config/site'
import { productToken } from '../util/selection'
import { setPageMeta } from '../util/pageMeta'

const backHome = { to: '/', label: 'Home' }
const backToMedicines = { to: '/medicines', label: 'Medicines' }

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: { title: `${site.name} · Drug-interaction reference` },
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { requiresGuest: true, title: `Sign in · ${site.name}` },
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: () => import('../views/ForgotPasswordView.vue'),
      meta: { requiresGuest: true, section: '/login', back: { to: '/login', label: 'Sign in' }, title: `Reset your password · ${site.name}` },
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('../views/DashboardView.vue'),
      meta: { requiresAuth: true, title: `My list · ${site.name}` },
    },
    {
      path: '/account',
      name: 'account',
      component: () => import('../views/AccountView.vue'),
      meta: { requiresAuth: true, title: `Account · ${site.name}` },
    },
    {
      path: '/signup',
      name: 'signup',
      component: () => import('../views/SignupView.vue'),
      meta: { requiresGuest: true, section: '/login', back: { to: '/login', label: 'Sign in' }, title: `Create an account · ${site.name}` },
    },
    {
      path: '/check',
      name: 'check',
      component: InteractionsView,
      meta: { requiresAuth: true, requiresPharmacist: true, title: `Interaction check · ${site.name}` },
    },
    { path: '/ask', redirect: '/check' },
    {
      path: '/compare',
      name: 'compare',
      component: () => import('../views/CompareView.vue'),
      meta: {
        title: `Compare medicines · ${site.name}`,
        description: 'Different brands can hold the same medicine. Enter two to see whether they are the same, and what each one contains.',
      },
    },
    {
      path: '/medicines',
      name: 'medicines',
      component: () => import('../views/MedicinesView.vue'),
      meta: {
        title: `Medicines · ${site.name}`,
        description: 'Every medicine MedGuard holds, with the forms it comes in, its brands in each country, and its supply class.',
      },
    },
    {
      path: '/medicines/:key',
      name: 'medicine',
      component: () => import('../views/MedicineView.vue'),
      meta: { section: '/medicines', back: backToMedicines, title: `Medicine · ${site.name}` },
    },
    {
      path: '/formulary',
      name: 'formulary',
      component: () => import('../views/FormularyView.vue'),
      meta: {
        title: `Formulary · ${site.name}`,
        description: 'Every name in the Philippine National Drug Formulary, by edition, and the medicines Department of Health circulars added.',
      },
    },
    {
      path: '/brands/:id',
      name: 'brand',
      component: () => import('../views/BrandView.vue'),
      meta: {
        section: '/medicines',
        back: backToMedicines,
        action: (r) => ({ to: `/compare?a=${productToken(r.params.id)}`, label: 'Compare' }),
        title: `Brand · ${site.name}`,
      },
    },
    // The API refuses its routes to everyone else, so this guard is a courtesy.
    {
      path: '/admin',
      component: () => import('../views/AdminLayout.vue'),
      meta: { requiresAuth: true, requiresAdmin: true, section: '/account', back: { to: '/account', label: 'Account' } },
      children: [
        { path: '', name: 'admin', component: () => import('../views/AdminOverviewView.vue'), meta: { title: `Admin · ${site.name}` } },
        { path: 'applications', name: 'admin-applications', component: () => import('../views/AdminView.vue'), meta: { title: `Applications · ${site.name}` } },
        { path: 'domains', name: 'admin-domains', component: () => import('../views/AdminDomainsView.vue'), meta: { title: `Work-email domains · ${site.name}` } },
        { path: 'photos', name: 'admin-photos', component: () => import('../views/AdminPhotosView.vue'), meta: { title: `Box photos · ${site.name}` } },
      ],
    },
    {
      path: '/about',
      name: 'about',
      component: () => import('../views/AboutView.vue'),
      meta: {
        back: backHome,
        title: `About · ${site.name}`,
        description: 'MedGuard is a reference tool for pharmacists, doctors and nurses. Enter the medicines in hand and it checks them against published interaction data.',
      },
    },
    {
      path: '/contact',
      name: 'contact',
      component: () => import('../views/ContactView.vue'),
      meta: {
        back: backHome,
        title: `Contact · ${site.name}`,
        description: 'Questions about coverage, a drug MedGuard could not find, or how it fits your counter? Send a note. A person reads every one.',
      },
    },
    {
      path: '/faq',
      name: 'faq',
      component: () => import('../views/FaqView.vue'),
      meta: {
        back: backHome,
        title: `FAQ · ${site.name}`,
        description: 'Short answers about what MedGuard does, where its information comes from and what it keeps.',
      },
    },
    {
      path: '/privacy',
      name: 'privacy',
      component: () => import('../views/PrivacyView.vue'),
      meta: {
        back: backHome,
        title: `Privacy · ${site.name}`,
        description: 'What MedGuard stores, why, and how to erase it. It holds a small amount of health data: the medicines a signed-in user records.',
      },
    },
    {
      path: '/terms',
      name: 'terms',
      component: () => import('../views/TermsView.vue'),
      meta: {
        back: backHome,
        title: `Terms · ${site.name}`,
        description: 'What MedGuard is for, and what it is not for.',
      },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('../views/NotFoundView.vue'),
      meta: { noindex: true, title: `Page not found · ${site.name}` },
    },
  ],
})

router.beforeEach((to, from, next) => {
  const authStore = useAuthStore()

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    next({ name: 'login' })
  } else if (to.meta.requiresPharmacist && !authStore.isPharmacist) {
    // A courtesy, not the control: the API refuses the same request with 403.
    next({ name: 'dashboard' })
  } else if (to.meta.requiresAdmin && !authStore.isAdmin) {
    next({ path: '/' })
  } else if (to.meta.requiresGuest && authStore.isAuthenticated) {
    next({ name: 'home' })
  } else {
    next()
  }
})

router.onError((error, to) => { openNewBuild(error, to) })

router.afterEach((to) => {
  document.title = to.meta.title || `${site.name} · ${site.tagline}`
  setPageMeta(to.path, to.meta)
})

export default router
