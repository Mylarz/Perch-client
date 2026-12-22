# Perch HUD library

Open Right Shift → More HUD widgets → Library. These are additions to the first 80 controls. IDs follow the original research list. The [usage guide](HUD-STUDIO.md#widget-library) explains estimates, controls and permissions. See [remaining validation](ROADMAP.md#hud-validation-and-unfinished-scope) before releasing.

The 143 client entries include conditional readings, local hardware sensors, layer styling and optional mod data. Another 23 parse available server sidebar rows. Three use Simple Voice Chat and eleven use [local adapters](integrations/README.md). A listed entry does not guarantee its data is available on every server.


## Performance

| ID | Control | Source |
|---|---|---|
| 8 | GPU Usage | Windows counters or sensors |
| 9 | GPU Temperature | Windows counters or sensors |
| 10 | CPU Temperature | Windows counters or sensors |
| 11 | VRAM Usage | Windows counters or sensors |
| 13 | Laptop Battery | Windows counters or sensors |
| 17 | TPS Graph | Client |
| 18 | Network Traffic | Client |
| 19 | Server Lag Warning | Client |
| 20 | Rendered Entity Count | Loaded client data |
| 21 | Rendered Chunk Count | Loaded client data |
| 22 | Hardware Information | Client |

## Combat

| ID | Control | Source |
|---|---|---|
| 35 | Pearl cooldown | Client |
| 36 | Inventory cooldowns | Client |
| 37 | Totem Pop Counter | Client |
| 38 | Damage Direction | Client |
| 39 | Damage Received | Client |
| 40 | Damage Dealt | Client estimate |
| 41 | Damage Per Second | Client estimate |
| 42 | Hit Accuracy | Client |
| 44 | Average CPS | Client |
| 45 | Maximum CPS | Client |
| 46 | Hit Timing | Client |
| 47 | Jump Reset Trainer | Client |
| 48 | PvP Session Statistics | Client estimate |
| 49 | Kill Counter | Client estimate |
| 50 | Death Counter | Client |
| 51 | Killstreak Counter | Client estimate |
| 52 | K/D Ratio | Client estimate |
| 53 | Armor Protection Percentage | Client estimate |
| 56 | Combat Timer | Client |
| 57 | Bow Charge Indicator | Client |
| 58 | Crossbow Status | Client |
| 59 | TNT Countdown | Client |
| 61 | Sprint Reset Indicator | Client |
| 62 | Hit Confirmation Indicator | Client |

## Movement

| ID | Control | Source |
|---|---|---|
| 69 | Mousestrokes | Client |
| 70 | Mouse Movement Trails | Client |
| 71 | Full Keyboard Overlay | Client |
| 72 | Custom Keystroke Layout | Local configuration |
| 73 | Mouse Scroll Indicator | Client |
| 74 | Toggle sprint | Client |
| 75 | Toggle sneak | Client |
| 76 | Jump Counter | Client |
| 77 | Distance Travelled | Client |
| 78 | Maximum Movement Speed | Client |
| 79 | Acceleration Graph | Client |
| 80 | Elytra Flight Speed | Client |
| 81 | Elytra Flight Angle | Client |
| 82 | Elytra Altitude | Client |
| 83 | Fall Distance | Client |
| 84 | Horse Statistics | Client |
| 85 | Boat Speed | Client |
| 86 | Parkour timer | Client |
| 87 | Input History | Client |

## Navigation

| ID | Control | Source |
|---|---|---|
| 98 | Waypoints | Client |
| 99 | Minimap | Client |
| 100 | World Map | Client |
| 101 | Death Waypoints | Client |
| 102 | Spawn Coordinates | Client |
| 105 | Block Breaking Progress | Client |
| 106 | Block Hardness | Client |
| 108 | World Day Counter | Client |
| 109 | Minecraft World Time | Client |
| 110 | Moon Phase | Client |
| 111 | Sunrise / Sunset Timer | Client |
| 113 | Border distance | Client |
| 115 | Local Difficulty | Integrated server |
| 116 | Sliding Compass Bar | Client |
| 118 | Dimension distance | Client |
| 119 | Slime chunks | Integrated server |

## Survival

| ID | Control | Source |
|---|---|---|
| 143 | Inventory Change Tracker | Client |
| 145 | Item pickups | Client |
| 146 | Item drops | Client |
| 147 | Equipment Enchantments | Client |
| 148 | Held Item Enchantments | Client |
| 151 | XP per hour | Client |
| 152 | Exhaustion Display | Integrated server |
| 153 | Food Restoration Preview | Client |
| 156 | Shulker Box Preview | Client |
| 157 | Item Despawn Timer | Client estimate |
| 158 | Blocks Mined Counter | Client |
| 159 | Blocks Placed Counter | Client |

## Servers

| ID | Control | Source |
|---|---|---|
| 160 | Server address | Client |
| 163 | Server Icon | Client |
| 164 | Server Version | Client |
| 165 | Server Brand | Client |
| 166 | Connection Duration | Client |
| 167 | Server Uptime | Integrated server |
| 168 | Friends Online | Local configuration |
| 169 | Party Members | Server sidebar |
| 170 | Teammate Directions | Client |
| 171 | Team Status | Client |
| 172 | Voice Chat Indicator | Simple Voice Chat |
| 173 | Microphone Status | Simple Voice Chat |
| 174 | Speaking Players | Simple Voice Chat |
| 175 | Server Economy Balance | Server sidebar |
| 176 | Server Resource Pack | Client |
| 177 | Active Server Cooldowns | Server sidebar |
| 178 | Disconnect Warning | Client |
| 179 | Packet Loss Indicator | Windows counters or sensors |
| 180 | Server performance | Client estimate |

## Timers

| ID | Control | Source |
|---|---|---|
| 185 | Countdown Timer | Client |
| 186 | Multiple Timers | Client |
| 187 | AFK Timer | Client |
| 188 | Total Playtime | Client |
| 189 | Daily Playtime | Client |
| 190 | Weekly Playtime | Client |
| 191 | Per-Server Playtime | Client |
| 192 | Alarm Clock | Client |
| 193 | Speedrun Timer | Client |
| 194 | Speedrun Splits | Client |
| 195 | Session Goals | Client |
| 196 | Reminder Widget | Client |

## Integrations

| ID | Control | Source |
|---|---|---|
| 198 | Album Cover | Windows media session |
| 199 | Song Progress Bar | Windows media session |
| 200 | Playback Controls | Windows media session |
| 201 | Volume Display | Client |
| 202 | Spotify | Local adapter |
| 203 | Discord status | Local adapter |
| 204 | Discord Voice Channel | Local adapter |
| 205 | Discord Notifications | Local adapter |
| 206 | Twitch Viewer Count | Local adapter |
| 207 | Twitch Follower Count | Local adapter |
| 208 | YouTube Subscriber Count | Local adapter |
| 209 | TikTok Follower Count | Local adapter |
| 210 | Recording Indicator | Local adapter |
| 211 | Streaming Indicator | Local adapter |
| 212 | OBS Integration | Local adapter |
| 213 | Hotwire mods | Hotwire API |
| 214 | Hotwire pending | Hotwire API |
| 215 | Hotwire profile | Hotwire API |

## Appearance

| ID | Control | Source |
|---|---|---|
| 216 | Player model | Client |
| 217 | Perch Watermark | Client |
| 218 | Custom Text | Local configuration |
| 219 | Custom Image | Local configuration |
| 220 | Active Modules List | Client |
| 221 | Module notifications | Client |
| 222 | Scoreboard style | Client |
| 223 | Custom Boss Bar | Client |
| 224 | Custom Action Bar | Client |
| 225 | Custom Hotbar | Client |
| 226 | Custom Experience Bar | Client |
| 227 | Custom Health Bar | Client |
| 228 | Custom Hunger Bar | Client |
| 229 | Custom Armor Bar | Client |
| 230 | Custom Titles | Client |
| 231 | Custom Subtitles | Client |
| 232 | Custom Chat Overlay | Client |
| 233 | Custom Tab List | Client |
| 234 | Resource Pack Display | Client |
| 235 | Shader Pack Display | Iris |
| 236 | Minecraft Version | Client |
| 237 | Perch Version | Client |
| 238 | Username Display | Client |
| 239 | Player Head Display | Client |
| 240 | Screenshot Preview | Client |
| 241 | Context visibility | Client |
| 243 | Custom F3 Information | Client |
| 244 | Item crosshairs | Client |
| 245 | Dynamic Crosshair | Client |

## Minigames

| ID | Control | Source |
|---|---|---|
| 246 | BedWars Generator Timers | Server sidebar |
| 247 | BedWars Match Statistics | Server sidebar |
| 248 | BedWars Win Streak | Server sidebar |
| 249 | BedWars Final Kills | Server sidebar |
| 250 | BedWars Beds Destroyed | Server sidebar |
| 251 | BedWars Game Timer | Server sidebar |
| 252 | SkyWars Statistics | Server sidebar |
| 253 | Hypixel Network Level | Server sidebar |
| 254 | Hypixel Session Statistics | Server sidebar |
| 255 | Hypixel achievements | Server sidebar |
| 256 | SkyBlock Skill Progress | Server sidebar |
| 257 | Dungeon timer | Server sidebar |
| 258 | SkyBlock Purse | Server sidebar |
| 259 | SkyBlock Mana | Server sidebar |
| 260 | SkyBlock Health | Server sidebar |
| 261 | SkyBlock Defense | Server sidebar |
| 262 | SkyBlock Pet Information | Server sidebar |
| 263 | Duels Statistics | Server sidebar |
| 264 | Match History | Server sidebar |
| 265 | Match Win Rate | Server sidebar |
