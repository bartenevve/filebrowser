<template>
  <div id="previewer" @touchmove.prevent.stop @wheel.prevent.stop>
    <header-bar>
      <action icon="close" :label="$t('buttons.close')" @action="close()" />
      <title>{{ name }}</title>
    </header-bar>

    <div class="loading delayed" v-if="layoutStore.loading">
      <div class="spinner">
        <div class="bounce1"></div>
        <div class="bounce2"></div>
        <div class="bounce3"></div>
      </div>
    </div>
    <template v-else>
      <div class="preview">
        <CsvViewer v-if="isCsv" :content="csvContent" :error="csvError" />
        <ExtendedImage
          v-else-if="fileStore.req?.type == 'image'"
          :src="previewUrl"
        />
        <audio
          v-else-if="fileStore.req?.type == 'audio'"
          ref="player"
          :src="previewUrl"
          controls
          :autoplay="autoPlay || autoplayMedia"
          :loop="repeatMode === 'one'"
          @play="autoPlay = true"
          @ended="onMediaEnded"
        ></audio>
        <VideoPlayer
          v-else-if="fileStore.req?.type == 'video'"
          ref="player"
          :source="previewUrl"
          :subtitles="subtitles"
          :options="videoOptions"
          :loop="repeatMode === 'one'"
          @ended="onMediaEnded"
        >
        </VideoPlayer>
        <object v-else-if="isPdf" class="pdf" :data="previewUrl"></object>
        <div v-else-if="fileStore.req?.type == 'blob'" class="info">
          <div class="title">
            <i class="material-icons">feedback</i>
            {{ $t("files.noPreview") }}
          </div>
          <div>
            <a target="_blank" :href="downloadUrl" class="button button--flat">
              <div>
                <i class="material-icons">file_download</i
                >{{ $t("buttons.download") }}
              </div>
            </a>
            <a
              target="_blank"
              :href="previewUrl"
              class="button button--flat"
              v-if="!fileStore.req?.isDir"
            >
              <div>
                <i class="material-icons">open_in_new</i
                >{{ $t("buttons.openFile") }}
              </div>
            </a>
          </div>
        </div>
      </div>
    </template>

    <!-- Always on screen: previous, delete, more, next -->
    <div id="preview-bar">
      <action
        class="nav"
        icon="chevron_left"
        :disabled="!hasPrevious"
        :label="$t('buttons.previous')"
        @action="prev"
      />
      <action
        :disabled="layoutStore.loading"
        v-if="authStore.user?.perm.delete"
        icon="delete"
        :label="$t('buttons.delete')"
        @action="deleteFile"
        id="delete-button"
      />
      <action
        id="preview-more"
        icon="more_vert"
        :label="$t('buttons.more')"
        :disabled="layoutStore.loading || menuItems.length === 0"
        aria-haspopup="menu"
        :aria-expanded="menuOpen"
        @action="menuOpen = !menuOpen"
      />
      <action
        class="nav"
        icon="chevron_right"
        :disabled="!hasNext"
        :label="$t('buttons.next')"
        @action="next"
      />
    </div>

    <template v-if="menuOpen">
      <div id="preview-menu-backdrop" @click="menuOpen = false"></div>
      <div id="preview-menu" role="menu" @touchmove.stop>
        <button
          v-for="item in menuItems"
          :key="item.id"
          type="button"
          role="menuitem"
          @click="runMenuItem(item)"
        >
          <i class="material-icons">{{ item.icon }}</i>
          <span>{{ item.label }}</span>
        </button>
      </div>
    </template>
    <link rel="prefetch" :href="previousRaw" />
    <link rel="prefetch" :href="nextRaw" />
  </div>
</template>

<script setup lang="ts">
import { useAuthStore } from "@/stores/auth";
import { useFileStore } from "@/stores/file";
import { useLayoutStore } from "@/stores/layout";

import { files as api } from "@/api";
import { resizePreview } from "@/utils/constants";
import url from "@/utils/url";
import HeaderBar from "@/components/header/HeaderBar.vue";
import Action from "@/components/header/Action.vue";
import ExtendedImage from "@/components/files/ExtendedImage.vue";
import VideoPlayer from "@/components/files/VideoPlayer.vue";
import CsvViewer from "@/components/files/CsvViewer.vue";
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
} from "vue-router";
import type { RouteLocationNormalized } from "vue-router";
import { repeatMode, autoplayMedia } from "@/utils/prefs";
import { useI18n } from "vue-i18n";

// CSV file size limit for preview (5MB)
// Prevents browser memory issues with large files
const CSV_MAX_SIZE = 5 * 1024 * 1024;

const mediaTypes: ResourceType[] = ["image", "video", "audio", "blob"];

