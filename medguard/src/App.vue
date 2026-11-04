<template>
  <v-app>
    <NavBar />
    <v-main>
      <OfflineBanner />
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
    <ReferenceChat v-if="authStore.isPharmacist" />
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
