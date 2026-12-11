<template>
  <action
    v-if="perms.share"
    icon="share"
    :label="t('buttons.share')"
    :disabled="count !== 1"
    show="share"
  />
  <action
    v-if="perms.rename"
    icon="mode_edit"
    :label="t('buttons.rename')"
    :disabled="count !== 1"
    show="rename"
  />
  <action
    v-if="perms.copy"
    icon="content_copy"
    :label="t('buttons.copyFile')"
    :disabled="count === 0"
    show="copy"
  />
  <action
    v-if="perms.move"
    icon="forward"
    :label="t('buttons.moveFile')"
    :disabled="count === 0"
    show="move"
  />
  <action
    v-if="perms.delete"
    icon="delete"
    :label="t('buttons.delete')"
    :disabled="count === 0"
    show="delete"
  />
</template>

<script setup lang="ts">
// The selection actions. They are always rendered (disabled when they do not
// apply) so the bar never changes shape and nothing jumps under the finger.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "@/stores/auth";
import { useFileStore } from "@/stores/file";
import Action from "@/components/header/Action.vue";

const { t } = useI18n();
const authStore = useAuthStore();
const fileStore = useFileStore();

const count = computed(() => fileStore.selectedCount);

const perms = computed(() => {
  const perm = authStore.user?.perm;
  return {
    share: perm?.share && perm?.download,
    rename: perm?.rename,
    copy: perm?.create,
    move: perm?.rename,
    delete: perm?.delete,
  };
});
</script>