const previousLink = ref<string>("");
const nextLink = ref<string>("");
const listing = ref<ResourceItem[] | null>(null);
const name = ref<string>("");
const fullSize = ref<boolean>(false);
const autoPlay = ref<boolean>(false);
const previousRaw = ref<string>("");
const nextRaw = ref<string>("");
const csvContent = ref<ArrayBuffer | string>("");
const csvError = ref<string>("");

// <audio> element or the VideoPlayer component, depending on the file.
const player = ref<any>(null);

const $showError = inject<IToastError>("$showError")!;

const authStore = useAuthStore();
const fileStore = useFileStore();
const layoutStore = useLayoutStore();

const { t } = useI18n();

const route = useRoute();
const router = useRouter();

const hasPrevious = computed(() => previousLink.value !== "");

const hasNext = computed(() => nextLink.value !== "");

const downloadUrl = computed(() =>
  fileStore.req ? api.getDownloadURL(fileStore.req, false) : ""
);

const directUrl = computed(() =>
  fileStore.req ? api.getDownloadURL(fileStore.req, true) : ""
);

const previewUrl = computed(() => {
  if (!fileStore.req) {
    return "";
  }

  if (fileStore.req.type === "image" && !fullSize.value) {
    return api.getPreviewURL(fileStore.req, "big");
  }

  return api.getDownloadURL(fileStore.req, true);
});

const isPdf = computed(() => fileStore.req?.extension.toLowerCase() == ".pdf");
const isCsv = computed(
  () =>
    fileStore.req?.extension.toLowerCase() == ".csv" &&
    fileStore.req.size <= CSV_MAX_SIZE
);

const isResizeEnabled = computed(() => resizePreview);

const subtitles = computed(() => {
  if (fileStore.req?.subtitles) {
    return api.getSubtitlesURL(fileStore.req);
  }
  return [];
});

const videoOptions = computed(() => {
  return { autoplay: autoPlay.value || autoplayMedia.value };
});

const playable: ResourceType[] = ["video", "audio"];

interface MenuItem {
  id: string;
  icon: string;
  label: string;
  run: () => void;
}

const menuOpen = ref<boolean>(false);

// Everything that is not needed on every file lives in the "more" menu.
const menuItems = computed<MenuItem[]>(() => {
  const items: MenuItem[] = [];
  const perm = authStore.user?.perm;
  const type = fileStore.req?.type || "";

  if (perm?.rename)
    items.push({
      id: "rename",
      icon: "mode_edit",
      label: t("buttons.rename"),
      run: () => layoutStore.showHover("rename"),
    });
  if (perm?.download) {
    items.push({
      id: "download",
      icon: "file_download",
      label: t("buttons.download"),
      run: download,
    });
    if (["image", "audio", "video"].includes(type))
      items.push({
        id: "openDirect",
        icon: "open_in_new",
        label: t("buttons.openDirect"),
        run: openDirect,
      });
  }
  if (isCsv.value && perm?.modify)
    items.push({
      id: "editAsText",
      icon: "edit_note",
      label: t("buttons.editAsText"),
      run: editAsText,
    });
  if (isResizeEnabled.value && type === "image")
    items.push({
      id: "size",
      icon: fullSize.value ? "photo_size_select_large" : "hd",
      label: fullSize.value
        ? t("buttons.previewSize")
        : t("buttons.originalSize"),
      run: toggleSize,
    });

  return items;
});

const runMenuItem = (item: MenuItem) => {
  menuOpen.value = false;
  item.run();
};

// "Repeat one" is handled by the players themselves (loop). Here we only
// handle "repeat folder": continue with the next video/audio file and wrap
// around after the last one.
const onMediaEnded = () => {
  if (repeatMode.value !== "all") return;

  const items = (listing.value ?? []).filter((item) =>
    playable.includes(item.type)
  );
  const current = items.findIndex((item) => item.name === name.value);
  const target = items[(current + 1) % items.length];

  if (!target || current === -1 || target.name === name.value) {
    // Only one playable file here: start it again.
    if (typeof player.value?.replay === "function") player.value.replay();
    else if (player.value?.play) {
      player.value.currentTime = 0;
      player.value.play();
    }
    return;
  }

  keepPlaying = true;
  autoPlay.value = true;
  router.replace({ path: target.url });
};

let keepPlaying = false;

watch(route, () => {
  menuOpen.value = false;
  updatePreview();
});

// Specify hooks
onMounted(async () => {
  window.addEventListener("keydown", key);
  listing.value = fileStore.oldReq?.items ?? null;
  updatePreview();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", key);
});

// Specify methods
const deleteFile = () => {
  layoutStore.showHover({
    prompt: "delete",
    confirm: () => {
      if (listing.value === null) {
        return;
      }

      const index = listing.value.findIndex((item) => item.name == name.value);
      listing.value.splice(index, 1);

      if (hasNext.value) {
        next();
      } else if (!hasPrevious.value && !hasNext.value) {
        const nearbyItem = listing.value[Math.max(0, index - 1)];
        fileStore.preselect = nearbyItem?.path;

        close();
      } else {
        prev();
      }
    },
  });
};

