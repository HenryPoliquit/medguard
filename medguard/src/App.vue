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
  </v-app>
</template>

<script setup>
import NavBar from '@/components/NavBar.vue'
import AppFooter from '@/components/AppFooter.vue'
import OfflineBanner from '@/components/OfflineBanner.vue'
</script>
