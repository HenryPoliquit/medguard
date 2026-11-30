<template>
  <v-app>
    <NavBar />
    <v-main>
      <OfflineBanner />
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
/* Keeps the footer below the fold, so a late page does not shift it (CLS 0.20 measured 2026-11-25). */
.v-main { min-height: 100vh; }
</style>
