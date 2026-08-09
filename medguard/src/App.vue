<template>
  <v-app>
    <NavBar />
    <v-main class="paper-bg">
      <router-view v-slot="{ Component }">
        <transition name="page" mode="out-in">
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
</script>