const prev = () => {
  if (!hasPrevious.value) return;
  router.replace({ path: previousLink.value });
};

const next = () => {
  if (!hasNext.value) return;
  router.replace({ path: nextLink.value });
};

const key = (event: KeyboardEvent) => {
  if (layoutStore.currentPrompt !== null) {
    return;
  }
  // When previewing a video, let arrow keys fall through to video.js for
  // seeking instead of switching to the prev/next file. Enter still advances.
  const isVideo = fileStore.req?.type === "video";
  if (event.which === 13) {
    // enter
    if (hasNext.value) next();
  } else if (event.which === 39) {
    // right arrow
    if (isVideo) return;
    if (hasNext.value) next();
  } else if (event.which === 37) {
    // left arrow
    if (isVideo) return;
    if (hasPrevious.value) prev();
  } else if (event.which === 27) {
    // esc
    if (menuOpen.value) menuOpen.value = false;
    else close();
  }
};
const updatePreview = async () => {
  if (keepPlaying) {
    keepPlaying = false;
  } else if (player.value && player.value.paused && !player.value.ended) {
    autoPlay.value = false;
  }

  const dirs = route.fullPath.split("/");
  name.value = decodeURIComponent(dirs[dirs.length - 1]);

  // Load CSV content if it's a CSV file
  if (isCsv.value && fileStore.req) {
    csvContent.value = "";
    csvError.value = "";

    if (fileStore.req.size > CSV_MAX_SIZE) {
      csvError.value = t("files.csvTooLarge");
    } else {
      if (fileStore.req.rawContent != null) {
        csvContent.value = fileStore.req.rawContent;
      } else {
        csvContent.value = fileStore.req.content ?? "";
      }
    }
  }

  if (!listing.value) {
    try {
      const path = url.removeLastDir(route.path);
      const res = await api.fetch(path);
      listing.value = res.items;
    } catch (e: any) {
      $showError(e);
    }
  }

  previousLink.value = "";
  nextLink.value = "";
  if (listing.value) {
    for (let i = 0; i < listing.value.length; i++) {
      if (listing.value[i].name !== name.value) {
        continue;
      }

      for (let j = i - 1; j >= 0; j--) {
        if (mediaTypes.includes(listing.value[j].type)) {
          previousLink.value = listing.value[j].url;
          previousRaw.value = prefetchUrl(listing.value[j]);
          break;
        }
      }
      for (let j = i + 1; j < listing.value.length; j++) {
        if (mediaTypes.includes(listing.value[j].type)) {
          nextLink.value = listing.value[j].url;
          nextRaw.value = prefetchUrl(listing.value[j]);
          break;
        }
      }

      return;
    }
  }
};

const prefetchUrl = (item: ResourceItem) => {
  if (item.type !== "image") {
    return "";
  }

  return fullSize.value
    ? api.getDownloadURL(item, true)
    : api.getPreviewURL(item, "big");
};

const toggleSize = () => (fullSize.value = !fullSize.value);

// Closing returns to the history entry of the folder the file was opened
// from, so the browser/Android "back" button and the close button do the
// same thing and "back" never reopens a file that was just closed.
const close = () => {
  const uri = url.removeLastDir(route.path) + "/";
  const samePath = (a: string, b: string) => {
    const norm = (v: string) => {
      const path = v.split(/[?#]/)[0].replace(/\/+$/, "");
      try {
        return decodeURIComponent(path);
      } catch {
        return path;
      }
    };
    return norm(a) === norm(b);
  };

  const previous = window.history.state?.back;
  if (typeof previous === "string" && samePath(previous, uri)) {
    router.back();
  } else {
    // Opened by a direct link: there is no folder entry to go back to.
    router.replace({ path: uri });
  }
};

// "Back" first dismisses whatever is open on top of the preview. Only real
// history navigation is intercepted: on back/forward the browser has already
// moved, so history.state describes the target entry; on a programmatic
// push/replace it still describes the page being left.
const dismissOnBack = (to: RouteLocationNormalized) => {
  if (window.history.state?.current !== to.fullPath) return;

  if (menuOpen.value) {
    menuOpen.value = false;
    return false;
  }
  if (layoutStore.currentPrompt !== null) {
    layoutStore.closeHovers();
    return false;
  }
};

// Folder and file share one route record, so leaving the preview for its
// folder is an "update"; leaving the files section is a "leave".
onBeforeRouteUpdate(dismissOnBack);
onBeforeRouteLeave(dismissOnBack);

const download = () => window.open(downloadUrl.value);
const openDirect = () => window.open(directUrl.value);

const editAsText = () => {
  router.push({ path: route.path, query: { edit: "true" } });
};
</script>
