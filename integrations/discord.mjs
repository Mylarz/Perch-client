// Optional bot integration for a single authorized server. No user tokens or message content.
import {Client, GatewayIntentBits as Intent, Events} from 'discord.js'
import {resolve} from 'node:path'
import {start} from './channels.mjs'
const {DISCORD_BOT_TOKEN:token, DISCORD_GUILD_ID:server, DISCORD_MEMBER_ID:member} = process.env
if (!process.argv[2] || !token || !server || !member) throw new Error('Set bot, server and member settings and the instance directory')
const bot = new Client({intents:[Intent.Guilds,Intent.GuildPresences,Intent.GuildVoiceStates,Intent.GuildMessages]})
let until = 0
bot.on(Events.MessageCreate, message=>{
  if (message.guildId===server && message.mentions.users.has(member) && !message.author.bot) until=Date.now()+15000
})
bot.once(Events.ClientReady, async ()=>{
  const guild=bot.guilds.cache.get(server)
  if (!guild) { console.error('Configured server unavailable'); bot.destroy(); return }
  await start(resolve(process.argv[2],'config','perch-feeds'),[
    [203,10,()=>bot.isReady()?'Discord  '+(guild.presences.cache.get(member)?.status ?? 'offline / hidden'):''],
    [204,5,()=>bot.isReady()?guild.voiceStates.cache.get(member)?.channel?.name ?? '':''],
    [205,3,()=>bot.isReady() && until>Date.now()?'Discord mention':'']
  ])
})
bot.login(token).catch(()=>{console.error('Discord connection failed. Check bot permissions.'); bot.destroy()})
