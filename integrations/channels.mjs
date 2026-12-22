// Optional local worker, separate from the launcher and mod. No credentials in feed files.
import {mkdir, writeFile, rename} from 'node:fs/promises'
import {resolve, join} from 'node:path'
import {pathToFileURL} from 'node:url'

export async function publish(folder, id, value) {
  const clean = String(value ?? '').replace(/[\p{Cc}\p{Cf}§]/gu, ' ').trim().slice(0, 80)
  const target = join(folder, id + '.txt')
  const temp = target + '.' + process.pid + '.tmp'
  await writeFile(temp, clean, {mode:0o600})
  await rename(temp, target)
}

async function json(url, headers) {
  const response = await fetch(url, {headers, redirect:'error', signal:AbortSignal.timeout(8000)})
  if (response.status === 204) return {}
  if (!response.ok) throw new Error('HTTP '+response.status)
  return response.json()
}
const auth = token => ({Authorization:'Bearer '+token})
function count(value) {
  const n = Number(value)
  if (value == null || !Number.isSafeInteger(n) || n < 0) throw new Error('Missing counter')
  return n.toLocaleString('en-US')
}

export function sources(env) {
  const tasks = []
  if (env.SPOTIFY_TOKEN) tasks.push([202, 15, async () => {
    const data = await json('https://api.spotify.com/v1/me/player/currently-playing',auth(env.SPOTIFY_TOKEN))
    return data.is_playing && data.item ? data.item.name + ' / ' + (data.item.artists ?? []).map(a=>a.name).join(', ') : ''
  }])
  if (env.TWITCH_TOKEN && env.TWITCH_CLIENT_ID && env.TWITCH_BROADCASTER_ID) {
    const headers = {...auth(env.TWITCH_TOKEN),'Client-Id':env.TWITCH_CLIENT_ID}
    const id = encodeURIComponent(env.TWITCH_BROADCASTER_ID)
    tasks.push([206, 60, async () => {
      const result = await json('https://api.twitch.tv/helix/streams?user_id='+id,headers)
      return result.data.length ? 'Twitch  '+count(result.data[0].viewer_count)+' viewers' : 'Twitch offline'
    }])
    tasks.push([207, 60, async () => {
      const result = await json('https://api.twitch.tv/helix/channels/followers?first=1&broadcaster_id='+id,headers)
      return 'Twitch  '+count(result.total)+' followers'
    }])
  }
  if (env.YOUTUBE_KEY && env.YOUTUBE_CHANNEL_ID) tasks.push([208, 90, async () => {
    const data = await json('https://youtube.googleapis.com/youtube/v3/channels?part=statistics&id='+encodeURIComponent(env.YOUTUBE_CHANNEL_ID),
      {'X-Goog-Api-Key':env.YOUTUBE_KEY})
    const stats = data.items[0]?.statistics
    return stats?.hiddenSubscriberCount ? '' : 'YouTube  '+count(stats?.subscriberCount)+' subs'
  }])
  if (env.TIKTOK_TOKEN) tasks.push([209, 90, async () => {
    const data = await json('https://open.tiktokapis.com/v2/user/info/?fields=follower_count',auth(env.TIKTOK_TOKEN))
    return 'TikTok  '+count(data.data?.user?.follower_count)+' followers'
  }])
  return tasks
}

export async function start(folder, tasks) {
  if (!tasks.length) throw new Error('No configured channels')
  await mkdir(folder, {recursive:true})
  for (const [id, seconds, read] of tasks) {
    async function update() {
      try { await publish(folder, id, await read()) }
      catch { console.warn('Widget '+id+' unavailable. Check permissions, quota and local folder.') }
      setTimeout(update, seconds*1000)
    }
    void update()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Pass the Minecraft instance directory')
  await start(resolve(process.argv[2],'config','perch-feeds'), sources(process.env))
}
