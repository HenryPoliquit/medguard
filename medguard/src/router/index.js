import { createRouter, createWebHistory } from 'vue-router'
import { openNewBuild } from '@/util/staleBuild'
import HomeView from '../views/HomeView.vue'
import LoginView from '../views/LoginView.vue'
import InteractionsView from '../views/InteractionsView.vue'
import { useAuthStore } from '../stores/store'
import { site } from '../config/site'
import { productToken } from '../util/selection'
import { setPageMeta } from '../util/pageMeta'

// A phone's top bar shows the way back in place of the logo (meta.back), and a page's own action at
// its other end (meta.action, worked out from the route). A wider screen keeps the logo and the menu.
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
    // Patient dashboard: any signed-in account. Lazy — a pharmacist never opens it.
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('../views/DashboardView.vue'),
      meta: { requiresAuth: true, title: `My list · ${site.name}` },
    },
    // Any signed-in account: professional access and deleting the account.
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
    // Reference chat replaced this page (owner, 2026-11-03), and opens from any page; keeps a
    // bookmark from a 404.
    { path: '/ask', redirect: '/check' },
    // Public general-public "Compare medicines" view (no auth).
    {
      path: '/compare',
      name: 'compare',
      component: () => import('../views/CompareView.vue'),
      meta: {
        title: `Compare medicines · ${site.name}`,
        description: 'Different brands can hold the same medicine. Enter two to see whether they are the same, and what each one contains.',
      },
    },
    // Every medicine MedGuard holds, to browse or search (no auth).
    {
      path: '/medicines',
      name: 'medicines',
      component: () => import('../views/MedicinesView.vue'),
      meta: {
        title: `Medicines · ${site.name}`,
        description: 'Every medicine MedGuard holds, with the forms it comes in, its brands in each country, and its supply class.',
      },
    },
    // One medicine's page (no auth). The key is a slug or a DDInter drug name; the page
    // replaces a route entry's address with its base medicine's, at the route's section.
    {
      path: '/medicines/:key',
      name: 'medicine',
      component: () => import('../views/MedicineView.vue'),
      meta: { section: '/medicines', back: backToMedicines, title: `Medicine · ${site.name}` },
    },
    // The Philippine National Drug Formulary (no auth): its editions, changes and names.
    {
      path: '/formulary',
      name: 'formulary',
      component: () => import('../views/FormularyView.vue'),
      meta: {
        title: `Formulary · ${site.name}`,
        description: 'Every name in the Philippine National Drug Formulary, by edition, and the medicines Department of Health circulars added.',
      },
    },
    // One product's page (no auth): what that box is, and each register's record of it.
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
    // The administrator's area (docs/audit/2026-11-06-admin-area-spec.md): a side panel and four
    // pages, in no menu but the account menu's Admin link. The API refuses its routes to everyone
    // else, so this guard is a courtesy. Each child reads the parent's meta merged with its own, and
    // on a phone every page goes back to Account.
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
    // Public content pages — lazy-loaded (low traffic, keeps the initial bundle small).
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
    // An unknown address says so, with the search (it used to redirect to Home silently).
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('../views/NotFoundView.vue'),
      meta: { noindex: true, title: `Page not found · ${site.name}` },
    },
  ],
})

// Navigation guard
router.beforeEach((to, from, next) => {
  const authStore = useAuthStore()

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    next({ name: 'login' })
  } else if (to.meta.requiresPharmacist && !authStore.isPharmacist) {
    // Signed in, wrong tier. Send them somewhere useful rather than to a login page
    // they are already past. This is a courtesy, not the control: the API refuses
    // the same request with 403 whatever the client does.
    next({ name: 'dashboard' })
  } else if (to.meta.requiresAdmin && !authStore.isAdmin) {
    next({ path: '/' })
  } else if (to.meta.requiresGuest && authStore.isAuthenticated) {
    next({ name: 'home' })
  } else {
    next()
  }
})

// A page of a build that a release has replaced.
router.onError((error, to) => { openNewBuild(error, to) })

// Keep the browser tab title, and what a search engine reads, in step with the route.
router.afterEach((to) => {
  document.title = to.meta.title || `${site.name} · ${site.tagline}`
  setPageMeta(to.path, to.meta)
})

export default router
