// Per-device preferences of this fork. They live in localStorage, so every
// phone/desktop keeps its own interface scale and playback behaviour.
import { useStorage } from "@vueuse/core";
import { watch } from "vue";

export type RepeatMode = "off" | "one" | "all";

export const UI_SCALE_MIN = 80;
export const UI_SCALE_MAX = 200;

export const uiScale = useStorage<number>("fb-ui-scale", 100);
export const repeatMode = useStorage<RepeatMode>("fb-repeat-mode", "off");
export const autoplayMedia = useStorage<boolean>("fb-autoplay-media", false);

const clampScale = (value: number) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 100;
  return Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, Math.round(n)));
};

// The whole interface is sized in em/rem, so scaling the root font size
// scales every control uniformly without relying on browser page zoom.
export const applyUiScale = () => {
  document.documentElement.style.fontSize = `${clampScale(uiScale.value)}%`;
};

export const nextRepeatMode = (mode: RepeatMode): RepeatMode =>
  mode === "off" ? "one" : mode === "one" ? "all" : "off";

watch(uiScale, applyUiScale, { immediate: true });
