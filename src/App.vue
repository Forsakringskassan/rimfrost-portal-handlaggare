<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import {
  FButton,
  FIcon,
  FLayoutApplicationTemplate,
  FLayoutLeftPanel,
  FPageHeader,
} from "@fkui/vue";
import { useRouter } from "vue-router";
import LoginModal from "./components/LoginModal.vue";
import StartPage from "./components/StartPage.vue";
import ToastContainer from "./components/ToastContainer.vue";
import UppgiftLista from "./components/UppgiftLista.vue";
import { useHandlaggareStore } from "./stores/handlaggareStore";
import { useProductStore } from "./stores/uppgiftListaStore";
import { useViewStore } from "./stores/viewStore";
import { TIMEOUT_MESSAGE, TimeoutError } from "./utils/fetchWithTimeout";
import { getNextUppgift } from "./utils/getNextUppgift";
import { getTilldeladeUppgifter } from "./utils/getTilldeladeUppgifter";
import { useToast } from "./utils/useToast";

const store = useProductStore();
const router = useRouter();
const handlaggareStore = useHandlaggareStore();
const viewStore = useViewStore();
const getNextUppgiftFel = ref<string | null>(null);
// getNext assigns a task in OUL, so a second click while one is pending could
// assign two (PORT-NFR-01.2).
const hamtarUppgift = ref(false);
const isLoginOpen = ref(false);
const toast = useToast();

watch(
  () =>
    [
      handlaggareStore.selectedHandlaggare,
      handlaggareStore.isAuthenticated,
    ] as const,
  async ([newHandlaggare, isAuthenticated]) => {
    if (!newHandlaggare || !isAuthenticated) {
      return;
    }
    try {
      await getTilldeladeUppgifter(newHandlaggare.handlaggarId);
    } catch (err) {
      store.setError("Kunde inte hämta uppgiftslistan. Försök igen senare.");
      console.error(err);
    }
  },
);

function handleTaskDone(event: Event) {
  const customEvent = event as CustomEvent;
  toast.success(customEvent.detail.message || "Uppgift slutförd");
  router.push("/");
}

function goHome() {
  viewStore.setVy("mina");
  router.push("/");
}

function goToTeamvy() {
  viewStore.setVy("team");
  router.push("/");
}

function goToSokUppgift() {
  viewStore.setVy("sok");
  router.push("/");
}

function openExample() {
  router.push({
    name: "item",
    params: {
      uppgiftId: "remoteExample",
    },
    query: { title: "Exempel" },
  });
}

onMounted(async () => {
  await handlaggareStore.fetchHandlaggare();
  window.addEventListener("task-done", handleTaskDone);
});

onUnmounted(() => {
  window.removeEventListener("task-done", handleTaskDone);
});

function handleLogin() {
  isLoginOpen.value = true;
}

function onLoginConfirm(result: { selectedId: string; securityCode: string }) {
  handlaggareStore.login(result.selectedId);
  isLoginOpen.value = false;
}

function onLoginCancel() {
  isLoginOpen.value = false;
}

function handleLogout() {
  handlaggareStore.logout();
  store.$reset();
  getNextUppgiftFel.value = null;
  router.push("/");
}

async function handleGetNextUppgift() {
  if (hamtarUppgift.value) {
    return;
  }
  hamtarUppgift.value = true;
  getNextUppgiftFel.value = null;
  try {
    await getNextUppgift();
  } catch (err) {
    console.error(err);
    if (err instanceof TimeoutError) {
      getNextUppgiftFel.value = TIMEOUT_MESSAGE;
      // The BFF may still have assigned a task after the portal gave up, so
      // reload the list to show it instead of it silently missing.
      void laddaOmTilldeladeUppgifter();
    } else {
      getNextUppgiftFel.value =
        "Kunde inte hämta ny uppgift. Försök igen senare.";
    }
  } finally {
    hamtarUppgift.value = false;
  }
}

async function laddaOmTilldeladeUppgifter() {
  const handlaggare = handlaggareStore.selectedHandlaggare;
  if (!handlaggare) {
    return;
  }
  try {
    await getTilldeladeUppgifter(handlaggare.handlaggarId);
  } catch (err) {
    console.error(err);
  }
}
</script>

