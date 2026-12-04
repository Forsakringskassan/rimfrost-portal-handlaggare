import { env } from "../config/env.js";
import { router } from "../router/index.js";
import { useHandlaggareStore } from "../stores/handlaggareStore.js";
import { useProductStore } from "../stores/uppgiftListaStore.js";
import type { OperativUppgiftItem } from "../types.js";
import { fetchWithTimeout } from "./fetchWithTimeout.js";

export async function getNextUppgift(): Promise<void> {
  const handlaggareStore = useHandlaggareStore();
  const bffUrl = env.bffUrl;
  const handlaggarId =
    handlaggareStore.selectedHandlaggare?.handlaggarId ?? null;

  if (!handlaggarId) {
    throw new Error("Ingen handläggare vald");
  }

  const token = handlaggareStore.bearerToken;

  // Throws TimeoutError when the BFF doesn't answer in time (PORT-NFR-01.2).
  const data = await fetchWithTimeout(
    `${bffUrl}/tasks/getNext`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        typId: handlaggarId.typId,
        varde: handlaggarId.varde,
      }),
    },
    async (response) => {
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      return response.json();
    },
  );
  const store = useProductStore();
  const uppgiftLista = store.uppgiftLista;

  const uppgift = data.uppgift;

  if (!uppgift) {
    throw new Error("Ingen uppgift i svaret från backend");
  }

  const exists = uppgiftLista.find(
    (item: OperativUppgiftItem) => item.uppgiftId === uppgift.uppgiftId,
  );

  if (!exists) {
    const newUppgiftLista = [...uppgiftLista, uppgift];
    store.setUppgiftLista(newUppgiftLista);
    goToItem(uppgift);
  }
}

function goToItem(item: OperativUppgiftItem) {
  router.push({
    name: "item",
    params: { uppgiftId: item.uppgiftId.toString() },
  });
}
