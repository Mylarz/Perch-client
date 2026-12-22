import assert from 'node:assert/strict'
import {mkdtemp, rm, readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {sources, publish} from '../integrations/channels.mjs'

const folder = await mkdtemp(join(tmpdir(), 'perch-channels-'))
const previous = globalThis.fetch
try {
  assert.deepEqual(sources({}), [])
  const samples = [
    {is_playing:true, item:{name:'Example',artists:[{name:'Artist'}]}},
    {data:[{viewer_count:120}]}, {total:4500},
    {items:[{statistics:{subscriberCount:'567'}}]},
    {data:{user:{follower_count:1000}}}
  ]
  const tasks = sources(Object.fromEntries(['SPOTIFY_TOKEN','TWITCH_TOKEN','TWITCH_BROADCASTER_ID',
    'TWITCH_CLIENT_ID','TIKTOK_TOKEN','YOUTUBE_CHANNEL_ID','YOUTUBE_KEY'].map(name=>[name,name])))
  assert.equal(tasks.length,5)
  globalThis.fetch = async (url, opts) => {
    assert.equal(opts.redirect,'error')
    assert.match(url,/^https:\/\//)
    assert.doesNotMatch(url,/TOKEN|YOUTUBE_KEY/)
    return {ok:true,json:async()=>samples.shift()}
  }
  for(const [id,,read] of tasks)await publish(folder,id,await read())
  assert.equal(await readFile(join(folder,'202.txt'),'utf8'),'Example / Artist')
  assert.equal(await readFile(join(folder,'207.txt'),'utf8'),'Twitch  4,500 followers')
  assert.equal(await readFile(join(folder,'209.txt'),'utf8'),'TikTok  1,000 followers')
  await publish(folder,208,'one\ntwo')
  assert.equal(await readFile(join(folder,'208.txt'),'utf8'),'one two')
  globalThis.fetch = async()=>({ok:false,status:401})
  await assert.rejects(tasks[0][2], /401/)
  console.log('Channel fixtures, redaction and missing credentials passed')
} finally {
  globalThis.fetch=previous
  await rm(folder,{recursive:true,force:true})
}
