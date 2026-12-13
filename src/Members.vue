<script setup>
import { computed, ref, nextTick } from 'vue'
import { call } from './firebase'
import Avatar from './Avatar.vue'
const props = defineProps({ members: Array })
defineEmits(['back'])
const archived = ref(false),
  dialog = ref(),
  draft = ref(),
  busy = ref(false),
  error = ref(''),
  creating = ref(false),
  confirming = ref(false)
const visible = computed(() =>
  props.members
    .filter((m) => !!m.archived === archived.value)
    .sort((a, b) => title(a).localeCompare(title(b), 'hu')),
)
function title(m) {
  return m.displayName || m.name || m.id
}
async function open(m) {
  creating.value = !m
  confirming.value = false
  error.value = ''
  draft.value = {
    id: m?.id || '',
    displayName: m ? title(m) : '',
    color: m?.color || '#ad3651',
    avatarPath: m?.avatarPath,
  }
  await nextTick()
  dialog.value.showModal()
}
async function choose(e) {
  const file = e.target.files[0]
  if (!file) return
  busy.value = true
  error.value = ''
  try {
    const image = await createImageBitmap(file)
    const size = Math.min(image.width, image.height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 512, 512)
    ctx.drawImage(
      image,
      (image.width - size) / 2,
      (image.height - size) / 2,
      size,
      size,
      0,
      0,
      512,
      512,
    )
    image.close()
    draft.value.preview = canvas.toDataURL('image/jpeg', 0.95)
  } catch {
    error.value = 'Could not read that photo. Try a JPEG or PNG.'
  } finally {
    busy.value = false
    e.target.value = ''
  }
}
async function submit() {
  if (busy.value) return
  const d = draft.value
  const action = confirming.value
    ? 'archive'
    : archived.value
      ? 'restore'
      : creating.value
        ? 'create'
        : 'edit'
  const payload = {
    action,
    id: creating.value ? d.id.trim() || d.displayName.trim() : d.id,
    displayName: d.displayName.trim(),
    color: d.color,
  }
  if (d.preview !== undefined) payload.avatar = d.preview?.split(',')[1] || null
  busy.value = true
  try {
    await call('manage_member', payload)
    dialog.value.close()
    archived.value = false
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <main class="container">
    <button class="back" @click="$emit('back')">← All projects</button>
    <div class="project-heading">
      <h1>Members</h1>
      <button v-if="!archived" @click="open()">+ Add member</button>
    </div>
    <p>Profiles and wrap-up colors are shared across all years.</p>
    <nav>
      <button
        v-for="mode in [false, true]"
        :key="String(mode)"
        :class="{ active: archived === mode }"
        @click="archived = mode"
      >
        {{ mode ? 'Removed' : 'Current' }} ·
        {{ members.filter((m) => !!m.archived === mode).length }}
      </button>
    </nav>
    <div class="roster">
      <button v-for="m in visible" :key="m.id" class="profile" @click="open(m)">
        <Avatar :member="m" /><span
          ><strong>{{ title(m) }}</strong
          ><small v-if="title(m) !== m.id">{{ m.id }}</small
          ><small>{{ m.color || '#ad3651' }}</small></span
        ><b>{{ archived ? 'Restore' : 'Edit' }}</b>
      </button>
    </div>
    <p class="empty" v-if="!visible.length">
      {{
        archived
          ? 'No removed members.'
          : 'Add your first member to get started.'
      }}
    </p>
    <dialog
      ref="dialog"
      aria-labelledby="profile-title"
      @cancel="busy && $event.preventDefault()"
    >
      <form v-if="draft" @submit.prevent="submit">
        <h2 id="profile-title">
          {{
            confirming
              ? 'Remove member?'
              : archived
                ? 'Restore member?'
                : creating
                  ? 'Add member'
                  : 'Edit member'
          }}
        </h2>
        <fieldset :disabled="busy">
          <div class="sample">
            <Avatar :member="draft" :preview="draft.preview" /><strong>{{
              draft.displayName || 'Display name'
            }}</strong>
          </div>
          <p v-if="confirming">
            Hide this member from new annotations and face matching? Past awards
            stay intact. You can restore them later.
          </p>
          <p v-else-if="archived">
            Return this profile to the current members list?
          </p>
          <template v-else>
            <label
              >Display name<input
                v-model="draft.displayName"
                required
                maxlength="100"
            /></label>
            <label v-if="creating"
              >Messenger name (optional)<input
                v-model="draft.id"
                placeholder="Defaults to display name"
                maxlength="100"
            /></label>
            <p v-else>Member ID · {{ draft.id }}</p>
            <label
              >Avatar photo<input type="file" accept="image/*" @change="choose"
            /></label>
            <button
              v-if="draft.preview || draft.avatarPath"
              type="button"
              class="quiet"
              @click="
                draft.preview = null;
                draft.avatarPath = null
              "
            >
              Clear photo
            </button>
            <label class="color"
              >Wrap-up color<input type="color" v-model="draft.color" />{{
                draft.color
              }}</label
            >
          </template>
          <p v-if="error" role="alert" class="error">{{ error }}</p>
          <button type="submit" class="full" :class="{ danger: confirming }">
            {{
              busy
                ? 'Working…'
                : confirming
                  ? 'Confirm removal'
                  : archived
                    ? 'Restore member'
                    : 'Save member'
            }}
          </button>
          <div class="pager">
            <button type="button" class="quiet" @click="dialog.close()">
              Cancel</button
            ><button
              type="button"
              class="quiet"
              v-if="!creating && !archived && !confirming"
              @click="confirming = true"
            >
              Remove member
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  </main>
</template>
<style scoped>
.roster {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr));
  gap: 14px;
}
.profile,
.sample,
.color {
  display: flex;
  align-items: center;
  gap: 14px;
  overflow-wrap: anywhere;
}
.profile {
  background: white;
  color: #1d302d;
  text-align: left;
  border-radius: 16px;
  box-shadow: var(--shadow);
}
.profile b {
  margin-left: auto;
  color: var(--rose);
  font-size: 13px;
}
small {
  display: block;
  color: #54655b;
  margin-top: 3px;
}
dialog {
  max-width: min(94vw, 440px);
  padding: 22px;
  max-height: 92dvh;
  overflow-wrap: anywhere;
}
fieldset {
  padding: 0;
  border: none;
  min-width: 0;
}
.sample {
  background: #f3f5ef;
  padding: 14px;
  border-radius: 14px;
}
.sample .avatar {
  width: 82px;
}
.color input {
  padding: 2px;
  height: 44px;
  width: 62px;
}
.danger {
  background: var(--rose);
}
</style>
