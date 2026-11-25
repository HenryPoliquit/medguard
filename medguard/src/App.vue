<template>
  <v-app>
    <NavBar />
    <v-main>
      <OfflineBanner />
      <!-- A professional whose profile could not be read sees the lesser tier: say so, with a retry. -->
      <p v-if="authStore.profileFailed" class="error-strip profile-failed" role="alert">
        MedGuard could not read your account, so only what every account can use is shown.
        <button type="button" class="btn-quiet" @click="authStore.loadProfile()">Try again</button>
      </p>
      <router-view v-slot="{ Component }">
        <transition name="page">
          <keep-alive :exclude="['InteractionsView']">
            <component :is="Component" />
          </keep-alive>
        </transition>
      </router-view>
    </v-main>
    <AppFooter />
    <TabBar />
    <!-- Keyed on the account: one conversation is never shown to the next person on the tab. -->
    <ReferenceChat v-if="authStore.isPharmacist" :key="authStore.user?.uid" />
  </v-app>
</template>

<script setup>
import NavBar from '@/components/NavBar.vue'
import AppFooter from '@/components/AppFooter.vue'
import OfflineBanner from '@/components/OfflineBanner.vue'
import ReferenceChat from '@/components/ReferenceChat.vue'
import TabBar from '@/components/TabBar.vue'
import { useAuthStore } from '@/stores/store'

const authStore = useAuthStore()
</script>

<style scoped>
.profile-failed { margin: 0; border-radius: 0; }
/* The footer starts below the fold, so a page that arrives after the shell does not push it
   out of view (layout shift 0.20 on the medicine pages, measured on live 2026-11-25). */
.v-main { min-height: 100vh; }
</style>