<template>
  <ToastContainer />
  <LoginModal
    v-if="isLoginOpen"
    :handlaggare="handlaggareStore.handlaggare"
    @confirm="onLoginConfirm"
    @cancel="onLoginCancel"
  />
  <f-layout-application-template>
    <template #header>
      <f-page-header skip-link="main-title">
        <div class="header-title-row">
          <div
            style="cursor: pointer; font-weight: bold; font-size: 1.25rem"
            @click="goHome"
          >
            Rimfrost Demoapp
          </div>
          <button
            type="button"
            class="header-icon-button"
            title="Ladda template MFE"
            @click="openExample"
          >
            <FIcon name="new-window" />
          </button>
        </div>
        <template #right>
          <template v-if="handlaggareStore.isAuthenticated">
            <div class="header-user">
              <span class="header-user__name">
                Du är inloggad som
                {{ handlaggareStore.selectedHandlaggare?.fornamn }}
                {{ handlaggareStore.selectedHandlaggare?.efternamn }}
              </span>
              <FButton
                size="medium"
                variant="tertiary"
                tertiary-style="inverted"
                @click="handleLogout"
                >Logga ut</FButton
              >
            </div>
          </template>
          <FButton
            v-else
            size="medium"
            variant="tertiary"
            tertiary-style="inverted"
            @click="handleLogin"
            >Logga in</FButton
          >
        </template>
      </f-page-header>
    </template>

    <f-layout-left-panel v-if="handlaggareStore.isAuthenticated">
      <template #heading>
        <h3 class="h3">Uppgifter</h3>
      </template>

      <template #content>
        <div class="left-nav-custom">
          <div class="nav-content">
            <p v-if="store.uppgiftLista.length > 0" class="body">
              Välj en uppgift i listan
            </p>
            <p v-else class="body">Inga tilldelade uppgifter hittades</p>
            <div class="scrollable-list">
              <UppgiftLista />
            </div>
          </div>

          <div class="nav-footer">
            <!-- Above the buttons, where it is seen (PORT-FR-02.7). -->
            <p v-if="getNextUppgiftFel" class="error-message" role="alert">
              {{ getNextUppgiftFel }}
            </p>
            <FButton
              size="medium"
              variant="primary"
              @click="handleGetNextUppgift"
              >Hämta ny uppgift</FButton
            >
            <FButton size="medium" variant="secondary" @click="goToSokUppgift"
              >Sök uppgift</FButton
            >
            <FButton size="medium" variant="secondary" @click="goToTeamvy"
              >Teamvy</FButton
            >
          </div>
        </div>
      </template>

      <router-view />
    </f-layout-left-panel>
    <StartPage v-else />

    <template #footer>
      <div
        class="container-fluid"
        style="padding: 1rem 0; text-align: center"
      ></div>
    </template>
  </f-layout-application-template>
</template>

<style>
/* Lock layout to viewport — overrides FKUI's min-height: 100vh on body */
body.layout-application-template__body {
  height: 100vh !important;
  min-height: unset !important;
  overflow: hidden;
}

/* Template fills height as a flex column */
.layout-application-template {
  display: flex;
  flex-direction: column;
  height: 100%;
}

/* Header: flex-shrink keeps it at natural height; sits OUTSIDE the scroll
   container so it never moves regardless of what scrolls below */
.layout-application-template__header {
  flex-shrink: 0;
}

/* Main area fills remaining height and IS the scroll container.
   Header is above this element, so it is unaffected by scroll. */
.layout-application-template__main {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

div:has(.left-nav-custom) {
  display: flex;
  flex-direction: column;
  height: 100% !important;
  overflow: hidden !important;
}

.left-nav-custom {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.nav-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-height: 0;
}

.scrollable-list {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}

/* FKUI's FLayoutLeftPanel renders the nav (containing .left-nav-custom) and
   the default slot (our <router-view/>) as siblings under one shared
   .layout-navigation wrapper — the div matched by div:has(.left-nav-custom)
   above. That rule's overflow: hidden clips both, but only the nav side has
   its own scroll region (.scrollable-list); give the main content area
   (FKUI's .layout-navigation__primary) the same treatment so a tall route
   component isn't cut off with no way to reach the rest of it. */
.layout-navigation__primary {
  height: 100%;
  overflow-y: auto;
}

.nav-footer {
  padding: 0.75rem 0;
  border-top: 1px solid #e0e0e0;
  width: 100%;

  & button {
    width: 100%;
  }
}

.error-message {
  color: red;
  font-size: 0.875rem;
  padding: 0.25rem 0;
}

.page-header button {
  padding-top: 0 !important;
  padding-bottom: 0 !important;
}

.header-title-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.header-icon-button {
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
  display: inline-flex;
  align-items: center;
  color: inherit;
}

.header-user {
  display: flex;
  align-items: baseline;
  gap: 1rem;
}

.header-user__name {
  line-height: 1.25;
}
</style>
